'use client';

import { dayLabel } from '@/lib/dates';
import { usePendingTicks } from '../outbox';

/** Offline notes over a checklist: ticks waiting on the phone, and a checklist last loaded on an earlier day. */
export function SyncNote({ staleFrom, onSent }: { staleFrom?: string | null; onSent: () => void }) {
  const n = usePendingTicks(onSent).length;
  if (!n && !staleFrom) return null;
  return (
    <div role="status" className="rounded-xl bg-orat px-3 py-2 text-sm font-semibold text-ora">
      {staleFrom && <div>Offline · this checklist was last loaded on {dayLabel(staleFrom)}. Ticks are saved for today.</div>}
      {n > 0 && <div>{n === 1 ? '1 tick is' : `${n} ticks are`} waiting to sync. They send on their own when you&apos;re back online — keep using the app.</div>}
    </div>
  );
}
