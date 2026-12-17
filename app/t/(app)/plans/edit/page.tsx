'use client';

/**
 * Plan builder for one member (§12, flow 6): workout days or diet meals, then Send (saves and tells the member).
 *
 * States that can't happen here:
 * - Empty list: it's a form; a member with no plan yet simply starts blank (or from a template).
 * - Offline queueing: sending is deliberately NOT queued — it replaces the member's current plan and tells them, so
 *   it must reach the gym when Send is tapped. What was written stays on the page (and in the shell's draft store).
 * Built: loading (form-shaped skeleton), slow, load error, offline note, empty (no member picked → one next step),
 * no results (exercise not in the library: close names, or keep your own), per-field errors (name, days, kcal),
 * send errors with Try again, success (toast + what happens next), permission denied, session expired (shell).
 */
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Field';
import { Tag } from '@/components/ui/Tag';
import { EmptyState, ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { NotQueued } from '@/components/trainer/NotQueued';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { DAYS_ERRORS, DaysEditor, toDays, type Day } from '@/components/trainer/plans/DaysEditor';
import type { PlanFor, PlansData } from '@/components/trainer/types';
import { errorCopy, fieldOf } from '@/lib/data/copy';

type Meal = 'breakfast' | 'lunch' | 'snack' | 'dinner';
const MEALS: { meal: Meal; label: string }[] = [{ meal: 'breakfast', label: 'Breakfast' }, { meal: 'lunch', label: 'Lunch' }, { meal: 'snack', label: 'Snack' }, { meal: 'dinner', label: 'Dinner' }];

function MemberCard({ m }: { m: PlanFor['member'] }) {
  return (
    <Card className="text-sm">
      <div className="font-bold">{m.name} · {m.no}</div>
      <div className="mt-1 text-mut">{m.goal ?? 'No goal set'}</div>
      {!!m.health_notes?.length && <div className="mt-1.5 flex flex-wrap gap-1.5">{m.health_notes.map((h) => <Tag key={h} tone="orange">{h}</Tag>)}</div>}
    </Card>
  );
}

const NOT_QUEUED = "Plans aren't saved to send later: sending replaces the member's current plan and tells them.";
type Err = { code: string; field?: string; msg: string };
const fieldFor = (code: string) => (DAYS_ERRORS[code] ?? fieldOf(code));

function useSend(memberId: string, memberName: string) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err | null>(null);
  const fail = (code: string) => {
    setErr({ code, field: fieldFor(code), msg: code === 'offline' ? `${errorCopy('offline')} ${NOT_QUEUED} What you wrote stays here.` : errorCopy(code) });
    return false;
  };
  const send = async (fn: string, p: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    const r = await trainerCall(fn, { p: { member_id: memberId, ...p } });
    setBusy(false);
    if (!r.ok) { if (r.error !== 'signed_out') fail(r.error); return; }
    toast({ text: doneText(`Sent to ${memberName.split(' ')[0]}.`, 'They see it in their app now and get a notification.') });
    router.push(`/t/member/?id=${memberId}`);
  };
  const at = (field: string) => (err?.field === field ? err.msg : undefined);
  const rest = (retry: () => void) => err && !err.field
    ? <ErrorState message={err.msg} onRetry={['offline', 'server', 'timeout'].includes(err.code) ? retry : undefined} />
    : err ? <p role="alert" className="text-sm font-semibold text-red">Fix the field marked in red above, then send again.</p> : null;
  return { send, busy, fail, at, rest };
}

function WorkoutForm({ d, templates }: { d: PlanFor; templates: PlansData['templates'] }) {
  const [name, setName] = useState(d.workout?.name ?? '');
  const [notes, setNotes] = useState(d.workout?.notes ?? '');
  const [days, setDays] = useState<Day[]>(toDays(d.workout?.days));
  const { send, busy, fail, at, rest } = useSend(d.member.id, d.member.name);
  const go = () => {
    if (!name.trim()) return fail('plan_name');
    if (!days.length) return fail('no_days');
    void send('save_trainer_workout', { name, notes, days });
  };
  const applyTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setDays(toDays(t.days));
    if (!name.trim()) setName(t.name);
  };
  return (
    <div className="space-y-3">
      {templates.length > 0 && (
        <Select label={days.length ? 'Replace with a template' : 'Start from a template'} value="" onChange={(e) => applyTemplate(e.target.value)}
          options={[{ value: '', label: days.length ? 'Keep these days' : 'Start blank' }, ...templates.map((t) => ({ value: t.id, label: `${t.name} · ${t.days.length} days` }))]} />
      )}
      <Input label="Plan name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fat loss · 4 days" error={at('name')} />
      <DaysEditor days={days} onChange={setDays} error={at('days')} />
      <Textarea label="Notes for the member" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
      <NotQueued why={NOT_QUEUED} instead="Keep this page open and send when you're back online — what you wrote stays." />
      {rest(go)}
      <Button block disabled={busy} onClick={go}>{busy ? 'Sending…' : 'Send to member'}</Button>
    </div>
  );
}

