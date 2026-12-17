'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useWakeLock } from '@/lib/pwa/native';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { bigTitle } from '@/components/member/MemberHeader';
import { OUTBOX_EVENT, flushWrites, pendingWrites, sendOrQueue } from '@/components/member/outbox';
import type { PlanDay, WorkoutPlan } from '@/components/member/workout/types';
import { OwnPlan } from '@/components/member/workout/OwnPlan';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Overlay';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { errorCopy } from '@/lib/data/copy';
import type { FlushResult } from '@/lib/data/outbox';
import { cn } from '@/lib/cn';
import { dayLabel, isStaleDay } from '@/lib/dates';
import { bump, lastLabel, newClientId, volume, type LastSet } from '@/lib/member/workout';

type LogSet = { client_id: string; exercise_name: string; set_no: number; reps: number | null; weight_kg: number | null; done: boolean };
export type WorkoutData = {
  today: string; tz?: string; plan: WorkoutPlan | null; own: WorkoutPlan | null; day_id: string | null;
  log: { id: string; day_id: string | null; finished_at: string | null; sets: LogSet[] } | null;
  last: Record<string, LastSet[]>;
};

/**
 * Workout: today's session (log sets, finish) and My own plan (components/member/workout/OwnPlan.tsx).
 * States built: loading (title + exercise cards skeleton), error (LoadError + retry, or open My plan), offline (last
 * copy; ticking sets is queued on this phone and sent later — each set has its own id, so it's saved once; finishing
 * and saving your own plan say why they need a connection), slow (Loaded), empty (no workout today → build my own
 * plan), validation ("tick a set first"; own plan: day name under the field), success (summary with what's next;
 * "Plan saved" toast), session expired (shell; ticked sets stay in the outbox).
 * Can't happen here:
 * - No results: exercises are typed freely with suggestions — anything you type can be added, so there's no dead end.
 * - Permission denied: a member only logs and plans their own workouts.
 */
export default function WorkoutPage() {
  return <Suspense fallback={<WorkoutSkeleton />}><Workout /></Suspense>;
}

function WorkoutSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-3 w-40" /><Skeleton className="h-9 w-52" />
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-[22px]" />)}
      <Skeleton className="h-11 rounded-xl" />
    </div>
  );
}

function Workout() {
  const view = useSearchParams().get('view') === 'own' ? 'own' : 'today';
  const router = useRouter();
  const q = useMemberRpc<WorkoutData>('member_workout');
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between"><h1 className={bigTitle}>Workout</h1><Link href="/m/plan/" className="text-sm font-bold text-mut no-underline">My plan ›</Link></div>
      <Segmented ariaLabel="Workout view" value={view} onChange={(v) => router.replace(v === 'own' ? '/m/workout/?view=own' : '/m/workout/', { scroll: false })}
        options={[{ value: 'today', label: "Today's workout" }, { value: 'own', label: 'My own plan' }]} />
      <Loaded q={q} home="/m/" skeleton={<WorkoutSkeleton />}
        offlineNote="You can still tick sets — they're kept on this phone and sent when you're back online. Finishing the workout needs a connection."
        other={<Link href="/m/plan/" className="text-sm font-bold">Open My plan</Link>}>{(d) => (view === 'own' ? <OwnPlan own={d.own} onSaved={q.reload} /> : <Today d={d} />)}</Loaded>
    </div>
  );
}

function Today({ d }: { d: WorkoutData }) {
  const day = d.plan?.days.find((x) => x.id === d.day_id) ?? d.plan?.days[0];
  if (!d.plan || !day) {
    return <Card><EmptyState title="No workout for today" body="Your trainer hasn’t sent a plan and you don’t have your own yet. Ask your trainer, or build your own now."
      action={<Link href="/m/workout/?view=own" className={buttonClass('primary', undefined, true)}>Build my own plan</Link>} /></Card>;
  }
  return <Session key={day.id} d={d} day={day} />;
}

type Row = LogSet & { exercise_id: string | null };

/** Sets ticked offline for this day that haven't reached the server yet. */
function queuedSets(d: WorkoutData, day: PlanDay): Row[] {
  return pendingWrites().filter((w) => w.fn === 'save_sets').flatMap((w) => {
    const p = w.args.p as { day: string; day_id: string; sets: Row[] };
    return p.day === d.today && p.day_id === day.id ? p.sets : [];
  });
}

