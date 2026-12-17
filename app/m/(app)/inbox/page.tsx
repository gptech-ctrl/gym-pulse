'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { pendingWrites, sendOrQueue } from '@/components/member/outbox';
import { MemberHeader } from '@/components/member/MemberHeader';
import { Button, buttonClass } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { formatDay } from '@/lib/dates';

type Note = { id: string; category: string; title: string; body: string | null; link: string | null; created_at: string; read: boolean };
const FILTERS = [
  { value: 'all', label: 'All' }, { value: 'gym', label: 'Gym' }, { value: 'trainer', label: 'Trainer' },
  { value: 'offers', label: 'Offers' }, { value: 'fees', label: 'Fees' }, { value: 'events', label: 'Events' },
];

/**
 * Inbox with a category filter.
 * States built: loading (message-row skeleton), error (LoadError + retry), offline (last copy; opening and read marks
 * still work and sync later via the outbox), slow (Loaded), empty (all: choose what you're told about; filtered:
 * "Show all"), success (Mark all read toast with what's next), session expired (shell).
 * Can't happen here:
 * - No results from typing: the filter is a fixed set of chips, and an empty chip offers "Show all".
 * - Form validation: there is no form.
 * - Permission denied: a member's inbox holds only their own messages.
 */
export default function InboxPage() {
  const [cat, setCat] = useState('all');
  const q = useMemberRpc<Note[]>('member_inbox', cat === 'all' ? {} : { p_category: cat });
  const router = useRouter();
  const toast = useToast();
  const [readHere, setReadHere] = useState<Set<string> | 'all'>(() => new Set());
  const [err, setErr] = useState<string | null>(null);
  // Read marks still waiting on this phone (offline) count as read.
  const queued = pendingWrites().filter((w) => w.fn === 'mark_inbox_read');
  const isRead = (n: Note) => n.read || readHere === 'all' || readHere.has(n.id) || queued.some((w) => !w.args.p_id || w.args.p_id === n.id);
  const label = FILTERS.find((f) => f.value === cat)?.label ?? cat;

  async function open(n: Note) {
    if (!isRead(n)) {
      const r = await sendOrQueue(`inbox:${n.id}`, 'mark_inbox_read', { p_id: n.id });
      if (r.ok) setReadHere((x) => (x === 'all' ? x : new Set(x).add(n.id)));
    }
    if (n.link?.startsWith('/m/')) router.push(n.link);
    else q.reload();
  }
  async function markAll() {
    const r = await sendOrQueue('inbox:all', 'mark_inbox_read', {});
    if (!r.ok) { if (r.error !== 'signed_out') setErr(errorCopy(r.error)); return; }
    setErr(null);
    if (r.queued) setReadHere('all'); // online, the reload brings the real read state
    toast({ text: r.queued
      ? doneText('Marked read on this phone.', 'It syncs with the gym when you’re back online.')
      : doneText('All marked read.', 'New messages from your gym and trainer show here with a dot.') });
    if (!r.queued) q.reload();
  }

  return (
    <div className="space-y-3">
      <MemberHeader title="Inbox" back="/m/" />
      <ChipGroup ariaLabel="Show" value={cat} onChange={setCat} options={FILTERS} className="flex-nowrap overflow-x-auto pb-1" />
      <Loaded q={q} home="/m/" offlineNote="You can still open messages and mark them read — read marks sync when you're back online."
        skeleton={<><div className="flex justify-end"><Skeleton className="h-11 w-32 rounded-xl" /></div>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px] rounded-[22px]" />)}</>}
        empty={cat === 'all'
          ? { when: (l) => l.length === 0, title: 'Nothing here yet', body: 'Fee reminders, new plans from your trainer and gym news land here.',
            action: <Link href="/m/profile/" className={buttonClass('line')}>Choose what you’re told about</Link> }
          : { when: (l) => l.length === 0, title: `No ${label.toLowerCase()} messages`, body: `Nothing under ${label} yet — other messages are under All.`,
            action: <Button variant="line" onClick={() => setCat('all')}>Show all</Button> }}>{(list) => (
        <>
          <div className="flex justify-end">
            <Button variant="line" disabled={!list.some((n) => !isRead(n))} onClick={markAll}>Mark all read</Button>
          </div>
          {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{err}</p>}
          <ul aria-label="Notifications" className="m-0 list-none space-y-2 p-0">
            {list.map((n) => {
              const read = isRead(n);
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n)} className="flex w-full items-start gap-3 rounded-[22px] bg-card p-3 text-left shadow-[var(--shadow)]">
                    <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${read ? 'bg-transparent' : 'bg-vio'}`} />
                    <span className="grow">
                      <b className="block">{n.title}{!read && <span className="sr-only"> (unread)</span>}</b>
                      {n.body && <span className="block text-sm text-mut">{n.body}</span>}
                      <span className="block text-xs text-mut">{formatDay(new Date(n.created_at))}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}</Loaded>
    </div>
  );
}
