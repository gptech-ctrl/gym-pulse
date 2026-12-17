'use client';

import { useDebounced } from '@/lib/states/debounce';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import type { MemberList } from '@/components/portal/members/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars } from '@/components/ui/Charts';
import { Input } from '@/components/ui/Field';
import { Stat } from '@/components/ui/Stat';
import { StatusTag, Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { NoResults, Skeleton, doneText } from '@/components/ui/States';
import { ListSkeleton, portalActionError } from '@/components/portal/states';
import { suggestFixes } from '@/lib/states/search';
import { branchArg } from '@/lib/portal/scope';

type Attendance = {
  day: string; today: string; total: number; on_floor: number | null; closed: boolean;
  live: { id: string; member_id: string; name: string; no: string; at: string; method: 'qr' | 'desk'; by: string | null; branch: string }[];
  days14: { d: string; n: number }[];
};
const CHECKIN_COPY: Record<string, string> = {
  inactive: 'Their plan has ended. Renew it before checking in.',
  frozen: 'Their membership is frozen right now.',
  gym_closed: 'The gym is closed today.',
};
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayShort = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Attendance: desk check-in search, today's numbers, the live list and the last 14 days.
 * States that can't happen here:
 * - Empty (whole page): the numbers and the 14-day chart always render; an empty day says "No one yet today"
 *   with what to do.
 * - Validation: the only input is the search box; nothing is typed into a form.
 * - Offline queueing: desk check-ins aren't saved for later here (the member's plan is checked at the moment
 *   of entry). The trainer app's scanner has its own offline handling.
 */
export default function AttendancePage() {
  return <PageGate perm="checkin"><Attendance /></PageGate>;
}

function Attendance() {
  const { session, branch } = usePortal();
  const q = usePortalRpc<Attendance>('portal_attendance', { p_branch: branchArg(branch), p_day: null });
  const qrBranch = branch !== 'all' ? branch : session.branches?.length === 1 ? session.branches[0]!.id : null;
  return (
    <>
      <PageHeader eyebrow="Daily" title="Attendance"
        actions={qrBranch && <Link className={buttonClass('line', 'sm')} href={`/admin/attendance/qr/?branch=${qrBranch}`}>Print check-in QR</Link>} />
      <BranchChips />
      <DeskCheckIn onDone={q.reload} />
      <Loaded q={q} home="/admin/" offlineNote="These numbers are from that time. Desk check-in needs a connection — members can still scan the QR on their phones once they're online."
        skeleton={<><div className="grid grid-cols-2 gap-3"><Skeleton className="h-[92px] rounded-2xl" /><Skeleton className="h-[92px] rounded-2xl" /></div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"><ListSkeleton rows={5} /><Skeleton className="h-56 rounded-2xl" /></div></>}>{(d) => (
        <>
          {d.closed && <div role="status" className="rounded-2xl bg-orat px-4 py-3 font-bold text-ora">The gym is closed today.</div>}
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Checked in today" value={d.total} gradient="violet" />
            <Stat label="On the floor" value={d.on_floor ?? '—'} sub="Last 90 min" gradient="sky" />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card className="space-y-2">
              <SectionLabel>Live · today</SectionLabel>
              {d.live.length ? (
                <ul aria-label="Checked in today" className="m-0 list-none divide-y divide-sep p-0 text-sm">
                  {d.live.map((c) => (
                    <li key={c.id} className="flex min-h-11 items-center justify-between gap-2 py-2">
                      <span><b>{c.name}</b> <span className="text-mut">· {c.no}{c.by ? ` · by ${c.by}` : ''}</span></span>
                      <span className="flex items-center gap-2"><Tag tone={c.method === 'qr' ? 'lime' : 'grey'}>{c.method === 'qr' ? 'QR' : 'Desk'}</Tag>{time(c.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-mut">{d.closed ? 'The gym is closed today, so nobody is expected.' : 'No one yet today. Members appear here when they scan the check-in QR, or when you check them in above.'}</p>}
            </Card>
            <Card className="space-y-2">
              <SectionLabel>Last 14 days</SectionLabel>
              <Bars label="Check-ins, last 14 days" height={160} data={d.days14.map((x) => ({ label: dayShort(x.d), value: x.n, highlight: x.d === d.today }))} />
            </Card>
          </div>
        </>
      )}</Loaded>
    </>
  );
}

function DeskCheckIn({ onDone }: { onDone: () => void }) {
  const { branch, setBranch, base } = usePortal();
  const toast = useToast();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const list = usePortalRpc<MemberList>(q.length >= 2 ? 'portal_members' : null, { p_branch: branchArg(branch), p_filter: 'all', p_q: q, p_limit: 8, p_offset: 0 });
  const [known, setKnown] = useState<string[]>([]);
  const rows = list.data?.rows;
  if (rows && rows.length && !known.includes(rows[0]!.name)) setKnown((k) => [...new Set([...rows.map((r) => r.name), ...k])].slice(0, 200));
  const checkIn = async (memberId: string, home: string, name: string) => {
    const r = await callRpc<{ already: boolean }>('admin', 'desk_check_in', { p_member: memberId, p_branch: branch !== 'all' ? branch : home });
    if (!r.ok) return r.error === 'signed_out' ? undefined : toast({ text: CHECKIN_COPY[r.error] ?? portalActionError(r.error, 'A check-in') });
    toast({ text: r.data.already ? doneText(`${name} is already checked in today.`, 'Nothing more to do.') : doneText(`${name} checked in.`, 'They’re on today’s list below.') });
    setSearch('');
    onDone();
  };
  return (
    <Card className="space-y-2">
      <SectionLabel>Desk check-in</SectionLabel>
      <Input aria-label="Find a member to check in" type="search" placeholder="Name, member no. or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      {q.length >= 2 && (
        <ul className="m-0 list-none divide-y divide-sep p-0">
          {list.data?.rows.map((m) => (
            <li key={m.id} className="flex min-h-12 items-center justify-between gap-2 py-2 text-sm">
              <span><b>{m.name}</b> <span className="text-mut">· {m.no}</span> <StatusTag status={m.status} /></span>
              <Button size="sm" onClick={() => checkIn(m.id, m.branch_id, m.name)}>Check in</Button>
            </li>
          ))}
          {list.loading && !list.data && Array.from({ length: 2 }, (_, i) => <li key={i} className="py-3"><Skeleton className="h-4 w-2/3" /></li>)}
          {list.error && !list.data && list.error !== 'signed_out' && (
            <li className="py-2 text-sm text-red">{errorCopy(list.error)} <button type="button" className="min-h-11 font-semibold underline" onClick={list.reload}>Try again</button></li>
          )}
          {list.data?.rows.length === 0 && (
            <li>
              <NoResults query={q}
                fixes={suggestFixes(q, known).map((f) => ({ label: f, onClick: () => setSearch(f) }))}
                others={[
                  ...(branch !== 'all' ? [{ label: 'Search all branches', onClick: () => setBranch('all') }] : []),
                  { label: 'Clear the search', onClick: () => setSearch('') },
                  { label: 'Add a new member', onClick: () => router.push(`${base}/members/?add=1`) },
                ]}
                tip="Search by first name, member number (like IT-1001) or the last digits of the phone." />
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}
