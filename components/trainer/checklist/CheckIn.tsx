'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { EmptyState, ErrorState, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { trainerCall } from '../data';
import type { Home } from '../types';

/**
 * Shift check-in: pick the branch (when there are several) and check in.
 * Not queued offline on purpose: the gym records the time you arrive, so a check-in sent later would be wrong.
 */
export function CheckIn({ h, onDone }: { h: Home; onDone: () => void }) {
  const [branch, setBranch] = useState<string | null>(h.branches.length === 1 ? h.branches[0]!.id : null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function go() {
    if (!branch) return;
    setBusy(true); setErr(null);
    const r = await trainerCall('start_shift', { p_branch: branch });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      setErr(r.error === 'offline'
        ? `${errorCopy('offline')} Check-in isn't saved to send later, because the gym records the time you arrive. Or ask the desk to check you in.`
        : errorCopy(r.error));
      return;
    }
    const name = h.branches.find((b) => b.id === branch)?.name ?? 'the branch';
    toast({ text: doneText(`Checked in at ${name}.`, 'Next: your checklist and today’s sessions.') });
    onDone();
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-bold text-mut">Good to see you, {h.me.name.split(' ')[0]}</div>
        <h1 className="bc text-[40px] leading-none uppercase">Check in</h1>
      </div>
      {h.branches.length === 0 ? (
        <Card>
          <EmptyState
            title="No branch to check in to"
            body="Your account isn't linked to a branch yet. The gym admin links staff to branches on the Staff page."
            action={<Button size="sm" onClick={onDone}>Check again</Button>}
          />
        </Card>
      ) : (
      <Card className="space-y-3">
        {h.branches.length > 1 ? (
          <>
            <div className="text-sm font-bold">Where are you working today?</div>
            <ChipGroup ariaLabel="Branch" options={h.branches.map((b) => ({ value: b.id, label: b.name }))} value={branch} onChange={setBranch} />
          </>
        ) : (
          <div className="text-sm font-bold">{h.branches[0]?.name}</div>
        )}
        {!branch && h.branches.length > 1 && <div className="text-xs text-mut">Pick a branch to check in.</div>}
        {err && <ErrorState message={err} onRetry={go} />}
        <Button block disabled={!branch || busy} onClick={go}>{busy ? 'Checking in…' : 'Check in'}</Button>
      </Card>
      )}
    </div>
  );
}
