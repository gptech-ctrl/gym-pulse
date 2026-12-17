'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { bigTitle } from '@/components/member/MemberHeader';
import { OUTBOX_EVENT, pendingWrites, sendOrQueue } from '@/components/member/outbox';
import { MEALS, MEAL_LABEL, type DietPlan, type Meal } from '@/components/member/workout/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel, isStaleDay } from '@/lib/dates';
import { FOODS } from '@/lib/member/foods';

type Data = { today: string; tz?: string; plan: DietPlan | null; own: DietPlan | null; ticks: Partial<Record<Meal, boolean>>; water: number };

/**
 * Diet: Today (meal ticks + water) and My own plan.
 * States built: loading (skeleton of meal cards + water), error (LoadError + retry), offline (ticks and water are
 * queued on this phone and sent later; saving your own plan is explained instead), slow (Loaded), empty (no plan →
 * "Build my own plan"), validation (water limit under the water card), success (toasts with what happens next),
 * session expired (shell; typed foods are kept by the draft restorer).
 * Can't happen here:
 * - No results: adding a food is free text with suggestions — any food you type can be added, so there's no dead end.
 * - Permission denied: a member only ever reads and writes their own diet.
 */
export default function DietPage() {
  return <Suspense fallback={<DietSkeleton />}><Diet /></Suspense>;
}

function DietSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-40" />
      {MEALS.map((m) => <Skeleton key={m} className="h-[72px] rounded-[22px]" />)}
      <Skeleton className="h-28 rounded-[22px]" />
    </div>
  );
}

function Diet() {
  const view = useSearchParams().get('view') === 'own' ? 'own' : 'today';
  const router = useRouter();
  const q = useMemberRpc<Data>('member_diet');
  return (
    <div className="space-y-3">
      <h1 className={bigTitle}>Diet</h1>
      <Segmented ariaLabel="Diet view" value={view} onChange={(v) => router.replace(v === 'own' ? '/m/diet/?view=own' : '/m/diet/', { scroll: false })}
        options={[{ value: 'today', label: 'Today' }, { value: 'own', label: 'My own plan' }]} />
      <Loaded q={q} home="/m/" skeleton={<DietSkeleton />}
        offlineNote="Meal ticks and water still work — they're kept on this phone and sent when you're back online. Saving your own plan needs a connection.">{(d) => (view === 'own' ? <OwnDiet own={d.own} onSaved={q.reload} /> : <Today d={d} />)}</Loaded>
    </div>
  );
}

/** Ticks and water saved on the phone while offline, laid over the last loaded answer. */
function withQueued(d: Data) {
  let ticks = { ...d.ticks }, water = d.water;
  for (const w of pendingWrites()) {
    if (w.args.p_day !== d.today) continue;
    if (w.fn === 'tick_meal') ticks = { ...ticks, [w.args.p_meal as Meal]: w.args.p_done as boolean };
    if (w.fn === 'set_water') water = w.args.p_glasses as number;
  }
  return { ticks, water };
}

