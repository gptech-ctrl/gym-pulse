'use client';

import Link from 'next/link';
import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { MemberHeader, bigTitle } from '@/components/member/MemberHeader';
import { MEALS, MEAL_LABEL, type DietPlan, type WorkoutPlan } from '@/components/member/workout/types';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { dayLabel } from '@/lib/dates';

type Data = { workout: WorkoutPlan | null; diet: DietPlan | null; trainer: string | null };

/**
 * My plan from the trainer (read-only).
 * States built: loading (title + day cards + diet skeleton), error (LoadError + retry, or build your own), offline
 * (last copy — the whole plan reads fine offline), slow (Loaded), empty (no plan from a trainer → build my own),
 * session expired (shell).
 * Can't happen here:
 * - No results: there's no search or filter.
 * - Form validation and success: nothing is entered or saved here (your own plan is edited under Workout).
 * - Permission denied: a member only sees the plan sent to them.
 */
export default function PlanPage() {
  const q = useMemberRpc<Data>('member_plan');
  return (
    <>
      <MemberHeader title="My plan" back="/m/workout/" />
      <Loaded q={q} home="/m/" offlineNote="Your whole plan below reads fine offline; it updates when your trainer sends changes and you're back online."
        other={<Link href="/m/workout/?view=own" className="text-sm font-bold">Open my own plan</Link>}
        skeleton={<><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-56" /><Skeleton className="h-32 rounded-[22px]" /><Skeleton className="h-32 rounded-[22px]" /><Skeleton className="h-28 rounded-[22px]" /></>}
        empty={{ when: (d) => !d.workout && !d.diet, title: 'No plan from a trainer yet',
          body: (d) => `${d.trainer ?? 'Your trainer'} will send one soon. Meanwhile, build your own.`,
          action: <Link href="/m/workout/?view=own" className={buttonClass('primary')}>Build my own plan</Link> }}>{(d) => <Body d={d} />}</Loaded>
    </>
  );
}

const from = (by: string | null, at: string) => `From ${by ?? 'your trainer'} · updated ${dayLabel(at.slice(0, 10), { weekday: false })}`;

function Body({ d }: { d: Data }) {
  return (
    <div className="space-y-3">
      {d.workout && (
        <>
          <h2 className={bigTitle}>{d.workout.name}</h2>
          <div className="text-sm text-mut">{from(d.workout.by, d.workout.updated_at)}</div>
          {d.workout.notes && <Card className="bg-orat text-sm shadow-none">{d.workout.notes}</Card>}
          {d.workout.days.map((day) => (
            <Card key={day.id}>
              <div className="text-xs font-bold text-mut">DAY {day.idx + 1}</div>
              <b className="block text-lg">{day.name}</b>
              <ul className="m-0 mt-1 space-y-1 p-0">
                {day.items.map((it) => <li key={it.id} className="flex list-none justify-between text-sm"><span>{it.name}</span><span className="text-mut">{it.sets} × {it.reps}</span></li>)}
              </ul>
            </Card>
          ))}
        </>
      )}
      {d.diet && (
        <Card>
          <SectionLabel>Diet · {d.diet.name}</SectionLabel>
          <div className="text-xs text-mut">{from(d.diet.by, d.diet.updated_at)}</div>
          {MEALS.map((m) => d.diet!.meals[m].length > 0 && (
            <div key={m} className="mt-2 text-sm"><b>{MEAL_LABEL[m]}:</b> <span className="text-mut">{d.diet!.meals[m].join(', ')}</span></div>
          ))}
          {d.diet.notes && <p className="m-0 mt-2 text-sm text-mut">{d.diet.notes}</p>}
        </Card>
      )}
    </div>
  );
}
