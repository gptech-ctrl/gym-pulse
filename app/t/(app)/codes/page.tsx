'use client';

/**
 * Codes (§12, flow 1): requests (verify by call → Generate → Share on WhatsApp / Mark sent) and give/reset a member's
 * code. MemberCodes and NewCode are portal components (portal-owned); the request list is this page's own.
 *
 * States that can't happen here:
 * - Form validation: no typed form on this page (MemberCodes has its own search; it is portal-owned).
 * - Offline queueing: codes are deliberately NOT queued — a code is a sign-in secret made by the gym's server, and a
 *   request must be checked by a call first. The offline note says what to do instead.
 * Built: loading (list-shaped skeleton), slow, load error, offline (list stays, note), empty requests (why + next
 * step), action errors (errorCopy toasts), success (what was done + what happens next), permission denied.
 */
import { useState } from 'react';
import Link from 'next/link';
import { Loaded, NoAccess } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { MemberCodes } from '@/components/portal/codes/MemberCodes';
import { NewCode } from '@/components/portal/codes/NewCode';
import type { CodesData } from '@/components/portal/codes/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Tag } from '@/components/ui/Tag';
import { Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { NotQueued } from '@/components/trainer/NotQueued';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { trainerCall } from '@/components/trainer/data';
import { errorCopy } from '@/lib/data/copy';
import { timeAgo } from '@/lib/portal/labels';

const skeleton = (
  <div className="space-y-4">
    <Card className="space-y-3">
      <Skeleton className="h-4 w-24" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="space-y-2 py-2"><Skeleton className="h-4 w-56" /><div className="flex gap-2"><Skeleton className="h-9 w-16" /><Skeleton className="h-9 w-32" /></div></div>
      ))}
    </Card>
    <Skeleton className="h-32" />
  </div>
);

const NOT_QUEUED = "Codes aren't saved to send later: a code is a sign-in secret only the gym's server can make.";

function Codes() {
  const q = usePortalRpc<CodesData>('portal_codes', { p_branch: null });
  const toast = useToast();
  const [shown, setShown] = useState<Record<string, string>>({});
  const run = async (fn: string, args: Record<string, unknown>, done?: [string, string]) => {
    const r = await trainerCall<string>(fn, args);
    if (!r.ok) {
      if (r.error === 'signed_out') return null;
      toast({ text: r.error === 'offline' ? `${errorCopy('offline')} ${NOT_QUEUED}` : errorCopy(r.error), action: r.error === 'offline' || r.error === 'timeout' || r.error === 'server' ? { label: 'Try again', onClick: () => void run(fn, args, done) } : undefined }, 6000);
      return null;
    }
    if (done) toast({ text: doneText(done[0], done[1]) });
    q.reload();
    return r.data;
  };
  return (
    <Loaded q={q} skeleton={skeleton} home="/t/" offlineNote="You can read requests and call members; making or sending codes needs a connection.">{(d) => (
      <div className="space-y-4">
        <NotQueued why={NOT_QUEUED} instead="Call the member back when you're online, or ask the desk to give the code." />
        <Card className="space-y-3">
          <SectionLabel>Requests</SectionLabel>
          {d.requests.length === 0 && (
            <p className="text-sm text-mut">No code requests right now. Members ask for one from the app&apos;s sign-in page; to give a code yourself, find the member below.</p>
          )}
          <ul aria-label="Code requests" className="m-0 list-none divide-y divide-sep p-0">
            {d.requests.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><b>{r.name ?? r.phone}</b> <span className="text-sm text-mut">· {r.no ?? 'not a member yet'} · {timeAgo(r.created_at)}</span></span>
                  <Tag tone={r.status === 'open' ? 'orange' : r.status === 'verified' ? 'sky' : 'green'}>{r.status === 'open' ? 'New' : r.status === 'verified' ? 'Verified' : 'Code given'}</Tag>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.status === 'open' && <>
                    <a className={buttonClass('line', 'sm')} href={`tel:${r.phone}`}>Call</a>
                    <Button size="sm" variant="line" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'verified' }, ['Verified.', r.member_id ? 'Next: tap Generate code.' : 'Next: add them as a member, then generate the code.'])}>Verified by call</Button>
                    <Button size="sm" variant="ghost" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'rejected' }, ['Request turned down.', 'It is off your list now.'])}>Reject</Button>
                  </>}
                  {r.status === 'verified' && (r.member_id
                    ? <Button size="sm" onClick={async () => { const c = await run('issue_member_code', { p_member: r.member_id }); if (c) setShown((s) => ({ ...s, [r.id]: c })); }}>Generate code</Button>
                    : <Link className={buttonClass('primary', 'sm')} href="/t/members/new/">Add as member</Link>)}
                  {r.status === 'issued' && !shown[r.id] && <Button size="sm" variant="line" onClick={() => run('code_request_handle', { p_request: r.id, p_action: 'sent' }, ['Marked as sent.', 'The member can now sign in with the code.'])}>Mark sent</Button>}
                </div>
                {shown[r.id] && (
                  <NewCode code={shown[r.id]!} name={r.name ?? 'Member'} phone={r.phone}>
                    <Button size="sm" variant="line" onClick={async () => { await run('code_request_handle', { p_request: r.id, p_action: 'sent' }, ['Marked as sent.', 'The member can now sign in with the code.']); setShown(({ [r.id]: _, ...s }) => s); }}>Mark sent</Button>
                  </NewCode>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <MemberCodes />
      </div>
    )}</Loaded>
  );
}

export default function Page() {
  const { session } = usePortal();
  return (
    <>
      <TrainerHeader title="App codes" />
      {session.perms?.includes('codes') || session.role === 'owner' ? <Codes /> : (
        <>
          <NoAccess />
          <div className="mt-3 text-center"><Link href="/t/" className={buttonClass('line', 'sm')}>Back to today</Link></div>
        </>
      )}
    </>
  );
}
