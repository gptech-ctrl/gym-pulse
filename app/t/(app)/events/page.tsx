'use client';

/**
 * Events (§12, flow 8): create/publish when allowed, see registrations, mark paid, approve ("You're in").
 *
 * States that can't happen here:
 * - No results: there is no search on this page.
 * - Offline queueing: events, "Mark paid" and "Approve" are deliberately NOT queued — paid is money and approval
 *   tells the member "You're in", so both must reach the gym when tapped. The form keeps what was typed offline.
 * Built: loading (card-shaped skeleton), slow, error, offline (list stays), empty (why + New event when allowed),
 * per-field form errors (name / dates / fee), action errors, success toasts with what happens next, permission
 * denied, session expired (shell keeps the form draft).
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Select, Textarea } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Overlay';
import { SwitchRow } from '@/components/ui/Switch';
import { Tag } from '@/components/ui/Tag';
import { EmptyState, ErrorState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { NotQueued } from '@/components/trainer/NotQueued';
import { dayLabel } from '@/lib/dates';
import { formatINR, parseRupees } from '@/lib/money';

type Reg = { id: string; member: string; no: string; category: string | null; paid: boolean; approved: boolean };
type Ev = { id: string; name: string; kind: string | null; starts_on: string; ends_on: string | null; fee_paise: number; categories: string[]; description: string | null;
  published: boolean; branch_id: string | null; registrations: Reg[] | null; count: number };
type Data = { can_manage: boolean; branches: { id: string; name: string }[]; events: Ev[] };

const COPY: Record<string, string> = {
  event_name: 'Give the event a name.',
  bad_date: 'Pick a start date from today on, and an end date after the start.',
  bad_fee: 'Enter the fee in rupees, like 500 or 499.50. Use 0 for a free event.',
};
type Err = { field?: string; msg: string; code: string };

const skeleton = (
  <div className="space-y-4">
    {Array.from({ length: 3 }, (_, i) => (
      <Card key={i} className="space-y-2">
        <Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-64" />
        <div className="space-y-2 pt-1"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
      </Card>
    ))}
  </div>
);

function EventForm({ d, ev, onClose, onSaved }: { d: Data; ev: Ev | null; onClose: () => void; onSaved: (published: boolean) => void }) {
  const [name, setName] = useState(ev?.name ?? '');
  const [starts, setStarts] = useState(ev?.starts_on ?? '');
  const [ends, setEnds] = useState(ev?.ends_on ?? '');
  const [fee, setFee] = useState(ev?.fee_paise ? String(ev.fee_paise / 100) : '');
  const [cats, setCats] = useState((ev?.categories ?? []).join(', '));
  const [branch, setBranch] = useState(ev?.branch_id ?? '');
  const [desc, setDesc] = useState(ev?.description ?? '');
  const [publish, setPublish] = useState(ev?.published ?? true);
  const [err, setErr] = useState<Err | null>(null);
  const [busy, setBusy] = useState(false);
  const fail = (code: string) => setErr({ code, field: fieldOf(code), msg: COPY[code] ?? (code === 'offline' ? `${errorCopy('offline')} Events aren't saved to send later; what you typed stays here.` : errorCopy(code)) });
  async function save() {
    setErr(null);
    // Checked here first so the message sits under the field straight away; the server checks again.
    if (!name.trim()) return fail('event_name');
    if (!starts || (ends && ends < starts)) return fail('bad_date');
    if (fee.trim() && !/^\d+(\.\d{1,2})?$/.test(fee.trim())) return fail('bad_fee');
    setBusy(true);
    const r = await trainerCall('upsert_event', { p: {
      id: ev?.id ?? null, name, starts_on: starts, ends_on: ends || null, fee_paise: fee ? parseRupees(fee) : 0, branch_id: branch || null,
      categories: cats.split(',').map((c) => c.trim()).filter(Boolean), description: desc, published: publish,
    } });
    setBusy(false);
    if (!r.ok) { if (r.error !== 'signed_out') fail(r.error); return; }
    onSaved(publish);
  }
  return (
    <Sheet open onClose={onClose} title={ev ? 'Edit event' : 'New event'}>
      <div className="space-y-3">
        <NotQueued why="Events aren't saved to send later." instead="Keep this open and save when you're back online — what you typed stays." />
        <Input label="Event name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={err?.field === 'name' ? err.msg : undefined} />
        <div className="grid grid-cols-2 gap-2">
          <DateInput label="Starts" value={starts} onChange={(e) => setStarts(e.target.value)} error={err?.field === 'date' && (!starts || !ends || ends >= starts) ? err.msg : undefined} />
          <DateInput label="Ends (optional)" value={ends} onChange={(e) => setEnds(e.target.value)} error={err?.field === 'date' && !!starts && !!ends && ends < starts ? err.msg : undefined} />
        </div>
        <Input label="Fee in ₹ (0 for free)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} error={err?.field === 'fee' ? err.msg : undefined} />
        <Input label="Categories" hint="Comma separated, e.g. Men, Women, Under 18" value={cats} onChange={(e) => setCats(e.target.value)} />
        <Select label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} options={[{ value: '', label: 'All branches' }, ...d.branches.map((b) => ({ value: b.id, label: b.name }))]} />
        <Textarea label="About the event" value={desc} maxLength={1000} onChange={(e) => setDesc(e.target.value)} />
        <SwitchRow label="Published" note="Members see it and can apply" checked={publish} onChange={setPublish} />
        {err && !err.field && <ErrorState message={err.msg} onRetry={['offline', 'server', 'timeout'].includes(err.code) ? () => void save() : undefined} />}
        {err?.field && <p role="alert" className="text-sm font-semibold text-red">Fix the field marked in red above, then save again.</p>}
        <Button block disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save event'}</Button>
      </div>
    </Sheet>
  );
}

export default function Page() {
  const q = useTrainerRpc<Data>('trainer_events');
  const toast = useToast();
  const [editing, setEditing] = useState<Ev | 'new' | null>(null);
  const setReg = async (r: Reg, patch: { p_paid?: boolean; p_approved?: boolean }) => {
    const res = await trainerCall('set_registration', { p_reg: r.id, p_paid: patch.p_paid ?? null, p_approved: patch.p_approved ?? null });
    if (!res.ok) {
      if (res.error === 'signed_out') return;
      toast({
        text: res.error === 'offline' ? `${errorCopy('offline')} This isn't saved to send later, because it records money or tells the member they're in.` : errorCopy(res.error),
        action: ['offline', 'server', 'timeout'].includes(res.error) ? { label: 'Try again', onClick: () => void setReg(r, patch) } : undefined,
      }, 6000);
      return;
    }
    toast({ text: patch.p_paid ? doneText(`${r.member} marked paid.`, 'Approve them when you are ready.') : doneText(`${r.member} approved.`, 'They see “You’re in” in the app.') });
    q.reload();
  };
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <h1 className="bc text-[40px] leading-none uppercase">Events</h1>
        {q.data?.can_manage && <Button size="sm" onClick={() => setEditing('new')}>+ New event</Button>}
      </div>
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="You can read events and registrations; saving, marking paid and approving need a connection.">{(d) => (
        <>
          {d.events.length === 0 && (
            <Card>
              <EmptyState
                title="No upcoming events"
                body={d.can_manage ? 'Nothing is planned yet. Events you publish show up in the member app for them to apply.' : 'Nothing is planned yet. The gym admin or an events manager adds events.'}
                action={d.can_manage ? <Button size="sm" onClick={() => setEditing('new')}>+ New event</Button> : undefined}
              />
            </Card>
          )}
          {d.events.map((e) => (
            <Card key={e.id} className="space-y-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 grow">
                  <div className="font-bold">{e.name}</div>
                  <div className="text-sm text-mut">{dayLabel(e.starts_on, { weekday: true })}{e.ends_on ? ` – ${dayLabel(e.ends_on)}` : ''} · {e.fee_paise ? formatINR(e.fee_paise) : 'Free'} · {e.count} registered</div>
                </div>
                {!e.published && <Tag>Draft</Tag>}
                {d.can_manage && <Button size="sm" variant="ghost" aria-label={`Edit ${e.name}`} onClick={() => setEditing(e)}>Edit</Button>}
              </div>
              {e.registrations && e.registrations.length > 0 && (
                <>
                  <SectionLabel>Registrations</SectionLabel>
                  <ul aria-label={`Registrations for ${e.name}`} className="m-0 list-none divide-y divide-sep p-0">
                    {e.registrations.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                        <span className="min-w-0 grow"><b>{r.member}</b> · {r.no}{r.category ? ` · ${r.category}` : ''}</span>
                        {e.fee_paise > 0 && (r.paid ? <Tag tone="green">Paid</Tag> : <Button size="sm" variant="line" aria-label={`${r.member} paid`} onClick={() => setReg(r, { p_paid: true })}>Mark paid</Button>)}
                        {r.approved ? <Tag tone="green">Approved</Tag> : <Button size="sm" aria-label={`Approve ${r.member}`} onClick={() => setReg(r, { p_approved: true })}>Approve</Button>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          ))}
          {editing && <EventForm d={d} ev={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(published) => { setEditing(null); toast({ text: doneText('Event saved.', published ? 'Members can see it and apply in the app.' : 'It stays a draft until you publish it.') }); q.reload(); }} />}
        </>
      )}</Loaded>
    </div>
  );
}
