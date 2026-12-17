'use client';

/**
 * Collect fee in the trainer app: the portal's CollectForm and MemberPicker (portal-owned; only this wrapper is
 * trainer code), run with the trainer's session (permission `collect`).
 *
 * States that can't happen here:
 * - Offline queueing: payments are deliberately NOT queued (a receipt number and the member's balance must come from
 *   the gym's server at the moment of payment, or two phones could take the same fee). The note says what to do.
 * - Empty list: with no member picked, the page shows "Who is paying?" with one next step (Choose member).
 * Built here: loading (form-shaped skeleton), slow, load error, offline note, permission denied (with a way back).
 * Built in the portal components: member search no-results, per-field errors, success (receipt page).
 */
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loaded, NoAccess } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { CollectForm } from '@/components/portal/collect/CollectForm';
import { MemberPicker } from '@/components/portal/collect/MemberPicker';
import type { CollectOptions } from '@/components/portal/collect/types';
import Link from 'next/link';
import { Button, buttonClass } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { NotQueued } from '@/components/trainer/NotQueued';
import { Card } from '@/components/ui/Card';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';

const skeleton = (
  <div className="space-y-3">
    <Skeleton className="h-16" />
    <Skeleton className="h-40" />
    <Skeleton className="h-24" />
    <Skeleton className="h-12 w-40" />
  </div>
);

function Collect() {
  const params = useSearchParams();
  const router = useRouter();
  const member = params.get('member');
  const [picking, setPicking] = useState(false);
  const opts = usePortalRpc<CollectOptions>(member ? 'portal_collect_options' : null, { p_member: member });
  const pick = (id: string) => { setPicking(false); router.replace(`/t/collect/?member=${id}`); };
  return (
    <div className="space-y-3">
      <NotQueued
        why="Fees aren't saved to send later: the receipt number and the member's balance have to come from the gym at the moment of payment."
        instead="Take the payment when you're back online, or hand it to the desk and they will record it."
      />
      {member ? (
        <Loaded q={opts} skeleton={skeleton} home="/t/" offlineNote="You can read the member's plans and balance; taking a payment needs a connection.">{(o) => <CollectForm key={o.member.id} o={o} planFromUrl={params.get('plan')} onChangeMember={() => setPicking(true)} />}</Loaded>
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-mut">Who is paying?</span>
          <Button onClick={() => setPicking(true)}>Choose member</Button>
        </Card>
      )}
      {picking && <MemberPicker onPick={pick} onClose={() => setPicking(false)} />}
    </div>
  );
}

export default function Page() {
  const { session } = usePortal();
  return (
    <>
      <TrainerHeader title="Collect fee" />
      {session.perms?.includes('collect') || session.role === 'owner' ? <Suspense fallback={skeleton}><Collect /></Suspense> : (
        <>
          <NoAccess />
          <div className="mt-3 text-center"><Link href="/t/" className={buttonClass('line', 'sm')}>Back to today</Link></div>
        </>
      )}
    </>
  );
}
