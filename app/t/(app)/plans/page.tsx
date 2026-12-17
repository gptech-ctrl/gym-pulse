'use client';

/**
 * Plans (§12): my members' plans (edit / send) and the gym's templates.
 *
 * States that can't happen here:
 * - No results: no search on this page (find any member from Members).
 * - Form validation / success / offline actions: the page only lists; writing a plan or template happens on its own
 *   page with its own states.
 * Built: loading (list-shaped skeleton), slow, error, offline (lists stay), empty (no members / no templates, each
 * with one next step), permission denied, session expired (shell).
 */
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { Loaded } from '@/components/portal/Page';
import { useTrainerRpc } from '@/components/trainer/data';
import type { PlansData } from '@/components/trainer/types';

const rows = (n: number) => (
  <div className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex min-h-16 items-center gap-2 px-4 py-2.5">
        <div className="grow space-y-1.5"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-48" /></div>
        <Skeleton className="h-9 w-20" /><Skeleton className="h-9 w-14" />
      </div>
    ))}
  </div>
);
const skeleton = <div className="space-y-4"><Skeleton className="h-3 w-24" />{rows(4)}<Skeleton className="h-3 w-24" />{rows(2)}</div>;

export default function Page() {
  const q = useTrainerRpc<PlansData>('trainer_plans');
  return (
    <div className="space-y-4">
      <h1 className="bc text-[40px] leading-none uppercase">Plans</h1>
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="You can read plans; sending a plan needs a connection.">
        {(d) => (
          <>
            <section>
              <SectionLabel>My members</SectionLabel>
              {d.members.length === 0 ? (
                <Card>
                  <EmptyState
                    title="No members assigned to you yet"
                    body="The desk assigns members to trainers. Once they do, you can write their workout and diet here."
                    action={<Link href="/t/members/" className={buttonClass('line', 'sm')}>Open members</Link>}
                  />
                </Card>
              ) : (
                <ul aria-label="My members" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
                  {d.members.map((m) => (
                    <li key={m.id} className="flex min-h-16 items-center gap-2 px-4 py-2.5">
                      <div className="min-w-0 grow">
                        <div className="truncate font-bold">{m.name}</div>
                        <div className="truncate text-xs text-mut">{m.workout ? m.workout.name : 'No workout yet'} · {m.diet ? m.diet.name : 'no diet yet'}</div>
                      </div>
                      <Link href={`/t/plans/edit/?member=${m.id}&kind=workout`} aria-label={`Workout for ${m.name}`} className={buttonClass('soft', 'sm')}>Workout</Link>
                      <Link href={`/t/plans/edit/?member=${m.id}&kind=diet`} aria-label={`Diet for ${m.name}`} className={buttonClass('line', 'sm')}>Diet</Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <div className="flex items-center justify-between">
                <SectionLabel>Templates</SectionLabel>
                <Link href="/t/plans/template/" className={buttonClass('ghost', 'sm')}>+ New template</Link>
              </div>
              <ul aria-label="Templates" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
                {d.templates.map((t) => (
                  <li key={t.id}>
                    <Link href={`/t/plans/template/?id=${t.id}`} className="block min-h-14 px-4 py-2.5 no-underline">
                      <div className="font-bold">{t.name}</div>
                      <div className="text-xs text-mut">{t.days.length} days · {t.days.map((x) => x.name).join(' · ')}</div>
                    </Link>
                  </li>
                ))}
                {d.templates.length === 0 && (
                  <li className="px-4 py-3 text-sm text-mut">
                    No templates yet. A template is a workout you can reuse for many members.{' '}
                    <Link href="/t/plans/template/" className="font-bold">Make the first one</Link>
                  </li>
                )}
              </ul>
            </section>
          </>
        )}
      </Loaded>
    </div>
  );
}
