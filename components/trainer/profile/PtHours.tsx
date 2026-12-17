'use client';

import { useState } from 'react';
import { Loaded } from '@/components/portal/Page';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { trainerCall, useTrainerRpc } from '../data';

type Row = { branch_id: string; weekday: number; starts: string; ends: string; slot_minutes: number };
type Data = { rows: (Row & { id: string })[]; branches: { id: string; name: string }[] };

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const COPY: Record<string, string> = { bad_hours: 'Each row needs a start time before its end time.', unknown_branch: 'Pick one of your branches.' };

/** Profile → PT hours: the weekly times members can book (design §PT, trainer availability). */
export function PtHours() {
  const q = useTrainerRpc<Data>('my_trainer_hours');
  return (
    <Loaded q={q} skeleton={<Card className="space-y-3"><Skeleton className="h-3 w-24" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-20" /><Skeleton className="h-9 w-48" /></Card>}
      home="/t/" offlineNote="You can read your hours; saving changes needs a connection.">
      {(d) => <Editor key={JSON.stringify(d.rows)} d={d} reload={q.reload} />}
    </Loaded>
  );
}

function Editor({ d, reload }: { d: Data; reload: () => void }) {
  const toast = useToast();
  const [rows, setRowsRaw] = useState<Row[]>(d.rows.map(({ branch_id, weekday, starts, ends, slot_minutes }) => ({ branch_id, weekday, starts, ends, slot_minutes })));
  // `row`: the row the message belongs under (its To field); without it the message goes under the list.
  const [err, setErr] = useState<{ code: string; msg: string; row?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const setRows = (f: (r: Row[]) => Row[]) => { setErr(null); setRowsRaw(f); };
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const first = d.branches[0]?.id ?? '';
  // Not queued offline: members book against these hours, so they must reach the gym before anyone books.
  async function save() {
    const bad = rows.findIndex((r) => !r.starts || !r.ends || r.starts >= r.ends);
    if (bad >= 0) return setErr({ code: 'bad_hours', row: bad, msg: 'Set a start time before the end time.' });
    setBusy(true);
    const res = await trainerCall('set_trainer_hours', { p_rows: rows });
    setBusy(false);
    if (!res.ok) {
      if (res.error === 'signed_out') return;
      return setErr({ code: res.error, msg: res.error === 'offline' ? `${errorCopy('offline')} Hours aren't saved to send later, because members book against them. Your changes stay here.` : COPY[res.error] ?? errorCopy(res.error) });
    }
    toast({ text: doneText('PT hours saved.', 'Members can book free slots inside these hours from now.') });
    reload();
  }
  return (
    <Card>
      <section aria-label="PT hours" className="space-y-3">
        <SectionLabel>PT hours</SectionLabel>
        <p className="m-0 text-sm text-mut">Members book free slots inside these hours. Days off and approved leave are left out for you.</p>
        {rows.length === 0 && <p className="m-0 text-sm">No hours yet — members can only send you requests. Tap Add hours to open your first slot.</p>}
        <ul className="m-0 list-none space-y-3 p-0">
          {rows.map((r, i) => (
            <li key={i} className="grid grid-cols-2 items-end gap-2 rounded-2xl bg-fill p-3 sm:grid-cols-6">
              <Select label="Day" value={String(r.weekday)} onChange={(e) => set(i, { weekday: Number(e.target.value) })}
                options={DAYS.map((x, k) => ({ value: String(k), label: x }))} />
              {d.branches.length > 1
                ? <Select label="Branch" value={r.branch_id} onChange={(e) => set(i, { branch_id: e.target.value })} options={d.branches.map((b) => ({ value: b.id, label: b.name }))} />
                : <div className="text-sm text-mut sm:self-center">{d.branches[0]?.name}</div>}
              <Input label="From" type="time" value={r.starts} onChange={(e) => set(i, { starts: e.target.value })} />
              <Input label="To" type="time" value={r.ends} onChange={(e) => set(i, { ends: e.target.value })} error={err?.row === i ? err.msg : undefined} />
              <Select label="Slot" value={String(r.slot_minutes)} onChange={(e) => set(i, { slot_minutes: Number(e.target.value) })}
                options={[30, 45, 60].map((m) => ({ value: String(m), label: `${m} min` }))} />
              <Button size="sm" variant="ghost" aria-label={`Remove row ${i + 1}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>Remove</Button>
            </li>
          ))}
        </ul>
        {err && err.row === undefined && <ErrorState message={err.msg} onRetry={['offline', 'server', 'timeout'].includes(err.code) ? () => void save() : undefined} />}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="line" onClick={() => setRows((x) => [...x, { branch_id: x.at(-1)?.branch_id ?? first, weekday: 1, starts: '06:00', ends: '09:00', slot_minutes: 60 }])}>Add hours</Button>
          <Button size="sm" disabled={busy} onClick={() => void save()}>Save hours</Button>
        </div>
      </section>
    </Card>
  );
}
