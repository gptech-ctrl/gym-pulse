'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { OUTBOX_EVENT, pendingWrites, sendOrQueue } from '@/components/member/outbox';
import { bigTitle } from '@/components/member/MemberHeader';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Line } from '@/components/ui/Charts';
import { Input } from '@/components/ui/Field';
import { Stat } from '@/components/ui/Stat';
import { Skeleton } from '@/components/ui/States';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';
import { monthGrid, monthName, shiftMonth } from '@/lib/member/progress';

type Day = { day: string; in: boolean; closed: boolean };
type Data = {
  today: string; month: string;
  weights: { day: string; kg: number }[]; waist: { day: string; cm: number }[];
  calendar: Day[]; visits_month: number; streak: number; best_month: { month: string; visits: number } | null;
};

/**
 * Progress: streak, visits calendar, weight and waist.
 * States built: loading (stat tiles, calendar and weight card skeleton), error (LoadError + retry, or Body & lifts),
 * offline (last copy; logging weight and waist is queued on this phone — one entry per day, so sending it later is
 * safe), slow (Loaded), empty (no weights yet → the form right there is the next step; month with no visits explains
 * itself in the calendar), validation (weight and waist messages under each field with the allowed range; typed
 * values kept; server codes mapped with fieldOf), success ("Saved" with what happens next), session expired (shell).
 * Can't happen here:
 * - Whole-page empty: the calendar and streak always show, even with no visits yet.
 * - No results: there's no search.
 * - Permission denied: a member only sees and logs their own progress.
 */
export default function ProgressPage() {
  const [month, setMonth] = useState<string | null>(null);
  const q = useMemberRpc<Data>('member_progress', month ? { p_month: month } : {});
  return (
    <div className="space-y-3">
      <h1 className={bigTitle}>Progress</h1>
      <Loaded q={q} home="/m/" offlineNote="Your calendar and weights below are from your last visit. You can still log today's weight — it's sent when you're back online."
        other={<Link href="/m/lifts/" className="text-sm font-bold">Open Body &amp; lifts</Link>}
        skeleton={<><div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-[22px]" />)}</div><Skeleton className="h-80 rounded-[22px]" /><Skeleton className="h-56 rounded-[22px]" /></>}>{(d) => <Body d={d} onMonth={setMonth} onSaved={q.reload} />}</Loaded>
    </div>
  );
}

function Body({ d, onMonth, onSaved }: { d: Data; onMonth: (m: string) => void; onSaved: () => void }) {
  const last = d.weights[d.weights.length - 1];
  const thisMonth = d.month === d.today.slice(0, 8) + '01';
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat gradient="peach" label="Streak" value={d.streak} sub="days" className="p-3" />
        <Stat gradient="violet" label="Visits" value={d.visits_month} sub={monthName(d.month).split(' ')[0]} className="p-3" />
        <Stat gradient="sky" label="Weight" value={last ? last.kg : '–'} sub="kg" className="p-3" />
      </div>
      <Card>
        <div className="flex items-center justify-between">
          <Button variant="line" aria-label="Previous month" onClick={() => onMonth(shiftMonth(d.month, -1))}>‹</Button>
          <b>{monthName(d.month)}</b>
          <Button variant="line" aria-label="Next month" disabled={thisMonth} onClick={() => onMonth(shiftMonth(d.month, 1))}>›</Button>
        </div>
        <Calendar d={d} />
        <div className="mt-2 text-xs text-mut">Lime: trained · peach: gym closed (closed days don&apos;t break your streak)</div>
        {d.best_month && <div className="mt-1 text-xs text-mut">Best month: {monthName(d.best_month.month)} · {d.best_month.visits} visits</div>}
      </Card>
      <WeightCard d={d} onSaved={onSaved} />
      <Link href="/m/lifts/" className="flex items-center gap-3 rounded-[22px] bg-card p-4 no-underline shadow-[var(--shadow)]">
        <span className="grow"><b>Body &amp; lifts</b><span className="block text-xs text-mut">Muscles trained, best lifts, records</span></span>›
      </Link>
    </>
  );
}

