'use client';

import { useState } from 'react';
import { memberCall, useMemberRpc } from '@/components/member/data';
import type { WorkoutPlan } from './types';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { doneText } from '@/components/ui/States';
import { errorCopy } from '@/lib/data/copy';

type Item = { exercise_id: string | null; name: string; sets: number; reps: string };
type Day = { name: string; items: Item[] };
type Lib = { id: string; name: string; muscles: string[] }[];

const QUICK = ['Back squat', 'Leg press', 'Romanian deadlift', 'Bench press', 'Lat pulldown', 'Seated cable row', 'Plank'];

/**
 * "My own plan": days → exercises (library datalist or typed), sets ±, reps; saved as a whole with save_own_workout.
 * States: empty (no days yet → the "New day" field is the next step), validation (day name under its field), offline
 * save explained (it replaces the whole plan, so it isn't queued; edits stay on screen), success toast with what's
 * next. No results can't happen: any exercise you type can be added; when suggestions fail to load it says so.
 */
export function OwnPlan({ own, onSaved }: { own: WorkoutPlan | null; onSaved: () => void }) {
  const lib = useMemberRpc<Lib>('exercise_library', { p_q: '' });
  const [days, setDays] = useState<Day[]>(() => (own?.days ?? []).map((d) => ({ name: d.name, items: d.items.map((i) => ({ exercise_id: i.exercise_id, name: i.name, sets: i.sets, reps: i.reps })) })));
  const [newDay, setNewDay] = useState('');
  const [dayErr, setDayErr] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const change = (next: Day[]) => { setDays(next); setDirty(true); };
  const findLib = (name: string) => lib.data?.find((e) => e.name.toLowerCase() === name.trim().toLowerCase());
  const addItem = (di: number, name: string) => {
    if (!name.trim()) return;
    const e = findLib(name);
    change(days.map((d, i) => (i === di ? { ...d, items: [...d.items, { exercise_id: e?.id ?? null, name: e?.name ?? name.trim(), sets: 3, reps: '10' }] } : d)));
    setDrafts((x) => ({ ...x, [di]: '' }));
  };
  const setItem = (di: number, ii: number, patch: Partial<Item>) =>
    change(days.map((d, i) => (i === di ? { ...d, items: d.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) } : d)));

  async function save() {
    setBusy(true);
    const r = await memberCall('save_own_workout', { p: { name: 'My plan', days } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      return setErr(r.error === 'offline'
        ? 'You’re offline. Saving replaces your whole plan, so it isn’t queued — your changes stay on this screen. Tap Save plan when you’re back online.'
        : errorCopy(r.error));
    }
    setErr(null); setDirty(false);
    toast({ text: doneText('Plan saved.', 'Today’s workout uses it whenever your trainer hasn’t sent you one.') });
    onSaved();
  }

  return (
    <div className="space-y-3">
      <p className="m-0 text-sm text-mut">Build your own plan. Today&apos;s workout uses it when your trainer hasn&apos;t sent you one. Type an exercise or pick from the list.</p>
      {lib.error && lib.error !== 'signed_out' && !lib.data && <p role="status" className="m-0 text-sm font-semibold text-ora">Exercise suggestions couldn&apos;t load{lib.error === 'offline' ? ' offline' : ''} — you can still type any exercise.</p>}
      {days.length === 0 && <p className="m-0 rounded-2xl bg-tile p-3 text-sm"><b>No days yet.</b> Start by naming your first day below, e.g. “Legs” or “Push day”.</p>}
      <datalist id="exlist">{lib.data?.map((e) => <option key={e.id} value={e.name}>{e.muscles.join(', ')}</option>)}</datalist>
      {days.map((d, di) => (
        <fieldset key={di} role="group" aria-label={`Day ${di + 1}: ${d.name}`} className="m-0 rounded-[22px] border-0 bg-card p-3 shadow-[var(--shadow)]">
          <div className="flex items-center gap-2">
            <b className="grow">Day {di + 1}: {d.name}</b>
            <Button variant="ghost" size="sm" aria-label={`Remove day ${d.name}`} onClick={() => change(days.filter((_, i) => i !== di))}>✕</Button>
          </div>
          {d.items.map((it, ii) => (
            <div key={ii} className="mt-2 flex items-center gap-2">
              <span className="grow text-sm font-bold">{ii + 1}. {it.name}</span>
              <button type="button" aria-label={`${it.name}: fewer sets`} onClick={() => setItem(di, ii, { sets: Math.max(1, it.sets - 1) })} className="grid h-11 w-9 place-items-center rounded-lg bg-tile font-bold">−</button>
              <span className="w-12 text-center text-xs font-bold">{it.sets} sets</span>
              <button type="button" aria-label={`${it.name}: more sets`} onClick={() => setItem(di, ii, { sets: Math.min(20, it.sets + 1) })} className="grid h-11 w-9 place-items-center rounded-lg bg-tile font-bold">+</button>
              <input aria-label={`${it.name} reps`} value={it.reps} onChange={(e) => setItem(di, ii, { reps: e.target.value.slice(0, 12) })} className="h-11 w-14 rounded-lg bg-tile text-center text-xs font-bold" />
              <button type="button" aria-label={`Remove ${it.name}`} onClick={() => change(days.map((x, i) => (i === di ? { ...x, items: x.items.filter((_, j) => j !== ii) } : x)))}
                className="grid h-11 w-9 place-items-center text-mut">✕</button>
            </div>
          ))}
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); addItem(di, drafts[di] ?? ''); }}>
            <input list="exlist" aria-label={`Add exercise to ${d.name}`} placeholder="Add exercise · type or pick" value={drafts[di] ?? ''}
              onChange={(e) => setDrafts((x) => ({ ...x, [di]: e.target.value }))} className="h-11 min-w-0 grow rounded-xl bg-tile px-3 text-sm" />
            <Button type="submit" variant="line">Add</Button>
          </form>
        </fieldset>
      ))}
      <form className="flex items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (!newDay.trim()) return setDayErr('Type a name for the day first, e.g. Chest & triceps.');
        setDayErr(null);
        change([...days, { name: newDay.trim().slice(0, 60), items: [] }]);
        setNewDay('');
      }}>
        <div className="grow"><Input label="New day" value={newDay} error={dayErr ?? undefined} onChange={(e) => { setNewDay(e.target.value); setDayErr(null); }} placeholder="e.g. Chest & triceps" /></div>
        <Button type="submit">Add day</Button>
      </form>
      {days.length > 0 && (
        <div>
          <SectionLabel>Quick add to the last day</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {QUICK.map((n) => <Button key={n} size="sm" variant="line" onClick={() => addItem(days.length - 1, n)}>+ {n}</Button>)}
          </div>
        </div>
      )}
      {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
      <Card className="flex items-center justify-between gap-2 text-sm shadow-none">
        <span className="text-mut">{dirty ? 'Unsaved changes' : 'Your trainer can see this plan.'}</span>
        <Button disabled={busy || !dirty} onClick={save}>Save plan</Button>
      </Card>
    </div>
  );
}
