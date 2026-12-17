'use client';

/**
 * Issues (housekeeping view): problems assigned to me first, then my branches'; mark fixed when done (flow 9).
 *
 * States that can't happen here:
 * - No results: no search on this page.
 * - Form validation: no form (reporting a new problem happens from Today / Checklist).
 * - Offline queueing: "Mark fixed" isn't queued — the desk and the reporter are told the moment it's marked, so a late
 *   send would tell them the wrong time. The toast says to mark it when back online.
 * Built: loading (card-shaped skeleton), slow, error, offline (list stays), empty (why + next step), action error,
 * success (what happens next), permission denied, session expired (shell).
 */
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Tag } from '@/components/ui/Tag';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { Loaded } from '@/components/portal/Page';
import { trainerCall, useTrainerRpc } from '@/components/trainer/data';
import { errorCopy } from '@/lib/data/copy';
import { timeAgo } from '@/lib/portal/labels';

type Issue = { id: string; area: string; text: string; status: string; created_at: string; branch: string | null; mine: boolean; reported_by: string };

const skeleton = (
  <div className="space-y-2">
    {Array.from({ length: 3 }, (_, i) => (
      <Card key={i} className="space-y-2">
        <div className="flex gap-2"><Skeleton className="h-5 w-24 rounded-full" /><Skeleton className="h-3 w-28" /></div>
        <Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-32" /><Skeleton className="h-9 w-28" />
      </Card>
    ))}
  </div>
);

export default function Page() {
  const q = useTrainerRpc<Issue[]>('staff_issues');
  const toast = useToast();
  const fix = async (i: Issue) => {
    const r = await trainerCall('staff_fix_issue', { p_id: i.id });
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      toast({
        text: r.error === 'offline' ? `${errorCopy('offline')} "Mark fixed" isn't saved to send later, because the desk is told the moment it's marked.` : errorCopy(r.error),
        action: ['offline', 'server', 'timeout'].includes(r.error) ? { label: 'Try again', onClick: () => void fix(i) } : undefined,
      }, 6000);
      if (r.error === 'already_fixed') q.reload();
      return;
    }
    toast({ text: doneText('Marked fixed.', 'The desk is told and it leaves your list.') });
    q.reload();
  };
  return (
    <div className="space-y-4">
      <h1 className="bc text-[40px] leading-none uppercase">Issues</h1>
      <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="You can read the issues; marking one fixed needs a connection.">{(list) => list.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing broken right now"
            body="Problems reported by members and staff at your branches show up here."
            action={<Link href="/t/" className={buttonClass('line', 'sm')}>Back to today</Link>}
          />
        </Card>
      ) : (
        <ul aria-label="Issues" className="space-y-2">
          {list.map((i) => (
            <li key={i.id}>
              <Card className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Tag tone={i.mine ? 'violet' : 'grey'}>{i.mine ? 'Assigned to me' : i.area}</Tag>
                  <span className="grow text-xs text-mut">{i.branch ?? ''} · {timeAgo(i.created_at)}</span>
                </div>
                <div className="font-bold">{i.text}</div>
                <div className="text-xs text-mut">Reported by {i.reported_by}</div>
                {i.mine && <Button size="sm" onClick={() => fix(i)} aria-label={`Mark fixed: ${i.text}`}>Mark fixed</Button>}
              </Card>
            </li>
          ))}
        </ul>
      )}</Loaded>
    </div>
  );
}
