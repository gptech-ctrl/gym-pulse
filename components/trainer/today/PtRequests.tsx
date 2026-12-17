'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { ErrorState, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { whenLabel } from '@/lib/dates';
import { trainerCall } from '../data';
import type { PtRequest } from '../types';

const COPY: Record<string, string> = {
  no_sessions_left: 'This member has no PT sessions left. Ask the desk to add a pack.',
  in_past: 'That time has passed.',
  not_requested: 'This request was already answered or withdrawn.',
};

/** Members asking for a PT time outside the trainer's hours: accept, or decline with a note. */
export function PtRequests({ rows, tz, reload }: { rows: PtRequest[]; tz: string; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<PtRequest | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  // Not queued offline: the member is waiting for an answer and the slot may be taken meanwhile.
  const respond = async (r: PtRequest, accept: boolean, n: string | null) => {
    setBusy(r.id); setErr(null);
    const res = await trainerCall('pt_respond', { p_session: r.id, p_accept: accept, p_note: n });
    setBusy(null);
    if (res.ok) {
      const first = r.member.name.split(' ')[0];
      toast({ text: accept ? doneText('Request accepted.', `${first} is told and the session is on your list.`) : doneText('Request declined.', `${first} gets your note and can ask for another time.`) });
      reload();
      return true;
    }
    if (res.error === 'signed_out') return false;
    const msg = res.error === 'offline' ? `${errorCopy('offline')} Answers aren't saved to send later, because the member is waiting and the slot may change.` : COPY[res.error] ?? errorCopy(res.error);
    if (accept) toast({ text: msg }, 6000); else setErr(msg);
    if (res.error === 'not_requested' || res.error === 'in_past') reload();
    return false;
  };
  if (rows.length === 0) return null;
  return (
    <section>
      <SectionLabel>PT requests</SectionLabel>
      <ul aria-label="PT requests" className="m-0 list-none divide-y divide-sep overflow-hidden rounded-[20px] bg-card p-0 shadow-[var(--shadow)]">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
            <span className="min-w-0 grow"><b>{r.member.name}</b>
              <span className="block text-sm">{whenLabel(r.starts_at, tz)}</span>
              {r.note && <span className="block text-xs text-mut">{r.note}</span>}</span>
            <Button size="sm" variant="soft" disabled={busy === r.id} onClick={() => respond(r, true, null)}>Accept</Button>
            <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => { setNote(''); setErr(null); setDeclining(r); }}>Decline</Button>
          </li>
        ))}
      </ul>
      <Modal open={!!declining} onClose={() => setDeclining(null)} title="Decline request">
        {declining && (
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await respond(declining, false, note.trim() || null)) setDeclining(null); }}>
            <p className="m-0 text-sm">{declining.member.name} · {whenLabel(declining.starts_at, tz)}</p>
            <Input label="Note for the member" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Full that evening — try 7 am?" hint="Optional. Suggest another time so they can ask again." />
            {err && <ErrorState message={err} />}
            <Button type="submit" variant="red" block disabled={busy === declining.id}>Decline</Button>
          </form>
        )}
      </Modal>
    </section>
  );
}
