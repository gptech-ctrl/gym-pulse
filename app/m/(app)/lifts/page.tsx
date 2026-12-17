'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { BodyMap, MUSCLES } from '@/components/member/BodyMap';
import { MemberHeader } from '@/components/member/MemberHeader';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Line } from '@/components/ui/Charts';
import { Select } from '@/components/ui/Field';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';

type Data = {
  muscles: Record<string, number>;
  prs: { exercise: string; weight_kg: number; day: string }[];
  exercises: string[];
  series: { day: string; weight_kg: number }[];
};

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/**
 * Body & lifts (read-only).
 * States built: loading (body map, muscle bars, chart and PR skeletons; the chart has its own skeleton while a lift
 * loads), error (LoadError + retry; chart error with Try again), offline (last copy), slow (Loaded), empty (nothing
 * logged yet → open today's workout; no PRs yet → same next step), session expired (shell).
 * Can't happen here:
 * - No results: the lift picker only lists lifts you've logged, so every choice has data.
 * - Form validation and success: nothing is entered or saved on this page.
 * - Permission denied: a member only sees their own lifts.
 */
export default function LiftsPage() {
  const [lift, setLift] = useState<string | null>(null);
  const q = useMemberRpc<Data>('member_lifts');
  const chosen = lift ?? q.data?.exercises.find((e) => e === 'Back squat') ?? q.data?.exercises[0] ?? null;
  const sq = useMemberRpc<Data>(chosen ? 'member_lifts' : null, { p_exercise: chosen });
  const series = sq.data?.series ?? [];
  const toWorkout = <Link href="/m/workout/" className={buttonClass('primary')}>Open today&apos;s workout</Link>;
  return (
    <div className="space-y-3">
      <MemberHeader title="Body & lifts" back="/m/progress/" />
      <Loaded q={q} home="/m/" offlineNote="These are your lifts as of your last visit; new sets you log offline show here once they sync."
        skeleton={<><Skeleton className="h-64 rounded-[22px]" /><Skeleton className="h-56 rounded-[22px]" /><Skeleton className="h-44 rounded-[22px]" /><Skeleton className="h-4 w-32" /><Skeleton className="h-16 rounded-[22px]" /></>}
        empty={{ when: (d) => d.exercises.length === 0 && d.prs.length === 0 && Object.values(d.muscles).every((n) => !n),
          title: 'Nothing logged yet', body: 'Your body map, lift charts and records fill in as you log sets with weights.', action: toWorkout }}>{(d) => {
        const max = Math.max(1, ...Object.values(d.muscles));
        return (
          <>
            <Card>
              <SectionLabel>Last 7 days</SectionLabel>
              <div className="flex justify-around">
                <div className="flex flex-col items-center gap-1"><BodyMap sets={d.muscles} /><span className="text-xs font-bold text-mut">FRONT</span></div>
                <div className="flex flex-col items-center gap-1"><BodyMap sets={d.muscles} back /><span className="text-xs font-bold text-mut">BACK</span></div>
              </div>
              <div className="flex justify-center gap-3 text-xs text-mut"><span><span className="text-[#7C5CFF]">■</span> a lot</span><span><span className="text-[#C7B9FF]">■</span> some</span><span>□ little</span></div>
            </Card>
            <Card>
              <b>Muscles trained</b>
              <ul aria-label="Sets per muscle" className="m-0 mt-2 list-none space-y-2 p-0">
                {MUSCLES.map((m) => {
                  const n = d.muscles[m] ?? 0;
                  return (
                    <li key={m} className="flex items-center gap-2 text-sm">
                      <span className="w-24">{cap(m)}</span>
                      <span className="h-2.5 grow rounded-full bg-fill"><span className="block h-2.5 rounded-full bg-[linear-gradient(90deg,#C6F135,#7C5CFF)]" style={{ width: `${(n / max) * 100}%` }} /></span>
                      <span className="w-14 text-right text-xs text-mut">{n} sets</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            {chosen ? (
              <Card>
                <Select label="Lift" value={chosen} onChange={(e) => setLift(e.target.value)} options={d.exercises.map((e) => ({ value: e, label: e }))} />
                {sq.data === undefined && !sq.error && <Skeleton className="mt-3 h-[110px]" />}
                {sq.error && sq.data === undefined && sq.error !== 'signed_out' && (
                  <p role="alert" className="m-0 mt-2 text-sm font-semibold text-red">{errorCopy(sq.error)} <button type="button" className="min-h-11 underline" onClick={sq.reload}>Try again</button></p>
                )}
                {series.length > 0 && (
                  <Line label={`${chosen} best set`} color="#6FBF2A" height={110} points={series.map((s) => s.weight_kg)}
                    first={`${dayLabel(series[0]!.day)} · ${series[0]!.weight_kg} kg`} last={`${dayLabel(series[series.length - 1]!.day)} · ${series[series.length - 1]!.weight_kg} kg`} />
                )}
              </Card>
            ) : null}
            <SectionLabel>Personal records</SectionLabel>
            {d.prs.length ? (
              <ul aria-label="Personal records" className="m-0 list-none space-y-2 p-0">
                {d.prs.map((p) => (
                  <li key={p.exercise} className="flex items-center gap-3 rounded-[22px] bg-card p-3 shadow-[var(--shadow)]">
                    <span className="grow"><b>{p.exercise}</b><span className="block text-xs text-mut">{dayLabel(p.day)}</span></span>
                    <span className="bc text-2xl">{p.weight_kg} kg</span>
                  </li>
                ))}
              </ul>
            ) : <Card><EmptyState title="No records yet" body="A record is your heaviest set of a lift. Log a workout with weights to set your first." action={toWorkout} /></Card>}
          </>
        );
      }}</Loaded>
    </div>
  );
}
