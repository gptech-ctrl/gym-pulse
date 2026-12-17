'use client';

import { useState } from 'react';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { chipClass } from '@/components/ui/ChipGroup';
import { Input, Select, Textarea } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { ListSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { branchArg } from '@/lib/portal/scope';

type Row = { id: string; title: string; body: string; audience: string; branch: string | null; also_whatsapp: boolean; send_at: string; sent_at: string | null; reach: number | null };

const AUDIENCE: Record<string, string> = {
  all_members: 'All members', active: 'Active members', expiring: 'Expiring soon', fee_due: 'Fee due', pt: 'PT clients', women: 'Women', staff: 'Staff',
};
const TEMPLATES: { label: string; title: string; body: string }[] = [
  { label: 'Holiday', title: 'Gym closed on [day]', body: 'The gym will be closed on [day] for [reason]. We open again on [day] at the usual time.' },
  { label: 'Offer', title: 'Special offer this month', body: 'Renew or join this month and get [offer]. Ask at the desk.' },
  { label: 'Event', title: 'Join our [event]', body: '[Event] on [date]. Register in the app under Events.' },
  { label: 'Timing change', title: 'New gym timings', body: 'From [date], the gym opens at [time] and closes at [time].' },
];
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** Tomorrow 07:00 in the browser's time, as a datetime-local value. */
function tomorrowSeven(): string {
  const d = new Date(); d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T07:00`;
}

/**
 * Announcements: compose on the left, sent and scheduled on the right.
 * States that can't happen here:
 * - No results: there is no search or filter on this page; the branch chips only narrow the list, and an empty
 *   branch shows the empty state.
 * - Offline queueing: sending is never saved for later (it reaches real people); offline says so instead.
 */
export default function AnnouncementsPage() {
  return <PageGate perm="announce"><Announcements /></PageGate>;
}

function Announcements() {
  const { branch } = usePortal();
  const q = usePortalRpc<{ rows: Row[] }>('portal_announcements', { p_branch: branchArg(branch) });
  return (
    <>
      <PageHeader eyebrow="Members" title="Announcements" />
      <BranchChips />
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Compose onSent={q.reload} />
        <Loaded q={q} skeleton={<ListSkeleton rows={5} />} home="/admin/"
          offlineNote="This list is from that time. You can still write a message, but sending needs a connection.">
          {(d) => <Sent rows={d.rows} onChanged={q.reload} />}
        </Loaded>
      </div>
    </>
  );
}

function Compose({ onSent }: { onSent: () => void }) {
  const { session, branch, gymName } = usePortal();
  const toast = useToast();
  const branches = session.branches ?? [];
  const owner = session.role === 'owner';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('all_members');
  const [branchId, setBranchId] = useState(branch !== 'all' ? branch : owner ? '' : branches[0]?.id ?? '');
  const [wa, setWa] = useState(false);
  const [mode, setMode] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState(tomorrowSeven);
  const [err, setErr] = useState<string | null>(null);
  const fe = useFieldErrors<'title' | 'body' | 'at'>();
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    fe.clear(); setErr(null);
    let bad = false;
    if (title.trim().length < 3) { fe.set('title', 'Give it a title of at least 3 letters, like “Gym closed on Monday”.'); bad = true; }
    if (body.trim().length < 3) { fe.set('body', 'Write the message members will read. Tap a template above to start from one.'); bad = true; }
    const sendAt = mode === 'later' ? new Date(at) : null;
    if (sendAt && (Number.isNaN(sendAt.getTime()) || sendAt.getTime() < Date.now())) { fe.set('at', 'Pick a time later than now, or switch to “Send now”.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const r = await callRpc<{ sent: boolean; reach: number | null }>('admin', 'save_announcement', {
      p: { title, body, audience, branch_id: branchId || null, also_whatsapp: wa, send_at: sendAt?.toISOString() ?? null },
    });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error)) setErr(portalActionError(r.error, 'An announcement'));
      return;
    }
    toast({ text: r.data.sent
      ? doneText(`Sent to ${r.data.reach} ${r.data.reach === 1 ? 'person' : 'people'}.`, 'They see it in the app now; it’s listed on the right.')
      : doneText(`Scheduled for ${when(sendAt!.toISOString())}.`, 'It goes out by itself. Cancel it from the list on the right before then.') });
    setShare(wa ? `*${title.trim()}*\n${body.trim()}\n— ${gymName}` : null);
    setTitle(''); setBody('');
    onSent();
  }

  return (
    <Card className="h-fit space-y-3">
      <SectionLabel>New announcement</SectionLabel>
      <div role="group" aria-label="Templates" className="flex flex-wrap gap-2">
        {TEMPLATES.map((t) => <button key={t.label} type="button" className={chipClass(false)} onClick={() => { setTitle(t.title); setBody(t.body); }}>{t.label}</button>)}
      </div>
      <form onSubmit={send} className="space-y-3">
        <Input label="Title" name="title" value={title} error={fe.errors.title} onChange={(e) => { setTitle(e.target.value); fe.set('title', undefined); }} maxLength={80} />
        <Textarea label="Message" name="body" value={body} error={fe.errors.body} onChange={(e) => { setBody(e.target.value); fe.set('body', undefined); }} rows={4} maxLength={1000} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Send to" value={audience} onChange={(e) => setAudience(e.target.value)} options={Object.entries(AUDIENCE).map(([value, label]) => ({ value, label }))} />
          {branches.length > 1 && (
            <Select label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}
              options={[...(owner ? [{ value: '', label: 'All branches' }] : []), ...branches.map((b) => ({ value: b.id, label: b.name }))]} />
          )}
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-5" checked={wa} onChange={(e) => setWa(e.target.checked)} /> Also share on WhatsApp
        </label>
        <Segmented ariaLabel="When" value={mode} onChange={setMode} options={[{ value: 'now', label: 'Send now' }, { value: 'later', label: 'Schedule' }]} />
        {mode === 'later' && <Input label="Send at" name="send_at" type="datetime-local" value={at} error={fe.errors.at} onChange={(e) => { setAt(e.target.value); fe.set('at', undefined); }} />}
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>{busy ? 'Saving…' : mode === 'now' ? 'Send now' : 'Schedule'}</Button>
      </form>
      {share && (
        <a className={buttonClass('whatsapp', undefined, true)} href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer" onClick={() => setShare(null)}>
          Share on WhatsApp
        </a>
      )}
    </Card>
  );
}

function Sent({ rows, onChanged }: { rows: Row[]; onChanged: () => void }) {
  const toast = useToast();
  const cancel = async (r: Row) => {
    if (!confirm(`Cancel "${r.title}"?`)) return;
    const res = await callRpc('admin', 'cancel_announcement', { p_id: r.id });
    if (!res.ok && res.error === 'signed_out') return;
    toast({ text: res.ok ? doneText('Cancelled.', 'Nobody will get it. Write a new one any time.') : portalActionError(res.error, 'Cancelling') });
    if (res.ok) onChanged();
  };
  if (!rows.length) return <Card><EmptyState title="Nothing sent yet" body="Announcements you send or schedule show up here, with how many people they reached. Write your first one on the left — the templates are a quick start." /></Card>;
  return (
    <Card pad={false} className="h-fit">
      <div className="px-3.5 pt-3.5"><SectionLabel>Sent and scheduled</SectionLabel></div>
      <ul aria-label="Announcements" className="m-0 list-none divide-y divide-sep p-0">
        {rows.map((r) => (
          <li key={r.id} className="space-y-1 px-3.5 py-3">
            <div className="flex items-start justify-between gap-2">
              <b>{r.title}</b>
              {r.sent_at ? <Tag tone="green">Reached {r.reach ?? 0}</Tag> : <Tag tone="violet">Scheduled</Tag>}
            </div>
            <p className="line-clamp-2 text-sm">{r.body}</p>
            <div className="flex items-center justify-between gap-2 text-xs text-mut">
              <span>{AUDIENCE[r.audience] ?? r.audience} · {r.branch ?? 'All branches'} · {r.sent_at ? `sent ${when(r.sent_at)}` : `sends ${when(r.send_at)}`}</span>
              {!r.sent_at && <Button size="sm" variant="ghost" onClick={() => cancel(r)}>Cancel</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