function initRows(d: WorkoutData, day: PlanDay): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  const queued = queuedSets(d, day);
  for (const it of day.items) {
    const last = d.last[it.name] ?? [];
    const planReps = Number.parseInt(it.reps, 10);
    out[it.name] = Array.from({ length: it.sets }, (_, i) => {
      const waiting = queued.find((s) => s.exercise_name === it.name && s.set_no === i + 1);
      if (waiting) return waiting;
      const logged = d.log?.sets.find((s) => s.exercise_name === it.name && s.set_no === i + 1);
      if (logged) return { ...logged, exercise_id: it.exercise_id };
      const prev = last.find((s) => s.set_no === i + 1) ?? last[last.length - 1];
      return { client_id: newClientId(), exercise_name: it.name, exercise_id: it.exercise_id, set_no: i + 1,
        reps: prev?.reps ?? (Number.isFinite(planReps) ? planReps : null), weight_kg: prev?.weight_kg ?? 0, done: false };
    });
  }
  return out;
}

type Summary = { sets: number; volume_kg: number; prs: { exercise: string; weight_kg: number }[] };
const kg = (n: number) => `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(n)} kg`;

function Session({ d, day }: { d: WorkoutData; day: PlanDay }) {
  useWakeLock(true); // screen stays on while logging sets (§10.6)
  const [rows, setRows] = useState(() => initRows(d, day));
  const [logId, setLogId] = useState(d.log?.id ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(() => queuedSets(d, day).length > 0);
  const all = useMemo(() => Object.values(rows).flat(), [rows]);
  const stale = isStaleDay(d.today, d.tz); // a page cached on an earlier day, opened offline: don't log to that day

  // When the outbox sends this workout's sets, pick up the log id it got back.
  useEffect(() => {
    const on = (e: Event) => {
      const r = (e as CustomEvent<FlushResult | undefined>).detail;
      if (r) for (const v of r.results.values()) { const id = (v as { log_id?: string } | null)?.log_id; if (id) setLogId(id); }
      setWaiting(queuedSets(d, day).length > 0);
    };
    window.addEventListener(OUTBOX_EVENT, on);
    return () => window.removeEventListener(OUTBOX_EVENT, on);
  }, [d, day]);

  const update = (name: string, i: number, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [name]: r[name]!.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  async function save(row: Row) {
    const r = await sendOrQueue<{ log_id: string }>(`set:${row.client_id}`, 'save_sets', { p: { day: d.today, day_id: day.id, sets: [row] } });
    if (!r.ok) { if (r.error !== 'signed_out') setErr(errorCopy(r.error)); return false; }
    setErr(null);
    if (r.queued) setWaiting(true); else setLogId(r.data.log_id);
    return true;
  }

  async function toggle(name: string, i: number) {
    if (stale) return;
    const row = { ...rows[name]![i]!, done: !rows[name]![i]!.done };
    update(name, i, { done: row.done });
    if (!(await save(row))) update(name, i, { done: !row.done });
  }

  async function finish() {
    const FIRST = 'Tick at least one set first — tap the circle at the end of a set when you finish it.';
    const OFFLINE_FINISH = 'You’re offline. Finishing adds up your sets and records on the gym’s server, so it needs a connection. Your ticked sets are safe on this phone — tap Finish workout when you’re back online.';
    if (!all.some((s) => s.done)) return setErr(FIRST);
    setBusy(true);
    let id = logId;
    if (pendingWrites().length) {
      const f = await flushWrites();
      for (const v of f.results.values()) id = (v as { log_id?: string } | null)?.log_id ?? id;
      if (queuedSets(d, day).length) { setBusy(false); return setErr(OFFLINE_FINISH); }
    }
    if (!id) { setBusy(false); return setErr(FIRST); }
    const r = await memberCall<Summary>('finish_workout', { p_log: id });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      return setErr(r.error === 'offline' ? OFFLINE_FINISH : errorCopy(r.error));
    }
    setErr(null);
    setSummary(r.data);
  }

  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-bold text-mut">{d.plan?.author === 'trainer' ? `FROM ${(d.plan.by ?? 'YOUR TRAINER').toUpperCase()}` : 'MY PLAN'} · DAY {day.idx + 1}</div>
        <h2 className="bc m-0 text-[34px] uppercase leading-none">{day.name}</h2>
        {d.log?.finished_at && <div className="mt-1 text-sm font-bold text-grn">Finished today ✓</div>}
        {stale && <p role="status" className="m-0 mt-1 text-sm font-semibold text-ora">Showing {dayLabel(d.today, { weekday: true })}. Connect to the internet to log today&apos;s workout.</p>}
      </div>
      {day.items.map((it) => (
        <fieldset key={it.id} role="group" aria-label={it.name} className="m-0 rounded-[22px] border-0 bg-card p-3 shadow-[var(--shadow)]">
          <b className="block">{it.name}</b>
          <div className="text-xs text-mut">{d.last[it.name] ? `Last time: ${lastLabel(d.last[it.name])}` : `${it.sets} × ${it.reps}`}</div>
          <div className="mt-2 space-y-1.5">
            {rows[it.name]!.map((s, i) => (
              <div key={s.client_id} className="flex items-center gap-2">
                <span className="w-10 text-xs font-bold text-mut">Set {s.set_no}</span>
                <button type="button" aria-label={`Set ${s.set_no}: remove 2.5 kg`} disabled={s.done} onClick={() => update(it.name, i, { weight_kg: bump(s.weight_kg, -1) })}
                  className="grid h-11 w-11 place-items-center rounded-xl bg-tile text-lg font-bold disabled:opacity-40">−</button>
                <span aria-label={`Set ${s.set_no} weight`} className="w-16 text-center text-sm font-bold">{`${s.weight_kg ?? 0} kg`}</span>
                <button type="button" aria-label={`Set ${s.set_no}: add 2.5 kg`} disabled={s.done} onClick={() => update(it.name, i, { weight_kg: bump(s.weight_kg, 1) })}
                  className="grid h-11 w-11 place-items-center rounded-xl bg-tile text-lg font-bold disabled:opacity-40">+</button>
                <input aria-label={`Set ${s.set_no} reps`} inputMode="numeric" value={s.reps ?? ''} disabled={s.done}
                  onChange={(e) => update(it.name, i, { reps: e.target.value === '' ? null : Math.min(200, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                  className="h-11 w-14 rounded-xl bg-tile text-center text-sm font-bold disabled:opacity-60" />
                <span className="text-xs text-mut">reps</span>
                <button type="button" aria-label={s.done ? `Set ${s.set_no} done` : `Mark set ${s.set_no} done`} disabled={stale} onClick={() => toggle(it.name, i)}
                  className={cn('ml-auto grid h-11 w-11 place-items-center rounded-full border-2 font-extrabold', s.done ? 'border-transparent bg-[#D4FF3A] text-[#101114]' : 'border-line')}>
                  {s.done ? '✓' : ''}
                </button>
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <Card className="flex items-center justify-between text-sm"><span className="text-mut">Volume so far</span><b>{kg(volume(all))}</b></Card>
      {waiting && <p role="status" className="m-0 text-sm font-semibold text-mut">Saved on this phone — it sends when you&apos;re back online.</p>}
      {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
      <Button block disabled={busy || stale} onClick={finish}>Finish workout</Button>
      {summary && (
        <Modal open onClose={() => setSummary(null)} title="Workout done">
          <div className="grid grid-cols-2 gap-3 text-center">
            <Card className="bg-tile shadow-none"><div className="bc text-[30px]">{summary.sets}</div><div className="text-sm">{summary.sets} sets</div></Card>
            <Card className="bg-tile shadow-none"><div className="bc text-[30px]">{kg(Number(summary.volume_kg))}</div><div className="text-sm">volume</div></Card>
          </div>
          {summary.prs.map((p) => <p key={p.exercise} className="m-0 mt-3 font-bold text-grn">New best · {p.exercise} {Number(p.weight_kg)} kg</p>)}
          <p className="m-0 mt-3 text-sm text-mut">Next: your trainer sees this session, and Body &amp; lifts shows your updated records.</p>
          <Link href="/m/" className={cn(buttonClass('primary', undefined, true), 'mt-4')}>Back to Home</Link>
        </Modal>
      )}
    </div>
  );
}
