'use client';

import { useState } from 'react';
import { usePortal } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { portalActionError } from '@/components/portal/states';
import { whenLabel } from '@/lib/dates';

export type MemberPtInfo = { membership_id: string; balance: number; total: number; used: number;
  upcoming: { id: string; starts_at: string; status: 'requested' | 'scheduled'; flagged_leave: boolean; trainer: string | null }[] };

const COPY: Record<string, string> = { below_booked: 'That is fewer than the sessions already used and booked.', no_current_membership: 'This member has no current membership.' };

/** Member panel → PT sessions: balance, upcoming (cancel), owner "Add sessions". */
export function PtSection({ memberId, pt, reload }: { memberId: string; pt: MemberPtInfo | null; reload: () => void }) {
  const { session } = usePortal();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [n, setN] = useState('1');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const owner = session.role === 'owner';
  const staffCancel = owner || session.role === 'manager';
  if (!pt || (pt.total === 0 && pt.upcoming.length === 0 && !owner)) return null;
  return (
    <section aria-label="PT sessions" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>PT sessions</SectionLabel>
        {owner && <Button size="sm" variant="line" onClick={() => { setErr(null); setAdding(true); }}>Add sessions</Button>}
      </div>
      <p className="m-0 text-sm"><b>{pt.balance} left of {pt.total}</b> <span className="text-mut">· {pt.used} used</span></p>
      {pt.upcoming.length > 0 && (
        <ul aria-label="Upcoming PT" className="m-0 list-none divide-y divide-sep p-0 text-sm">
          {pt.upcoming.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="grow">{whenLabel(u.starts_at)} · {u.trainer ?? '—'}</span>
              {u.status === 'requested' && <Tag tone="sky">Requested</Tag>}
              {u.flagged_leave && <Tag tone="orange">Trainer on leave</Tag>}
              {staffCancel && <Button size="sm" variant="ghost" onClick={async () => {
                if (!confirm('Cancel this PT session? The member is told.')) return;
                const r = await callRpc('admin', 'pt_cancel', { p_session: u.id, p_reason: null });
                if (!r.ok && r.error === 'signed_out') return;
                toast({ text: r.ok ? doneText('Session cancelled.', 'The member and trainer are told, and the session goes back to their balance.') : portalActionError(r.error, 'Cancelling') });
                if (r.ok) reload();
              }}>Cancel</Button>}
            </li>
          ))}
        </ul>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add PT sessions">
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const d = Number(n);
          if (!Number.isInteger(d) || d === 0 || Math.abs(d) > 100) return setErr('Enter a whole number from -100 to 100 (not 0), like 2, or -1 to take one off.');
          const r = await callRpc('admin', 'pt_adjust', { p_member: memberId, p_delta: d, p_reason: reason.trim() || null });
          if (!r.ok) return r.error === 'signed_out' ? undefined : setErr(COPY[r.error] ?? portalActionError(r.error, 'The change'));
          toast({ text: doneText(d > 0 ? `${d} PT session${d === 1 ? '' : 's'} added.` : `${-d} PT session${d === -1 ? '' : 's'} taken off.`, 'The member sees the new balance in their app.') });
          setAdding(false);
          reload();
        }}>
          <Input label="Sessions to add" inputMode="numeric" value={n} onChange={(e) => { setN(e.target.value); setErr(null); }} error={err ?? undefined} hint="Use a minus sign to take sessions off." />
          <Input label="Reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Bought a 5-session pack" />
          <Button type="submit" block>Save</Button>
        </form>
      </Modal>
    </section>
  );
}