function DietForm({ d }: { d: PlanFor }) {
  const [name, setName] = useState(d.diet?.name ?? '');
  const [kcal, setKcal] = useState(d.diet?.kcal_target ? String(d.diet.kcal_target) : '');
  const [notes, setNotes] = useState(d.diet?.notes ?? '');
  const [meals, setMeals] = useState<Record<Meal, string>>(() => ({
    breakfast: (d.diet?.meals.breakfast ?? []).join('\n'), lunch: (d.diet?.meals.lunch ?? []).join('\n'),
    snack: (d.diet?.meals.snack ?? []).join('\n'), dinner: (d.diet?.meals.dinner ?? []).join('\n'),
  }));
  const { send, busy, fail, at, rest } = useSend(d.member.id, d.member.name);
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const go = () => {
    if (!name.trim()) return fail('plan_name');
    if (kcal && (Number(kcal) < 800 || Number(kcal) > 6000)) return fail('bad_kcal');
    void send('save_trainer_diet', {
      name, notes, kcal_target: kcal ? Number(kcal) : null,
      meals: { breakfast: lines(meals.breakfast), lunch: lines(meals.lunch), snack: lines(meals.snack), dinner: lines(meals.dinner) },
    });
  };
  return (
    <div className="space-y-3">
      <Input label="Diet name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. 1,600 kcal · vegetarian" error={at('name')} />
      <Input label="Calories a day (optional)" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/\D/g, '').slice(0, 4))}
        hint="Between 800 and 6000, or leave empty." error={at('kcal')} />
      {MEALS.map(({ meal, label }) => (
        <Textarea key={meal} label={label} hint="One item per line" value={meals[meal]} onChange={(e) => setMeals((m) => ({ ...m, [meal]: e.target.value }))} />
      ))}
      <Textarea label="Notes for the member" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
      <NotQueued why={NOT_QUEUED} instead="Keep this page open and send when you're back online — what you wrote stays." />
      {rest(go)}
      <Button block disabled={busy} onClick={go}>{busy ? 'Sending…' : 'Send to member'}</Button>
    </div>
  );
}

const skeleton = (
  <div className="space-y-3">
    <Skeleton className="h-20" />
    <Skeleton className="h-11" />
    <Skeleton className="h-11" />
    <Skeleton className="h-32" />
    <Skeleton className="h-11" />
  </div>
);

function Edit() {
  const sp = useSearchParams();
  const member = sp.get('member');
  const kind = sp.get('kind') === 'diet' ? 'diet' : 'workout';
  const q = useTrainerRpc<PlanFor>(member ? 'trainer_plan_for' : null, { p_member: member });
  const plans = useTrainerRpc<PlansData>(kind === 'workout' ? 'trainer_plans' : null);
  return (
    <>
      <TrainerHeader title={kind === 'diet' ? 'Diet' : 'Workout'} back={member ? `/t/member/?id=${member}` : '/t/plans/'} />
      {!member ? (
        <Card>
          <EmptyState title="No member picked" body="Plans are written for one member at a time." action={<Link href="/t/plans/" className={buttonClass('primary', 'sm')}>Pick a member</Link>} />
        </Card>
      ) : (
      <Loaded q={q} skeleton={skeleton} home="/t/plans/" offlineNote="You can keep writing; sending needs a connection."
        other={<Link href="/t/plans/" className={buttonClass('line', 'sm')}>Back to plans</Link>}>
        {(d) => (
          <div className="space-y-3">
            <MemberCard m={d.member} />
            {kind === 'diet' ? <DietForm key={d.member.id} d={d} /> : <WorkoutForm key={`${d.member.id}:${plans.data ? 1 : 0}`} d={d} templates={plans.data?.templates ?? []} />}
          </div>
        )}
      </Loaded>
      )}
    </>
  );
}

export default function Page() {
  return <Suspense fallback={skeleton}><Edit /></Suspense>;
}
