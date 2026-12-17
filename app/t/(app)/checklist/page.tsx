'use client';

/**
 * Today's checklist. A QR sticker links here with ?qr=<token>: opening the link ticks that task.
 *
 * States that can't happen here:
 * - No results: no search on this page.
 * - Form validation: ticks have no typed fields (the report-a-problem box has its own per-field error).
 * Built: loading (checklist-shaped skeleton), slow, error (retry + check in from Today), offline (saved list stays,
 * ticks queue on this phone and sync later — SyncNote), empty (not checked in / no tasks, one next step each),
 * permission denied (camera: why + phone camera app / report it), success toasts, session expired (shell).
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { EmptyState, ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { Loaded } from '@/components/portal/Page';
import { useTrainerRpc } from '@/components/trainer/data';
import { tickOrQueue } from '@/components/trainer/outbox';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { ReportIssue } from '@/components/trainer/checklist/ReportIssue';
import { TaskList } from '@/components/trainer/checklist/TaskList';
import type { Home, Task } from '@/components/trainer/types';
import { SyncNote } from '@/components/trainer/checklist/SyncNote';
import { errorCopy } from '@/lib/data/copy';
import { liveChecklist } from '@/lib/trainer/ticks';
import { todayInTz } from '@/lib/dates';

const SLOTS: { slot: Task['slot']; label: string }[] = [{ slot: 'opening', label: 'Opening' }, { slot: 'midday', label: 'Midday' }, { slot: 'closing', label: 'Closing' }];

const skeleton = (
  <div className="space-y-4">
    <Skeleton className="h-4 w-28" />
    {[3, 2].map((n, s) => (
      <div key={s} className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <div className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <Skeleton className="size-9 rounded-full" />
              <div className="grow space-y-1.5"><Skeleton className="h-4 w-44" /><Skeleton className="h-3 w-24" /></div>
              <Skeleton className="h-9 w-16" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

function Checklist() {
  const q = useTrainerRpc<Home>('trainer_home');
  const qr = useSearchParams().get('qr');
  const router = useRouter();
  const toast = useToast();
  const [err, setErr] = useState<string | null>(null);
  const sent = useRef<string | null>(null);
  const day = q.data ? liveChecklist(q.data).day : q.error ? todayInTz() : null;

  useEffect(() => {
    if (!qr || !day || sent.current === qr) return;
    sent.current = qr;
    void tickOrQueue(`tick:qr:${qr}:${day}`, { qr, day, done: true, client_id: crypto.randomUUID() }).then((r) => {
      if (!r.ok) { if (r.error !== 'signed_out') setErr(errorCopy(r.error)); }
      else if (r.queued) toast({ text: doneText('Saved on this phone.', 'It will sync when you are back online.') });
      else { toast({ text: doneText(`Ticked · ${(r.data as { name?: string } | undefined)?.name ?? 'task'}`, 'The desk sees it on the checklist.') }); q.reload(); }
      router.replace('/t/checklist/');
    });
  }, [qr, day, toast, router, q]);

  return (
    <>
      <TrainerHeader title="Checklist" />
      {err && <div className="mb-3"><ErrorState message={err} other={<span className="text-ink">Scan the sticker again, or tick it from the list below.</span>} /></div>}
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="Ticks are saved on this phone and sent when you're back online.">
        {(cached) => { const live = liveChecklist(cached); const h = { ...cached, today: live.day, tasks: live.tasks }; return !h.shift ? (
          <Card>
            <EmptyState
              title="You haven't checked in"
              body="The checklist belongs to a branch, so check in to a branch to see its tasks."
              action={<Link href="/t/" className={buttonClass('primary', 'sm')}>Check in</Link>}
            />
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="text-sm font-bold text-mut">{h.shift.branch}</div>
            <SyncNote staleFrom={live.stale ? cached.today : null} onSent={q.reload} />
            {SLOTS.map(({ slot, label }) => {
              const tasks = h.tasks.filter((t) => t.slot === slot);
              return tasks.length ? (
                <section key={slot}>
                  <SectionLabel>{label}</SectionLabel>
                  <TaskList tasks={tasks} gymId={h.gym_id} day={h.today} tz={h.tz} onChanged={q.reload} />
                </section>
              ) : null;
            })}
            {!h.tasks.length && (
              <Card>
                <EmptyState
                  title="No tasks for you here today"
                  body="The gym admin hasn't set checklist tasks for your role at this branch."
                  action={<Link href="/t/" className={buttonClass('line', 'sm')}>Back to today</Link>}
                />
              </Card>
            )}
            <ReportIssue branchId={h.shift.branch_id} />
          </div>
        ); }}
      </Loaded>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={skeleton}><Checklist /></Suspense>;
}
