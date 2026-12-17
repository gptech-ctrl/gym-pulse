'use client';

/**
 * Member detail (§12): profile, health, attendance, weight, current plan, and actions allowed for this person.
 *
 * States that can't happen here:
 * - No results: no search here (members are found on the Members page).
 * - Form validation / success / offline actions: the page only reads; Call and WhatsApp hand off to the phone, and
 *   each edit (plans, fee, code) opens its own page with its own states.
 * Built: loading (detail-shaped skeleton), slow, error, offline (saved member stays), empty (no member picked; no
 * plan yet, with the next step when allowed), permission denied (member not yours → NoAccessState), session expired.
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Line } from '@/components/ui/Charts';
import { StatusTag, Tag } from '@/components/ui/Tag';
import { Loaded } from '@/components/portal/Page';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { useTrainerRpc } from '@/components/trainer/data';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import type { MemberDetail } from '@/components/trainer/types';
import { dayLabel } from '@/lib/dates';
import { waLink } from '@/lib/portal/share';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex justify-between gap-3 py-1.5"><dt className="text-mut">{label}</dt><dd className="m-0 text-right font-semibold">{value ?? '—'}</dd></div>;
}

const skeleton = (
  <div className="space-y-4">
    <Card className="space-y-2">
      <div className="flex gap-2"><div className="grow space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-3 w-40" /></div><Skeleton className="h-6 w-16 rounded-full" /></div>
      <Skeleton className="h-3 w-56" />
      <div className="grid grid-cols-2 gap-2"><Skeleton className="h-11" /><Skeleton className="h-11" /></div>
    </Card>
    <div className="grid grid-cols-2 gap-2"><Skeleton className="h-11" /><Skeleton className="h-11" /></div>
    <Skeleton className="h-44" />
    <Skeleton className="h-16" />
  </div>
);

function Detail() {
  const id = useSearchParams().get('id');
  const q = useTrainerRpc<MemberDetail>(id ? 'trainer_member' : null, { p_member: id });
  if (!id) {
    return (
      <>
        <TrainerHeader title="Member" back="/t/members/" />
        <Card>
          <EmptyState title="No member picked" body="This link is missing which member to show." action={<Link href="/t/members/" className={buttonClass('primary', 'sm')}>Find a member</Link>} />
        </Card>
      </>
    );
  }
  return (
    <>
      <TrainerHeader title="Member" back="/t/members/" />
      <Loaded q={q} skeleton={skeleton} home="/t/members/" offlineNote="Call and WhatsApp still work; editing plans or taking fees needs a connection."
        other={<Link href="/t/members/" className={buttonClass('line', 'sm')}>Back to members</Link>}>
        {(m) => (
          <div className="space-y-4">
            <Card>
              <div className="flex items-start gap-2">
                <div className="min-w-0 grow">
                  <h2 className="bc text-[30px] leading-none">{m.name}</h2>
                  <div className="mt-1 text-sm text-mut">{m.no} · {m.branch}{m.trainer ? ` · trainer ${m.trainer}` : ''}</div>
                </div>
                <StatusTag status={m.status} />
              </div>
              <div className="mt-2 text-sm">{m.plan ?? 'No plan'}{m.ends_on ? ` · ends ${dayLabel(m.ends_on, { year: true })}` : ''}</div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a href={`tel:${m.phone}`} className={buttonClass('soft', undefined, true)}>Call</a>
                <a href={waLink(m.phone)} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', undefined, true)}>WhatsApp</a>
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-2">
              {m.can.workouts && <Link href={`/t/plans/edit/?member=${m.id}&kind=workout`} className={buttonClass('primary', undefined, true)}>Edit workout</Link>}
              {m.can.workouts && <Link href={`/t/plans/edit/?member=${m.id}&kind=diet`} className={buttonClass('primary', undefined, true)}>Edit diet</Link>}
              {m.can.collect && <Link href={`/t/collect/?member=${m.id}`} className={buttonClass('volt', undefined, true)}>₹ Collect fee</Link>}
              {m.can.codes && <Link href={`/t/codes/?member=${m.id}`} className={buttonClass('line', undefined, true)}>App code</Link>}
            </div>

            <section>
              <SectionLabel>Profile</SectionLabel>
              <Card>
                <dl className="m-0 text-sm">
                  <Row label="Goal" value={m.goal} />
                  <Row label="Level" value={m.level} />
                  <Row label="Height" value={m.height_cm ? `${m.height_cm} cm` : null} />
                  <Row label="Weight" value={m.weight_kg ? `${m.weight_kg} kg` : null} />
                  <Row label="Prefers" value={m.preferred_time} />
                  <Row label="Emergency contact" value={m.emergency_contact} />
                </dl>
                <div className="mt-2 text-sm font-bold">Health notes</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {m.health_notes?.length ? m.health_notes.map((h) => <Tag key={h} tone="orange">{h}</Tag>) : <span className="text-sm text-mut">None</span>}
                </div>
              </Card>
            </section>

            <section>
              <SectionLabel>Attendance</SectionLabel>
              <Card>
                <div className="text-sm"><b>{m.visits_30d}</b> visits in the last 30 days{m.last_visit ? ` · last ${dayLabel(m.last_visit)}` : ''}</div>
              </Card>
            </section>

            {m.weights.length > 0 && (
              <section>
                <SectionLabel>Weight</SectionLabel>
                <Card>
                  <Line points={m.weights.map((w) => w.kg)} label="Weight trend" first={`${m.weights[0]!.kg} kg`} last={`${m.weights.at(-1)!.kg} kg`} />
                </Card>
              </section>
            )}

            <section>
              <SectionLabel>Current plan</SectionLabel>
              <Card className="space-y-2 text-sm">
                {m.workout ? (
                  <div><b>{m.workout.name}</b> · {m.workout.days.map((d) => d.name).join(' · ')}</div>
                ) : (
                  <div className="text-mut">No workout from a trainer yet.{m.can.workouts && <> <Link href={`/t/plans/edit/?member=${m.id}&kind=workout`} className="font-bold">Write one</Link></>}</div>
                )}
                {m.diet ? <div><b>{m.diet.name}</b>{m.diet.kcal_target ? ` · ${m.diet.kcal_target} kcal` : ''}</div> : (
                  <div className="text-mut">No diet from a trainer yet.{m.can.workouts && <> <Link href={`/t/plans/edit/?member=${m.id}&kind=diet`} className="font-bold">Write one</Link></>}</div>
                )}
              </Card>
            </section>
          </div>
        )}
      </Loaded>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={skeleton}><Detail /></Suspense>;
}
