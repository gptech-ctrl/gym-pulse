'use client';

import Link from 'next/link';
import type { Session } from '@/lib/auth/backend';
import { dayLabel } from '@/lib/dates';

/** SUPER-ADMIN-AND-REPORTS §2.4: trial / overdue / read-only banner at the top of every portal page. */
export function StatusBanner({ session }: { session: Session }) {
  if (session.support) return null; // the support banner says it instead
  const pay = session.role === 'owner' ? <Link href="/admin/billing/" className="shrink-0 text-sm font-extrabold underline">Pay now</Link> : null;
  switch (session.gymStatus) {
    case 'trial':
      return (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-viot px-4 py-3 text-sm">
          <span><b>Free trial{session.trialEndsOn ? ` · ends ${dayLabel(session.trialEndsOn, { year: true, weekday: false })}` : ''}</b></span>
          {session.role === 'owner' && <Link href="/admin/billing/" className="shrink-0 font-bold underline">See plans</Link>}
        </div>
      );
    case 'overdue':
      return (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-orat px-4 py-3 text-sm text-ink">
          <span><b className="text-ora">Payment overdue.</b> Pay your GymPulse subscription to keep everything working{session.role === 'owner' ? '' : ' — the gym admin can pay it'}.</span>
          {pay}
        </div>
      );
    case 'read_only':
      return (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-redt px-4 py-3 text-sm text-ink">
          <span><b className="text-red">Read-only.</b> You can view and export, but changes aren&apos;t saved until the subscription is paid. Members and trainers can still use their apps.</span>
          {pay}
        </div>
      );
    default:
      return null;
  }
}
