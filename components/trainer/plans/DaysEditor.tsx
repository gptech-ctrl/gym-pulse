'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { suggestFixes } from '@/lib/states/search';
import { useTrainerRpc } from '../data';

export type Item = { exercise_id: string | null; name: string; sets: number; reps: string };
export type Day = { name: string; items: Item[] };
type Lib = { id: string; name: string; muscles: string[] }[];

export const toDays = (days: { name: string; items: Item[] }[] | undefined): Day[] =>
  (days ?? []).map((d) => ({ name: d.name, items: d.items.map((i) => ({ exercise_id: i.exercise_id, name: i.name, sets: i.sets, reps: i.reps })) }));

/** Server codes that belong to the days block, and where their message goes. */
export const DAYS_ERRORS: Record<string, 'days'> = { no_days: 'days', day_name: 'days', exercise_name: 'days' };

/**
 * Days → exercises (library search or typed), sets ±, reps. Controlled: the page saves the whole plan.
 * `error` is shown under the "New day" field (the days block's own field). A typed exercise that isn't in the
 * library is never a dead end: close library names are offered, or Add keeps it as the trainer's own exercise.
 */
export function DaysEditor({ days, onChange, error }: { days: Day[]; onChange: (d: Day[]) => void; error?: string }) {
  const lib = useTrainerRpc<Lib>('trainer_exercises', { p_q: '' });
  const [newDay, setNewDay] = useState('');
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const findLib = (name: string) => lib.data?.find((e) => e.name.toLowerCase() === name.trim().toLowerCase());
  const addItem = (di: number, name: string) => {
    if (!name.trim()) return;
    const e = findLib(name);
    onChange(days.map((d, i) => (i === di ? { ...d, items: [...d.items, { exercise_id: e?.id ?? null, name: e?.name ?? name.trim().slice(0, 80), sets: 3, reps: '10' }] } : d)));
    setDrafts((x) => ({ ...x, [di]: '' }));
  };
  const setItem = (di: number, ii: number, patch: Partial<Item>) =>
    onChange(days.map((d, i) => (i === di ? { ...d, items: d.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) } : d)));

  return (
    <div className="space-y-3">
      <datalist id="trainer-exlist">{lib.data?.map((e) => <option key={e.id} value={e.name}>{e.muscles.join(', ')}</option>)}</datalist>
      {days.map((d, di) => (
        <fieldset key={di} role="group" aria-label={`Day ${di + 1}: ${d.name}`} className="m-0 rounded-[22px] border-0 bg-card p-3 shadow-[var(--shadow)]">
          <div className="flex items-center gap-2">
            <b className="grow">Day {di + 1}: {d.name}</b>
            <Button variant="ghost" size="sm" aria-label={`Remove day ${d.name}`} onClick={() => onChange(days.filter((_, i) => i !== di))}>✕</Button>
          </div>
          {d.items.map((it, ii) => (
            <div key={ii} className="mt-2 flex items-center gap-2">
              <span className="min-w-0 grow truncate text-sm font-bold">{ii + 1}. {it.name}</span>
              <button type="button" aria-label={`${it.name}: fewer sets`} onClick={() => setItem(di, ii, { sets: Math.max(1, it.sets - 1) })} className="grid h-11 w-9 place-items-center rounded-lg bg-tile font-bold">−</button>
              <span className="w-12 text-center text-xs font-bold">{it.sets} sets</span>
              <button type="button" aria-label={`${it.name}: more sets`} onClick={() => setItem(di, ii, { sets: Math.min(20, it.sets + 1) })} className="grid h-11 w-9 place-items-center rounded-lg bg-tile font-bold">+</button>
              <input aria-label={`${it.name} reps`} value={it.reps} onChange={(e) => setItem(di, ii, { reps: e.target.value.slice(0, 12) })} className="h-11 w-14 rounded-lg bg-tile text-center text-xs font-bold" />
              <button type="button" aria-label={`Remove ${it.name}`} onClick={() => onChange(days.map((x, i) => (i === di ? { ...x, items: x.items.filter((_, j) => j !== ii) } : x)))}
                className="grid h-11 w-9 place-items-center text-mut">✕</button>
            </div>
          ))}
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); addItem(di, drafts[di] ?? ''); }}>
            <input list="trainer-exlist" aria-label={`Add exercise to ${d.name}`} placeholder="Search the library or type" value={drafts[di] ?? ''}
              onChange={(e) => setDrafts((x) => ({ ...x, [di]: e.target.value }))} className="h-11 min-w-0 grow rounded-xl bg-tile px-3 text-sm" />
            <Button type="submit" variant="line">Add</Button>
          </form>
          {(() => {
            const draft = (drafts[di] ?? '').trim();
            if (draft.length < 3 || !lib.data || findLib(draft) || lib.data.some((x) => x.name.toLowerCase().includes(draft.toLowerCase()))) return null;
            const words = suggestFixes(draft, lib.data.map((x) => x.name), 2);
            const close = lib.data.filter((x) => words.some((w) => x.name.toLowerCase().includes(w))).slice(0, 3);
            return (
              <div role="status" className="mt-1 text-xs text-mut">
                Not in the library.{' '}
                {close.length > 0 && <>Did you mean {close.map((x, i) => (
                  <span key={x.id}>{i > 0 && ', '}<button type="button" className="min-h-8 font-bold text-ink underline" onClick={() => addItem(di, x.name)}>{x.name}</button></span>
                ))}? </>}
                Or tap Add to use “{draft}” as your own exercise.
              </div>
            );
          })()}
        </fieldset>
      ))}
      <form className="flex items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (!newDay.trim()) return;
        onChange([...days, { name: newDay.trim().slice(0, 60), items: [] }]);
        setNewDay('');
      }}>
        <div className="grow"><Input label="New day" value={newDay} onChange={(e) => setNewDay(e.target.value)} placeholder="e.g. Legs & core" error={error} /></div>
        <Button type="submit">Add day</Button>
      </form>
    </div>
  );
}
