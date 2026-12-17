'use client';

import { Loaded } from '@/components/portal/Page';
import { useMemberRpc } from '@/components/member/data';
import { MemberHeader } from '@/components/member/MemberHeader';
import { PtScreen } from '@/components/member/pt/PtScreen';
import type { MemberPt } from '@/components/member/pt/types';
import { Skeleton } from '@/components/ui/States';

/**
 * Personal training (screen in components/member/pt/PtScreen.tsx).
 * States built: loading (balance, day chips, slot chips and list skeleton), error (LoadError + retry), offline (last
 * copy; booking explained, not queued), slow (Loaded), empty (no trainer / no sessions left, one next step each),
 * no results (no free times → other day, other trainer, request another time), validation (request Date/Time
 * messages under the fields), success (toasts with what happens next), session expired (shell; the note is kept).
 * Can't happen here:
 * - Offline queueing: a booking reserves a slot in someone else's diary; replaying it later could double-book.
 * - Permission denied: every member can open PT; without a pack it explains how to get one instead.
 */
export default function PtPage() {
  const q = useMemberRpc<MemberPt>('member_pt');
  return (
    <>
      <MemberHeader title="Personal training" />
      <Loaded q={q} home="/m/" offlineNote="Your balance and booked sessions below are from your last visit. Booking and cancelling need a connection."
        skeleton={<><Skeleton className="h-20 rounded-[22px]" /><Skeleton className="h-4 w-28" /><div className="flex gap-1.5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 w-20 rounded-xl" />)}</div>
          <div className="flex flex-wrap gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-20 rounded-xl" />)}</div><Skeleton className="h-28 rounded-[20px]" /></>}>{(d) => <PtScreen d={d} offline={q.offline} reload={q.reload} />}</Loaded>
    </>
  );
}