function Calendar({ d }: { d: Data }) {
  const weeks = monthGrid(d.calendar);
  return (
    <div role="grid" aria-label={`${monthName(d.month)} attendance`} className="mt-3 space-y-1">
      <div role="row" className="grid grid-cols-7 gap-1">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => <span key={i} role="columnheader" className="text-center text-xs font-bold text-mut">{l}</span>)}
      </div>
      {weeks.map((w, i) => (
        <div key={i} role="row" className="grid grid-cols-7 gap-1">
          {w.map((c, j) => {
            if (!c) return <span key={j} role="gridcell" />;
            const state = c.in ? 'in' : c.closed ? 'closed' : c.day > d.today ? 'future' : 'none';
            const n = Number(c.day.slice(8));
            const what = state === 'in' ? 'trained' : state === 'closed' ? 'gym closed' : state === 'future' ? 'coming up' : 'no visit';
            return (
              <span key={j} role="gridcell" data-state={state} aria-label={`${dayLabel(c.day)}: ${what}`}
                className={`grid h-8 place-items-center rounded-[10px] text-xs font-bold ${state === 'in' ? 'bg-[#C6F135] text-[#101114]' : state === 'closed' ? 'bg-orat text-ora' : 'bg-tile'} ${state === 'future' ? 'opacity-50' : ''} ${c.day === d.today ? 'outline outline-2 outline-vio' : ''}`}>
                {n}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function WeightCard({ d, onSaved }: { d: Data; onSaved: () => void }) {
  const [kg, setKg] = useState('');
  const [cm, setCm] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fe, setFe] = useState<{ kg?: string; cm?: string }>({});
  // A weight kept on this phone was sent: say so and reload so it shows in the list.
  useEffect(() => {
    const on = () => {
      if (pendingWrites().some((w) => w.fn === 'log_body')) return;
      setMsg((m) => (m?.ok && m.text.startsWith('Saved on this phone') ? { ok: true, text: 'Sent to the gym — it’s in the list below.' } : m));
      onSaved();
    };
    window.addEventListener(OUTBOX_EVENT, on);
    return () => window.removeEventListener(OUTBOX_EVENT, on);
  }, [onSaved]);
  const [busy, setBusy] = useState(false);
  const w = d.weights;
  const change = w.length > 1 ? w[w.length - 1]!.kg - w[0]!.kg : null;
  const waist = d.waist[d.waist.length - 1];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pw = kg.trim() ? Number(kg.replace(',', '.')) : null, pc = cm.trim() ? Number(cm.replace(',', '.')) : null;
    const bad = {
      kg: pw === null ? (pc === null ? 'Type today’s weight in kg (e.g. 62.5), or a waist size.' : undefined)
        : Number.isNaN(pw) || pw < 20 || pw > 300 ? 'That number looks wrong — weight is 20 to 300 kg. Check it and try again.' : undefined,
      cm: pc !== null && (Number.isNaN(pc) || pc < 30 || pc > 250) ? 'That number looks wrong — waist is 30 to 250 cm.' : undefined,
    };
    setFe(bad); setMsg(null);
    if (bad.kg || bad.cm) return;
    setBusy(true);
    const r = await sendOrQueue(`body:${d.today}`, 'log_body', { p_day: d.today, p_weight: pw, p_waist: pc });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (fieldOf(r.error) === 'value') return setFe(pw !== null ? { kg: errorCopy(r.error) } : { cm: errorCopy(r.error) });
      return setMsg({ ok: false, text: errorCopy(r.error) });
    }
    setMsg({ ok: true, text: r.queued
      ? 'Saved on this phone. It’s sent to the gym when you’re back online, then shows in the list below.'
      : 'Saved. It’s in the list below — log again next week to see your trend.' });
    setKg(''); setCm('');
    onSaved();
  }

  return (
    <Card>
      <div className="flex items-center justify-between">
        <b>Weight</b>
        {change !== null && <span className="text-xs font-bold text-mut">{change > 0 ? '+' : ''}{change.toFixed(1)} kg since {dayLabel(w[0]!.day)}</span>}
      </div>
      {w.length ? <Line label="Weight trend" points={w.map((x) => x.kg)} first={`${w[0]!.kg} kg`} last={`${w[w.length - 1]!.kg} kg`} /> : <p className="text-sm text-mut">Log your weight to see the trend.</p>}
      <ul aria-label="Recent weights" className="m-0 mt-2 list-none space-y-1 p-0 text-sm">
        {w.slice(-5).reverse().map((x) => <li key={x.day} className="flex justify-between"><span className="text-mut">{dayLabel(x.day)}</span><b>{x.kg} kg</b></li>)}
      </ul>
      {waist && <div className="mt-2 text-sm text-mut">Waist: <b className="text-ink">{waist.cm} cm</b> · {dayLabel(waist.day)}</div>}
      <SectionLabel className="mt-3">Log today</SectionLabel>
      <form onSubmit={save} noValidate className="space-y-2">
        <div className="flex items-start gap-2">
          <div className="grow"><Input label="Today's weight, kg" inputMode="decimal" value={kg} error={fe.kg} onChange={(e) => { setKg(e.target.value); setFe((x) => ({ ...x, kg: undefined })); }} /></div>
          <div className="w-28"><Input label="Waist, cm" inputMode="decimal" value={cm} error={fe.cm} onChange={(e) => { setCm(e.target.value); setFe((x) => ({ ...x, cm: undefined })); }} /></div>
        </div>
        <Button type="submit" block disabled={busy}>Log</Button>
      </form>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-sm font-semibold ${msg.ok ? 'text-grn' : 'text-red'}`}>{msg.text}</p>}
    </Card>
  );
}
