'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { portalActionError, useFieldErrors } from '@/components/portal/states';

const COPY: Record<string, string> = {
  id_taken: 'That ID is already used by someone else in this gym. Try a different number.',
  bad_id: 'Use up to 20 capital letters, numbers, - and /, like IT-1001.',
};

/** Gym admin only hand edit of one member's or trainer's ID (set_person_id). */
export function EditIdForm({ kind, personId, current, open, onClose, onSaved }: {
  kind: 'member' | 'trainer'; personId: string; current: string | null; open: boolean; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [value, setValue] = useState(current ?? '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const fe = useFieldErrors<'id' | 'pin'>();
  const [busy, setBusy] = useState(false);
  const label = kind === 'member' ? 'Member ID' : 'Trainer ID';
  return (
    <Modal open={open} onClose={onClose} title={`Edit ${label.toLowerCase()}`}>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const v = value.trim().toUpperCase();
        fe.clear(); setErr(null);
        if (!/^[A-Z0-9/-]{1,20}$/.test(v)) return fe.set('id', COPY.bad_id!);
        setBusy(true);
        const r = await callRpc('admin', 'set_person_id', { p_kind: kind, p_person: personId, p_new_id: v, p_pin: pin || null });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          if (COPY[r.error]) return fe.set('id', COPY[r.error]);
          if (!fe.fromServer(r.error, { wrong_pin: 'pin', pin_locked: 'pin', pin_required: 'pin' })) setErr(portalActionError(r.error, 'The new ID'));
          return;
        }
        toast({ text: doneText(`ID changed to ${v}.`, 'New receipts and cards use it; old ones keep the old ID.') });
        onSaved();
        onClose();
      }}>
        <Input label={label} value={value} autoCapitalize="characters" spellCheck={false} maxLength={20} error={fe.errors.id}
          onChange={(e) => { setValue(e.target.value); fe.set('id', undefined); }} />
        <Input label="Gym admin PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} error={fe.errors.pin} onChange={(e) => { setPin(e.target.value); fe.set('pin', undefined); }}
          hint="Needed when the gym admin PIN rule is on." />
        {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
        <p className="m-0 text-xs text-mut">Receipts and records already printed keep the old ID.</p>
        <Button type="submit" block disabled={busy}>Save</Button>
      </form>
    </Modal>
  );
}
