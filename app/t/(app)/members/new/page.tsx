'use client';

/**
 * Add member in the trainer app (permission `members`); a picked plan goes on to Collect fee when allowed.
 * The form itself is the shared portal MemberForm (owned by the portal; only this wrapper is trainer code).
 *
 * States that can't happen here:
 * - Empty / no results: it's a form, there is no list to be empty or to search.
 * - Offline queueing: new members are deliberately NOT queued (see the note below); the form keeps what was typed.
 * Built here: permission denied (NoAccess + back link), offline note (why not queued, what to do instead).
 * Built in MemberForm: loading of options, per-field errors, success (goes on to the member or Collect fee).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { NoAccess } from '@/components/portal/Page';
import { usePortal } from '@/components/portal/PortalContext';
import { MemberForm } from '@/components/portal/members/MemberForm';
import { TrainerHeader } from '@/components/trainer/TrainerHeader';
import { NotQueued } from '@/components/trainer/NotQueued';

export default function Page() {
  const { session } = usePortal();
  const router = useRouter();
  const can = (p: string) => session.role === 'owner' || !!session.perms?.includes(p);
  if (!can('members')) {
    return (
      <>
        <TrainerHeader title="Add member" back="/t/members/" />
        <NoAccess />
        <div className="mt-3 text-center"><Link href="/t/members/" className={buttonClass('line', 'sm')}>Back to members</Link></div>
      </>
    );
  }
  return (
    <>
      <TrainerHeader title="Add member" back="/t/members/" />
      <NotQueued
        why="New members aren't saved to send later: the gym has to check the phone number isn't already a member and give out a member number."
        instead="Keep this page open and save when you're back online, or note the details and ask the desk."
      />
      <MemberForm open onClose={() => router.push('/t/members/')} onSaved={({ id, planId }) => {
        if (planId && can('collect')) router.push(`/t/collect/?member=${id}&plan=${planId}`);
        else router.push(`/t/member/?id=${id}`);
      }} />
    </>
  );
}