function Today({ d }: { d: Data }) {
  const [ticks, setTicks] = useState(() => withQueued(d).ticks);
  const [water, setWater] = useState(() => withQueued(d).water);
  const [err, setErr] = useState<string | null>(null);
  const [waterMsg, setWaterMsg] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const toast = useToast();
  // The "kept on this phone" note goes away once the outbox has sent today's ticks and water.
  useEffect(() => {
    const on = () => setQueued(pendingWrites().some((w) => w.args.p_day === d.today && (w.fn === 'tick_meal' || w.fn === 'set_water')));
    window.addEventListener(OUTBOX_EVENT, on);
    return () => window.removeEventListener(OUTBOX_EVENT, on);
  }, [d.today]);
  const stale = isStaleDay(d.today, d.tz); // cached on an earlier day and opened offline: don't tick that day

  async function tick(meal: Meal, done: boolean) {
    setTicks((t) => ({ ...t, [meal]: done }));
    const r = await sendOrQueue(`tick:${d.today}:${meal}`, 'tick_meal', { p_day: d.today, p_meal: meal, p_done: done });
    if (!r.ok) { setTicks((t) => ({ ...t, [meal]: !done })); if (r.error !== 'signed_out') setErr(errorCopy(r.error)); return; }
    setErr(null);
    setQueued(r.queued);
    const all = MEALS.every((x) => (x === meal ? done : !!ticks[x]) || !d.plan?.meals[x].length);
    if (done && all) toast({ text: doneText('All meals ticked.', 'Your trainer sees today as on plan. Tomorrow’s meals show here in the morning.') });
  }
  async function glasses(n: number) {
    if (n > 30) return setWaterMsg('30 glasses is the most you can log in a day. Tap − if you added one by mistake.');
    if (n < 0) return setWaterMsg('Already at 0. Tap + each time you finish a glass.');
    setWaterMsg(null);
    const prev = water;
    setWater(n);
    const r = await sendOrQueue(`water:${d.today}`, 'set_water', { p_day: d.today, p_glasses: n });
    if (!r.ok) { setWater(prev); if (r.error !== 'signed_out') setErr(errorCopy(r.error)); return; }
    setErr(null);
    setQueued(r.queued);
  }

  return (
    <div className="space-y-3">
      {stale && <p role="status" className="m-0 text-sm font-semibold text-ora">Showing {dayLabel(d.today, { weekday: true })}. Connect to the internet to tick today&apos;s meals.</p>}
      {d.plan ? (
        <>
          <div className="text-sm text-mut">{d.plan.name}{d.plan.kcal_target ? ` · ${d.plan.kcal_target} kcal` : ''}</div>
          {MEALS.map((m) => (
            <fieldset key={m} role="group" aria-label={MEAL_LABEL[m]} className="m-0 flex items-start gap-3 rounded-[22px] border-0 bg-card p-3 shadow-[var(--shadow)]">
              <div className="grow"><b className="block">{MEAL_LABEL[m]}</b>
                <span className="text-sm text-mut">{d.plan!.meals[m].length ? d.plan!.meals[m].join(', ') : 'Nothing planned'}</span></div>
              <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
                <input type="checkbox" className="h-6 w-6 accent-[#7C5CFF]" aria-label={`Ate ${MEAL_LABEL[m].toLowerCase()}`} checked={!!ticks[m]} disabled={stale} onChange={(e) => tick(m, e.target.checked)} />
              </label>
            </fieldset>
          ))}
        </>
      ) : (
        <Card><EmptyState title="No diet plan yet" body="Your trainer hasn’t sent one and you haven’t made your own. You can still log water below."
          action={<Link href="/m/diet/?view=own" className={buttonClass('primary')}>Build my own plan</Link>} /></Card>
      )}
      <Card>
        <SectionLabel>Water</SectionLabel>
        <div className="flex items-center gap-3">
          <Button variant="line" aria-label="Remove a glass" disabled={stale} onClick={() => glasses(water - 1)}>−</Button>
          <div className="grow text-center"><span data-testid="water" className="bc text-[40px]">{water}</span><div className="text-xs text-mut">glasses · aim for 8</div></div>
          <Button aria-label="Add a glass" disabled={stale} onClick={() => glasses(water + 1)}>+</Button>
        </div>
        {waterMsg && <p role="alert" className="m-0 mt-2 text-sm font-semibold text-red">{waterMsg}</p>}
      </Card>
      {queued && !err && <p role="status" className="m-0 text-sm font-semibold text-ora">Saved on this phone — it’s sent to the gym when you’re back online.</p>}
      {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
    </div>
  );
}

function OwnDiet({ own, onSaved }: { own: DietPlan | null; onSaved: () => void }) {
  const [meals, setMeals] = useState<Record<Meal, string[]>>(own?.meals ?? { breakfast: [], lunch: [], snack: [], dinner: [] });
  const [drafts, setDrafts] = useState<Partial<Record<Meal, string>>>({});
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (m: Meal, items: string[]) => { setMeals((x) => ({ ...x, [m]: items })); setDirty(true); };

  async function save() {
    setBusy(true);
    const r = await memberCall('save_own_diet', { p: { name: 'My diet', meals } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      return setErr(r.error === 'offline'
        ? 'You’re offline. Saving replaces your whole plan, so it isn’t queued — your changes stay on this screen. Tap Save diet when you’re back online.'
        : errorCopy(r.error));
    }
    setErr(null); setDirty(false);
    toast({ text: doneText('Diet saved.', 'Your trainer can see it, and Today uses it whenever they haven’t sent you a plan.') });
    onSaved();
  }

  return (
    <div className="space-y-3">
      <datalist id="foods">{FOODS.map((f) => <option key={f} value={f} />)}</datalist>
      {MEALS.map((m) => (
        <fieldset key={m} role="group" aria-label={MEAL_LABEL[m]} className="m-0 rounded-[22px] border-0 bg-card p-3 shadow-[var(--shadow)]">
          <b>{MEAL_LABEL[m]}</b>
          <ul className="m-0 mt-1 flex flex-wrap gap-2 p-0">
            {meals[m].map((f, i) => (
              <li key={`${f}-${i}`} className="flex list-none items-center gap-1 rounded-full bg-tile py-1 pl-3 pr-1 text-sm">
                {f}<button type="button" aria-label={`Remove ${f}`} onClick={() => set(m, meals[m].filter((_, j) => j !== i))} className="grid h-8 w-8 place-items-center text-mut">✕</button>
              </li>
            ))}
          </ul>
          <form className="mt-2 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const v = (drafts[m] ?? '').trim();
            if (!v) return;
            set(m, [...meals[m], v.slice(0, 60)]);
            setDrafts((x) => ({ ...x, [m]: '' }));
          }}>
            <input list="foods" aria-label={`Add food to ${MEAL_LABEL[m].toLowerCase()}`} value={drafts[m] ?? ''} placeholder="Add food"
              onChange={(e) => setDrafts((x) => ({ ...x, [m]: e.target.value }))} className="h-11 min-w-0 grow rounded-xl bg-tile px-3 text-sm" />
            <Button type="submit" variant="line">Add</Button>
          </form>
        </fieldset>
      ))}
      {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
      <Card className="flex items-center justify-between gap-2 text-sm shadow-none">
        <span className="text-mut">{dirty ? 'Unsaved changes' : 'Your trainer can see this.'}</span>
        <Button disabled={busy || !dirty} onClick={save}>Save diet</Button>
      </Card>
    </div>
  );
}
