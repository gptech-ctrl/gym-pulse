'use client';

/**
 * Trainer start: check in → opening checklist → Today (spec §9 staff, §12).
 *
 * States that can't happen on this page itself:
 * - No results: there is no search here.
 * - Form validation: no typed form (check-in is a branch pick; the button stays off until one is picked).
 * Built: loading (Today-shaped skeleton), slow, error, offline (saved day stays; ticks queue on this phone), empty
 * (no branch / no tasks / no one to call, each with one next step), success toasts, permission denied, session expired.
 */
import { useState } from 'react';
import { Loaded } from '@/components/portal/Page';
import { Skeleton } from '@/components/ui/States';
import { useTrainerRpc } from '@/components/trainer/data';
import { CheckIn } from '@/components/trainer/checklist/CheckIn';
import { markShiftReady, Opening, shiftReady } from '@/components/trainer/checklist/Opening';
import { Today } from '@/components/trainer/today/Today';
import type { Home } from '@/components/trainer/types';
import { liveChecklist } from '@/lib/trainer/ticks';

const skeleton = (
  <div className="space-y-4">
    <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-10 w-48" /></div>
    <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
    <Skeleton className="h-36" />
    <Skeleton className="h-28" />
  </div>
);

export default function Page() {
  const q = useTrainerRpc<Home>('trainer_home');
  const [, bump] = useState(0);
  return (
    <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="Checklist ticks are saved on this phone and sent when you're back; calls and PT marks need a connection.">
      {(cached) => {
        if (!cached.shift) return <CheckIn h={cached} onDone={q.reload} />;
        // Opened offline on a later day: tick for today, not the cached day (lib/trainer/ticks.ts).
        const live = liveChecklist(cached);
        const h: Home = { ...cached, today: live.day, tasks: live.tasks, staleFrom: live.stale ? cached.today : null };
        const opening = h.tasks.filter((t) => t.slot === 'opening');
        const shift = cached.shift;
        if (opening.length && !shiftReady(shift.id)) {
          return <Opening h={h} reload={q.reload} onStart={() => { markShiftReady(shift.id); bump((n) => n + 1); }} />;
        }
        return <Today h={h} reload={q.reload} />;
      }}
    </Loaded>
  );
}
