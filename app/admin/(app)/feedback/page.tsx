'use client';

import { useState } from 'react';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Select, Textarea } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, doneText } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { CardsSkeleton, portalActionError } from '@/components/portal/states';
import { timeAgo } from '@/lib/portal/labels';
import { branchArg } from '@/lib/portal/scope';

type Issue = { id: string; area: string; text: string; status: 'open' | 'assigned' | 'fixed'; created_at: string; fixed_at: string | null; assigned_to: string | null;
  assigned_name: string | null; branch: string | null; reporter: string };
type Rating = { id: string; stars: number; text: string | null; reply: string | null; created_at: string; member: string; no: string };
type Data = { issues: Issue[]; ratings: Rating[]; average: number | null; count: number; staff: { id: string; name: string; role: string }[] };

const AREA: Record<string, string> = { equipment: 'Equipment', cleanliness: 'Cleanliness', staff: 'Staff', other: 'Other' };
const STATUS_TONE = { open: 'orange', assigned: 'sky', fixed: 'green' } as const;

/**
 * Feedback & issues: reported problems (assign, mark fixed) and member ratings (reply).
 * States that can't happen here:
 * - No results: there is no search; the tabs and branch chips narrow it and each tab explains when it's empty.
 * - Offline queueing: assigning, fixing and replying notify people, so they aren't saved for later. A reply being
 *   typed stays in the box if sending fails.
 */
export default function FeedbackPage() {
  return <PageGate perm="members"><Feedback /></PageGate>;
}

function Feedback() {
  const { branch } = usePortal();
  const [tab, setTab] = useState<'issues' | 'ratings'>('issues');
  const q = usePortalRpc<Data>('portal_feedback', { p_branch: branchArg(branch) });
  const open = q.data?.issues.filter((i) => i.status !== 'fixed').length ?? 0;
  return (
    <>
      <PageHeader eyebrow="Members" title="Feedback & issues" />
      <BranchChips />
      <Segmented ariaLabel="Show" className="max-w-[360px]" value={tab} onChange={setTab}
        options={[{ value: 'issues', label: `Issues${open ? ` ${open}` : ''}` }, { value: 'ratings', label: 'Ratings' }]} />
      <Loaded q={q} skeleton={<CardsSkeleton cards={4} lines={2} />} home="/admin/"
        offlineNote="Issues and ratings are from that time. Assigning, fixing and replying need a connection.">{(d) => (tab === 'issues' ? <Issues d={d} reload={q.reload} /> : <Ratings d={d} reload={q.reload} />)}</Loaded>
    </>
  );
}

function Issues({ d, reload }: { d: Data; reload: () => void }) {
  const toast = useToast();
  const act = async (fn: 'assign_issue' | 'fix_issue', args: Record<string, unknown>, done: React.ReactNode) => {
    const r = await callRpc('admin', fn, args);
    if (!r.ok && r.error === 'signed_out') return;
    toast({ text: r.ok ? done : portalActionError(r.error, 'This change') });
    if (r.ok) reload();
  };
  if (!d.issues.length) return <Card><EmptyState title="No issues reported" body="When members or staff report a problem from their app — broken equipment, cleanliness — it shows here for you to assign and fix." /></Card>;
  return (
    <ul aria-label="Issues" className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
      {d.issues.map((i) => (
        <li key={i.id}>
          <Card className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <b>{i.text}</b>
              <Tag tone={STATUS_TONE[i.status]}>{i.status === 'assigned' ? `With ${i.assigned_name}` : i.status === 'fixed' ? 'Fixed' : 'Open'}</Tag>
            </div>
            <div className="text-xs text-mut">{AREA[i.area] ?? i.area} · {i.reporter} · {i.branch ?? 'All branches'} · {timeAgo(i.created_at)}</div>
            {i.status !== 'fixed' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-52">
                  <Select aria-label={`Assign "${i.text}"`} value={i.assigned_to ?? ''} onChange={(e) => e.target.value && act('assign_issue', { p_id: i.id, p_staff: e.target.value }, doneText(`Assigned to ${d.staff.find((s) => s.id === e.target.value)?.name}.`, 'They see it in the trainer app.'))}
                    options={[{ value: '', label: 'Assign to…' }, ...d.staff.map((s) => ({ value: s.id, label: `${s.name} · ${s.role}` }))]} />
                </div>
                <Button size="sm" variant="line" onClick={() => act('fix_issue', { p_id: i.id }, doneText('Marked fixed.', 'Whoever reported it is told in their app.'))}>Mark fixed</Button>
              </div>
            )}
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Ratings({ d, reload }: { d: Data; reload: () => void }) {
  return (
    <div className="space-y-3">
      <Card className="flex items-center gap-4">
        <div className="bc text-[48px] leading-none">{d.average ?? '—'}</div>
        <div><div aria-hidden className="text-lg text-ora">{'★'.repeat(Math.round(d.average ?? 0))}{'☆'.repeat(5 - Math.round(d.average ?? 0))}</div>
          <div className="text-sm text-mut">Average of {d.count} rating{d.count === 1 ? '' : 's'}</div></div>
      </Card>
      {d.ratings.length === 0 ? <Card><EmptyState title="No ratings yet" body="Members rate the gym from their app. Ratings and their comments show here, and you can reply to each one." /></Card> : (
        <ul aria-label="Ratings" className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
          {d.ratings.map((r) => <li key={r.id}><RatingCard r={r} reload={reload} /></li>)}
        </ul>
      )}
    </div>
  );
}

function RatingCard({ r, reload }: { r: Rating; reload: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const send = async () => {
    const res = await callRpc('admin', 'reply_rating', { p_id: r.id, p_text: text });
    if (!res.ok && res.error === 'signed_out') return;
    toast({ text: res.ok ? doneText('Reply sent.', `${r.member.split(' ')[0]} sees it in their app.`) : portalActionError(res.error, 'Your reply') });
    if (res.ok) { setOpen(false); reload(); }
  };
  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <b>{r.member} <span className="text-sm font-normal text-mut">· {r.no}</span></b>
        <span aria-label={`${r.stars} stars`} className="text-ora">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span>
      </div>
      {r.text && <p className="text-sm">{r.text}</p>}
      <div className="text-xs text-mut">{timeAgo(r.created_at)}</div>
      {r.reply ? (
        <div className="rounded-xl bg-fill p-2.5 text-sm"><SectionLabel>Your reply</SectionLabel>{r.reply}</div>
      ) : open ? (
        <div className="space-y-2">
          <Textarea label="Reply" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} />
          <div className="flex gap-2"><Button size="sm" disabled={text.trim().length < 2} onClick={send}>Send reply</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
        </div>
      ) : <Button size="sm" variant="line" onClick={() => setOpen(true)}>Reply</Button>}
    </Card>
  );
}
