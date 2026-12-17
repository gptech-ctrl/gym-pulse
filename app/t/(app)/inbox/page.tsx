'use client';

/**
 * Trainer inbox: notifications for this person in the trainer app.
 *
 * States that can't happen here:
 * - No results: the inbox has no search.
 * - Form validation: no form.
 * - Offline queueing: "mark read" isn't queued — it only changes the unread dot, so offline it simply waits until the
 *   next tap online (the toast says so); nothing is lost.
 * Built: loading (list-shaped skeleton), slow, error, offline (list stays), empty (why + one next step), action
 * error (errorCopy toast with Try again), success (toast), permission denied, session expired (shell).
 */
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { errorCopy } from '@/lib/data/copy';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { timeAgo } from '@/lib/portal/labels';
import { cn } from '@/lib/cn';

type Note = { id: string; category: string; title: string; body: string | null; link: string | null; created_at: string; read: boolean };

const skeleton = (
  <div className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
    {Array.from({ length: 5 }, (_, i) => (
      <div key={i} className="space-y-1.5 px-4 py-3">
        <div className="flex gap-2"><Skeleton className="h-4 grow" /><Skeleton className="h-3 w-10" /></div>
        <Skeleton className="h-3 w-3/4" />
      </div>
    ))}
  </div>
);

export default function Page() {
  const q = useTrainerRpc<Note[]>('staff_inbox', { p_category: null });
  const toast = useToast();
  const read = async (id: string | null) => {
    const r = await trainerCall('mark_staff_inbox_read', { p_id: id });
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      toast({
        text: r.error === 'offline' ? `${errorCopy('offline')} Read marks aren't saved to send later; the dots stay until you're online.` : errorCopy(r.error),
        action: { label: 'Try again', onClick: () => void read(id) },
      }, 6000);
      return;
    }
    if (id === null) toast({ text: doneText('All marked read.', 'New notifications will show here with a red dot.') });
    q.reload();
  };
  return (
    <>
      <TrainerHeader title="Inbox" right={q.data?.some((n) => !n.read) ? <Button size="sm" variant="ghost" onClick={() => read(null)}>Mark all read</Button> : undefined} />
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="You can read your notifications; marking them read needs a connection.">{(list) => list.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing here yet"
            body="You'll get a notification here when a member asks for you, a request is decided or a task needs doing."
            action={<Link href="/t/" className={buttonClass('line', 'sm')}>Back to today</Link>}
          />
        </Card>
      ) : (
        <ul aria-label="Notifications" className="divide-y divide-sep overflow-hidden rounded-[20px] bg-card shadow-[var(--shadow)]">
          {list.map((n) => {
            const body = (
              <>
                <div className="flex items-center gap-2">
                  {!n.read && <span aria-label="Unread" className="size-2 flex-none rounded-full bg-red" />}
                  <b className="min-w-0 grow truncate">{n.title}</b>
                  <span className="text-xs text-mut">{timeAgo(n.created_at)}</span>
                </div>
                {n.body && <div className="mt-0.5 text-sm text-mut">{n.body}</div>}
              </>
            );
            const cls = cn('block px-4 py-3 no-underline', n.read && 'opacity-75');
            return (
              <li key={n.id}>
                {n.link?.startsWith('/t/')
                  ? <Link href={n.link} className={cls} onClick={() => { if (!n.read) void trainerCall('mark_staff_inbox_read', { p_id: n.id }); }}>{body}</Link>
                  : <button type="button" className={cn(cls, 'w-full text-left')} onClick={() => !n.read && read(n.id)}>{body}</button>}
              </li>
            );
          })}
        </ul>
      )}</Loaded>
    </>
  );
}
