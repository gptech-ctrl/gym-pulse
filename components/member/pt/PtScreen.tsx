'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Overlay';
import { EmptyState, NoResults, Skeleton, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { errorCopy } from '@/lib/data/copy';
import { dayLabel, dayOf, gymInstant, timeLabel, whenLabel } from '@/lib/dates';
import { PT_ERROR_COPY, sessionsLeft, type MemberPt, type Slot } from './types';

const copy = (e: string) => PT_ERROR_COPY[e] ?? errorCopy(e);
/** Bookings can't wait on the phone: the trainer's free times must be checked live. */
const OFFLINE_PT = 'You’re offline. Booking, cancelling and requests change the trainer’s diary, so they can’t be saved for later. Try again when you’re online, or call the gym.';
type Run = (fn: string, args: Record<string, unknown>, done: React.ReactNode, onError?: (code: string) => boolean) => Promise<boolean>;
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Member PT (design §PT): balance, book a free slot, ask for another time, upcoming, requests, past.
 * States: slot skeleton while free times load; slot load error with Try again + request another time; no free times →
 * other days / other trainer / request another time; offline → why booking can't be queued; request form errors under
 * Date and Time; success toasts say what happens next. Empty: no trainer taking PT, or no sessions left (each with one
 * next step). Upcoming/requests/past lists simply say "Nothing booked" — the booking form above is the next step.
 */
export function PtScreen({ d, offline, reload }: { d: MemberPt; offline: boolean; reload: () => void }) {
  const toast = useToast();
  const [trainerId, setTrainerId] = useState(d.trainers[0]?.id ?? '');
  const trainer = d.trainers.find((t) => t.id === trainerId) ?? d.trainers[0];
  const slotsQ = useMemberRpc<Slot[]>(trainer && d.balance > 0 ? 'pt_free_slots' : null,
    { p_trainer: trainer?.id, p_branch: d.branch_id, p_from: d.today, p_days: 14 });
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(d.today, i)), [d.today]);
  const byDay = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slotsQ.data ?? []) m.set(dayOf(s.starts_at, d.tz), [...(m.get(dayOf(s.starts_at, d.tz)) ?? []), s]);
    return m;
  }, [slotsQ.data, d.tz]);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = pickedDay ?? days.find((x) => byDay.has(x)) ?? d.today;
  const [confirm, setConfirm] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);

  const run: Run = async (fn, args, done, onError) => {
    setBusy(true);
    const r = await memberCall(fn, args);
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return false; // the shell takes over
      if (!onError?.(r.error)) toast({ text: r.error === 'offline' ? OFFLINE_PT : copy(r.error) });
      if (r.error !== 'offline') { reload(); slotsQ.reload(); }
      return false;
    }
    toast({ text: done });
    reload();
    slotsQ.reload();
    return true;
  };
  const otherTrainer = d.trainers.find((t) => t.id !== trainer?.id);
  const nextOpen = days.find((x) => x > day && byDay.has(x)) ?? days.find((x) => byDay.has(x) && x !== day);
  const toRequest = () => document.getElementById('pt-request')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  return (
    <div className="space-y-4">
      <Card className="flex items-center justify-between gap-3">
        <div>
          <div className="bc text-[30px] leading-none">{sessionsLeft(d.balance)}</div>
          <div className="mt-1 text-xs text-mut">{d.used} used of {d.total}{d.upcoming.length ? ` · ${d.upcoming.length} booked` : ''}</div>
        </div>
      </Card>

      {offline && <p role="status" className="m-0 rounded-xl bg-tint p-3 text-sm font-semibold">Booking needs a connection — the trainer&apos;s free times are checked live. Your sessions below are from your last visit.</p>}

      {d.trainers.length === 0 ? (
        <Card><EmptyState title="No trainer is taking PT bookings here yet" body="Ask at the desk about personal training — once a trainer opens their diary, free times show here."
          action={<Link href="/m/" className={buttonClass('line')}>Back to Home</Link>} /></Card>
      ) : d.balance <= 0 ? (
        <Card><EmptyState title="All your PT sessions are used" body={PT_ERROR_COPY.no_sessions_left!}
          action={<Link href="/m/membership/" className={buttonClass('line')}>See my membership</Link>} /></Card>
      ) : (
        <section aria-label="Book a slot" className="space-y-2">
          <SectionLabel>Book a slot</SectionLabel>
          {d.trainers.length > 1 && (
            <Select label="Trainer" value={trainer?.id} onChange={(e) => { setTrainerId(e.target.value); setPickedDay(null); }}
              options={d.trainers.map((t) => ({ value: t.id, label: t.name }))} />
          )}
          {d.trainers.length === 1 && <p className="m-0 text-sm text-mut">With {trainer?.name}</p>}
          <div role="group" aria-label="Days" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {days.map((x) => (
              <button key={x} type="button" aria-pressed={x === day} disabled={!byDay.has(x)} onClick={() => setPickedDay(x)}
                className={cn('min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold disabled:opacity-40', x === day ? 'bg-pri text-onpri' : 'bg-fill')}>
                {dayLabel(x)}
              </button>
            ))}
          </div>
          {slotsQ.error && !slotsQ.data && slotsQ.error !== 'signed_out' ? (
            <div role="alert" className="text-sm"><p className="m-0 font-semibold text-red">{slotsQ.error === 'offline' ? 'Free times need a connection.' : copy(slotsQ.error)}</p>
              <div className="mt-1 flex gap-2"><Button size="sm" variant="line" onClick={slotsQ.reload}>Try again</Button><Button size="sm" variant="ghost" onClick={toRequest}>Request another time</Button></div></div>
          ) : !slotsQ.data ? (
            <div aria-busy="true" aria-label="Loading free times" className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9 w-20 rounded-xl" />)}</div>
          ) : !byDay.has(day) ? (
            <NoResults query={`free times on ${dayLabel(day)}${trainer ? ` with ${trainer.name}` : ''}`}
              others={[
                ...(nextOpen ? [{ label: `Try ${dayLabel(nextOpen)}`, onClick: () => setPickedDay(nextOpen) }] : []),
                ...(otherTrainer ? [{ label: `Try ${otherTrainer.name}`, onClick: () => { setTrainerId(otherTrainer.id); setPickedDay(null); } }] : []),
                { label: 'Request another time', onClick: toRequest },
              ]}
              tip={nextOpen ? undefined : 'No free times in the next 2 weeks. Ask for a time that suits you and the trainer replies here.'} />
          ) : (
              <div role="group" aria-label="Free slots" className="flex flex-wrap gap-2">
                {byDay.get(day)!.map((s) => (
                  <Button key={s.starts_at} variant="line" size="sm" disabled={offline || busy} onClick={() => setConfirm(s)}>{timeLabel(s.starts_at, d.tz)}</Button>
                ))}
              </div>
            )}
        </section>
      )}

      {d.trainers.length > 0 && d.balance > 0 && trainer && <RequestForm d={d} trainerId={trainer.id} disabled={offline || busy} run={run} />}

      <section className="space-y-2">
        <SectionLabel>Upcoming</SectionLabel>
        {d.upcoming.length === 0 ? <p className="m-0 text-sm text-mut">Nothing booked. Pick a free time above to book your next session.</p> : (
          <ul aria-label="Upcoming" className="m-0 list-none divide-y divide-sep overflow-hidden rounded-[20px] bg-card p-0 shadow-[var(--shadow)]">
            {d.upcoming.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="grow"><b>{whenLabel(u.starts_at, d.tz)}</b><span className="block text-xs text-mut">{u.trainer}</span></span>
                {u.flagged_leave && <Tag tone="orange">Trainer on leave</Tag>}
                {u.can_cancel
                  ? <Button size="sm" variant="ghost" disabled={offline || busy} onClick={() => run('pt_cancel', { p_session: u.id, p_reason: null }, doneText('Session cancelled.', 'It’s back in your balance — book another time above.'))}>Cancel</Button>
                  : <span className="text-xs text-mut">{PT_ERROR_COPY.too_late}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {d.requests.length > 0 && (
        <section className="space-y-2">
          <SectionLabel>Requests</SectionLabel>
          <ul aria-label="Requests" className="m-0 list-none divide-y divide-sep overflow-hidden rounded-[20px] bg-card p-0 shadow-[var(--shadow)]">
            {d.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="grow"><b>{whenLabel(r.starts_at, d.tz)}</b><span className="block text-xs text-mut">{r.trainer}{r.note ? ` · ${r.note}` : ''}</span>
                  {r.decision_note && <span className="block text-xs">{r.decision_note}</span>}</span>
                {r.status === 'requested' ? <Tag tone="sky">Waiting</Tag> : r.status === 'declined' ? <Tag tone="red">Declined</Tag> : <Tag tone="grey">No answer</Tag>}
                {r.status === 'requested' && <Button size="sm" variant="ghost" disabled={offline || busy} onClick={() => run('pt_cancel', { p_session: r.id, p_reason: null }, doneText('Request withdrawn.', 'Nothing was taken from your balance.'))}>Withdraw</Button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.past.length > 0 && (
        <section className="space-y-2">
          <SectionLabel>Past</SectionLabel>
          <ul aria-label="Past" className="m-0 list-none divide-y divide-sep overflow-hidden rounded-[20px] bg-card p-0 shadow-[var(--shadow)]">
            {d.past.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-4 py-3 text-sm">
                <span className="grow">{whenLabel(p.starts_at, d.tz)}<span className="block text-xs text-mut">{p.trainer}</span></span>
                <Tag tone={p.status === 'done' ? 'green' : p.status === 'missed' ? 'red' : 'grey'}>{p.status === 'scheduled' ? 'Not marked' : p.status}</Tag>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={!!confirm} onClose={() => setConfirm(null)} title="Book this session?">
        {confirm && trainer && (
          <div className="space-y-3">
            <p className="m-0">Book {whenLabel(confirm.starts_at, d.tz)} with {trainer.name}?</p>
            <p className="m-0 text-xs text-mut">You can cancel up to {d.cancel_hours} hours before.</p>
            <Button block disabled={busy} onClick={async () => {
              const ok = await run('pt_book', { p_trainer: trainer.id, p_starts_at: confirm.starts_at },
                doneText('Booked.', `It’s under Upcoming. You can cancel up to ${d.cancel_hours} hours before.`));
              if (ok) setConfirm(null);
            }}>Book</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function RequestForm({ d, trainerId, disabled, run }: { d: MemberPt; trainerId: string; disabled: boolean; run: Run }) {
  const [day, setDay] = useState(addDays(d.today, 1));
  const [time, setTime] = useState('18:00');
  const [note, setNote] = useState('');
  const [fe, setFe] = useState<{ day?: string; time?: string }>({});
  const trainerName = d.trainers.find((t) => t.id === trainerId)?.name ?? 'Your trainer';
  return (
    <form id="pt-request" aria-label="Request another time" className="space-y-2" noValidate onSubmit={async (e) => {
      e.preventDefault();
      const bad = {
        day: !day ? 'Pick a date.' : day < d.today ? 'Pick today or a later date.' : undefined,
        time: !time ? 'Pick a time, e.g. 6:00 pm.' : undefined,
      };
      setFe(bad);
      if (bad.day || bad.time) return;
      const ok = await run('pt_request', { p_trainer: trainerId, p_starts_at: gymInstant(day, time, d.tz), p_note: note.trim() || null },
        doneText('Request sent.', `${trainerName} replies under Requests; if they accept, it moves to Upcoming.`),
        (code) => {
          if (code === 'in_past') { setFe({ time: 'That time has passed. Pick a later time or another day.' }); return true; }
          if (code === 'no_membership_for_date' || code === 'membership_not_active' || code === 'bad_date') { setFe({ day: copy(code) }); return true; }
          return false;
        });
      if (ok) setNote('');
    }}>
      <SectionLabel>Request another time</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <DateInput label="Date" value={day} min={d.today} error={fe.day} onChange={(e) => { setDay(e.target.value); setFe((x) => ({ ...x, day: undefined })); }} required />
        <Input label="Time" type="time" value={time} error={fe.time} onChange={(e) => { setTime(e.target.value); setFe((x) => ({ ...x, time: undefined })); }} required />
      </div>
      <Input label="Note for the trainer" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" variant="line" disabled={disabled}>Send request</Button>
    </form>
  );
}
