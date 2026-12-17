'use client';

import { useState } from 'react';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { useGymId, usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { EmptyState, doneText } from '@/components/ui/States';
import { SwitchRow } from '@/components/ui/Switch';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { CardsSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { uploadFile, useFileUrl } from '@/lib/data/files';
import { dayLabel } from '@/lib/dates';
import { formatINR, parseRupees } from '@/lib/money';
import { branchArg } from '@/lib/portal/scope';

type Reg = { id: string; member: string; no: string; category: string | null; paid: boolean; approved: boolean };
type Ev = { id: string; name: string; kind: string | null; starts_on: string; ends_on: string | null; fee_paise: number; categories: string[]; description: string | null;
  cover_path: string | null; published: boolean; branch_id: string | null; branch: string | null; registrations: Reg[] };

const KINDS = ['Strength competition', 'Challenge', 'Workshop', 'Run', 'Social', 'Other'];

/**
 * Events: cards with registrations; create and edit in a dialog.
 * States that can't happen here:
 * - No results: there is no search; the branch chips narrow the list and an empty branch shows the empty state.
 * - Offline queueing: publishing and approving reach members, so they aren't saved for later.
 */
export default function EventsPage() {
  return <PageGate perm="events"><Events /></PageGate>;
}

function Events() {
  const { branch } = usePortal();
  const toast = useToast();
  const q = usePortalRpc<{ events: Ev[] }>('portal_events', { p_branch: branchArg(branch) });
  const [editing, setEditing] = useState<Ev | 'new' | null>(null);
  return (
    <>
      <PageHeader eyebrow="Members" title="Events" actions={<Button size="sm" onClick={() => setEditing('new')}>New event</Button>} />
      <BranchChips />
      <Loaded q={q} skeleton={<CardsSkeleton cards={2} lines={5} />} home="/admin/"
        offlineNote="Events and registrations are from that time. Publishing, approving and marking paid need a connection.">{(d) => d.events.length === 0 ? (
        <Card><EmptyState title="No events yet" body="Create a challenge, competition or workshop. Once you publish it, members see it in their app and can apply."
          action={<Button size="sm" onClick={() => setEditing('new')}>Create an event</Button>} /></Card>
      ) : (
        <ul aria-label="Events" className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
          {d.events.map((e) => <li key={e.id}><EventCard e={e} onEdit={() => setEditing(e)} reload={q.reload} /></li>)}
        </ul>
      )}</Loaded>
      {editing && <EventForm ev={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(published) => { setEditing(null); toast({ text: published ? doneText('Event saved.', 'Members see it in their app and can apply.') : doneText('Saved as a draft.', 'Members can’t see it until you tap Publish.') }); q.reload(); }} />}
    </>
  );
}

function EventCard({ e, onEdit, reload }: { e: Ev; onEdit: () => void; reload: () => void }) {
  const toast = useToast();
  const cover = useFileUrl('admin', 'branding', e.cover_path);
  const setReg = async (r: Reg, patch: { p_paid?: boolean; p_approved?: boolean }) => {
    const res = await callRpc('admin', 'set_registration', { p_reg: r.id, p_paid: patch.p_paid ?? null, p_approved: patch.p_approved ?? null });
    if (res.ok) { toast({ text: doneText(patch.p_paid ? `${r.member} marked paid.` : `${r.member} approved.`, patch.p_approved ? 'They see it in their app.' : 'The fee shows as received.') }); reload(); }
    else if (res.error !== 'signed_out') toast({ text: portalActionError(res.error, 'This change') });
  };
  const publish = async () => {
    const res = await callRpc('admin', 'upsert_event', { p: { ...e, published: true } });
    if (!res.ok && res.error === 'signed_out') return;
    toast({ text: res.ok ? doneText('Published.', 'Members see it in their app and can apply; registrations show on this card.') : portalActionError(res.error, 'Publishing') });
    if (res.ok) reload();
  };
  return (
    <Card pad={false} className="overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- stored image of any size */}
      {cover && <img src={cover} alt="" loading="lazy" decoding="async" className="h-36 w-full object-cover" />}
      <div className="space-y-2 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 grow">
            <div className="font-bold">{e.name}</div>
            <div className="text-sm text-mut">
              {dayLabel(e.starts_on, { weekday: true })}{e.ends_on ? ` – ${dayLabel(e.ends_on)}` : ''} · {e.fee_paise ? formatINR(e.fee_paise) : 'Free'}
              {e.kind ? ` · ${e.kind}` : ''} · {e.branch ?? 'All branches'}
            </div>
          </div>
          {e.published ? <Tag tone="green">Published</Tag> : <Tag>Draft</Tag>}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="line" aria-label={`Edit ${e.name}`} onClick={onEdit}>Edit</Button>
          {!e.published && <Button size="sm" aria-label={`Publish ${e.name}`} onClick={publish}>Publish</Button>}
        </div>
        <SectionLabel>Registrations · {e.registrations.length}</SectionLabel>
        {e.registrations.length === 0 ? <p className="text-sm text-mut">{e.published ? 'Nobody has applied yet. Share it in an announcement to get the word out.' : 'Publish it so members can apply.'}</p> : (
          <ul aria-label={`Registrations for ${e.name}`} className="m-0 list-none divide-y divide-sep p-0">
            {e.registrations.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 grow"><b>{r.member}</b> · {r.no}{r.category ? ` · ${r.category}` : ''}</span>
                {e.fee_paise > 0 && (r.paid ? <Tag tone="green">Paid ✓</Tag> : <Button size="sm" variant="line" aria-label={`${r.member} paid`} onClick={() => setReg(r, { p_paid: true })}>Mark paid</Button>)}
                {r.approved ? <Tag tone="green">Approved ✓</Tag> : <Button size="sm" aria-label={`Approve ${r.member}`} onClick={() => setReg(r, { p_approved: true })}>Approve</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function EventForm({ ev, onClose, onSaved }: { ev: Ev | null; onClose: () => void; onSaved: (published: boolean) => void }) {
  const { session } = usePortal();
  const gym = useGymId();
  const branches = session.branches ?? [];
  const [f, setF] = useState({
    name: ev?.name ?? '', kind: ev?.kind ?? '', starts_on: ev?.starts_on ?? '', ends_on: ev?.ends_on ?? '', fee: ev?.fee_paise ? String(ev.fee_paise / 100) : '',
    categories: (ev?.categories ?? []).join(', '), description: ev?.description ?? '', branch_id: ev?.branch_id ?? '', published: ev?.published ?? false,
    cover_path: ev?.cover_path ?? null as string | null,
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'date' | 'ends' | 'fee' | 'cover'>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const cover = useFileUrl('admin', 'branding', f.cover_path);

  const pickCover = async (file: File | undefined) => {
    if (!file || !gym) return;
    setBusy(true); fe.set('cover', undefined);
    const r = await uploadFile('admin', 'branding', `${gym}/events`, file);
    setBusy(false);
    if (!r.ok) return fe.set('cover', r.error === 'offline' ? portalActionError('offline', 'The photo') : `${errorCopy(r.error)} You can save the event without a photo.`);
    set('cover_path', r.path);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    fe.clear(); setErr(null);
    let bad = false;
    if (f.name.trim().length < 3) { fe.set('name', 'Give the event a name of at least 3 letters, like “Deadlift day”.'); bad = true; }
    if (!f.starts_on) { fe.set('date', 'Pick the day the event happens.'); bad = true; }
    if (f.ends_on && f.starts_on && f.ends_on < f.starts_on) { fe.set('ends', 'The end date is before the start. Pick the same day or later, or leave it empty.'); bad = true; }
    if (f.fee && !(parseRupees(f.fee) >= 0)) { fe.set('fee', 'Enter the fee in rupees, like 300, or 0 for free.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const r = await callRpc('admin', 'upsert_event', { p: {
      id: ev?.id ?? null, name: f.name, kind: f.kind, starts_on: f.starts_on, ends_on: f.ends_on || null, fee_paise: f.fee ? parseRupees(f.fee) : 0,
      categories: f.categories.split(',').map((c) => c.trim()).filter(Boolean), description: f.description, branch_id: f.branch_id || null,
      published: f.published, cover_path: f.cover_path,
    } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error, { bad_date: 'date', bad_fee: 'fee', event_name: 'name' })) setErr(portalActionError(r.error, 'This event'));
      return;
    }
    onSaved(f.published);
  }

  return (
    <Modal open onClose={onClose} title={ev ? 'Edit event' : 'New event'} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Input label="Event name" name="name" value={f.name} maxLength={80} error={fe.errors.name} onChange={(e) => { set('name', e.target.value); fe.set('name', undefined); }} /></div>
        <DateInput label="Date" name="starts_on" value={f.starts_on} error={fe.errors.date} onChange={(e) => { set('starts_on', e.target.value); fe.set('date', undefined); }} />
        <DateInput label="Ends (optional)" name="ends_on" value={f.ends_on} error={fe.errors.ends} onChange={(e) => { set('ends_on', e.target.value); fe.set('ends', undefined); }} />
        <Select label="Type" value={f.kind} onChange={(e) => set('kind', e.target.value)} options={[{ value: '', label: '—' }, ...KINDS.map((k) => ({ value: k, label: k }))]} />
        <Input label="Fee in ₹ (0 for free)" name="fee" inputMode="decimal" value={f.fee} error={fe.errors.fee} onChange={(e) => { set('fee', e.target.value); fe.set('fee', undefined); }} />
        <Input label="Categories" hint="Comma separated, e.g. Men, Women, Under 18" value={f.categories} onChange={(e) => set('categories', e.target.value)} />
        {branches.length > 1 && <Select label="Branch" value={f.branch_id} onChange={(e) => set('branch_id', e.target.value)} options={[{ value: '', label: 'All branches' }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />}
        <div className="sm:col-span-2"><Textarea label="Description" value={f.description} maxLength={1000} rows={3} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="space-y-2 sm:col-span-2">
          <label className="text-[13px] font-semibold text-mut" htmlFor="event-cover">Cover photo</label>
          {/* eslint-disable-next-line @next/next/no-img-element -- stored image of any size */}
          {cover && <img src={cover} alt="Cover" decoding="async" className="h-32 w-full rounded-2xl object-cover" />}
          <input id="event-cover" type="file" accept="image/*" onChange={(e) => pickCover(e.target.files?.[0])} className="block text-sm" />
          {fe.errors.cover && <p role="alert" className="text-xs font-semibold text-red">{fe.errors.cover}</p>}
        </div>
        <div className="sm:col-span-2"><SwitchRow label="Published" note="Members see it and can apply" checked={f.published} onChange={(v) => set('published', v)} /></div>
        {err && <p role="alert" className="text-sm font-semibold text-red sm:col-span-2">{err}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save event'}</Button>
        </div>
      </form>
    </Modal>
  );
}
