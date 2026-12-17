'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { CollectForm } from '@/components/portal/collect/CollectForm';
import { MemberPicker } from '@/components/portal/collect/MemberPicker';
import type { CollectOptions, PaymentsToday } from '@/components/portal/collect/types';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { formatINR } from '@/lib/money';
import { methodLabel } from '@/lib/portal/labels';
import { branchArg } from '@/lib/portal/scope';
import { cn } from '@/lib/cn';
import { FormSkeleton, ListSkeleton } from '@/components/portal/states';

/**
 * Collect fee. Built: loading (form and list skeletons), slow, error, offline, permission, session expired
 * (Loaded); empty (no payments yet today); validation (amount, date, PIN under their fields); success (the receipt
 * page opens with "Payment recorded" and what to do next). Offline: payments are not queued — receipt numbers and
 * balances must come from the server — the form says so and keeps what was typed.
 * Can't happen: no results here (the member search is in the picker, which has its own).
 */
export default function CollectPage() {
  return <PageGate perm="collect"><Suspense><Collect /></Suspense></PageGate>;
}

function Collect() {
  const { branch } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const member = params.get('member');
  const [picking, setPicking] = useState(false);
  const opts = usePortalRpc<CollectOptions>(member ? 'portal_collect_options' : null, { p_member: member });
  const today = usePortalRpc<PaymentsToday>('portal_payments_today', { p_branch: branchArg(branch) });
  const pick = (id: string) => { setPicking(false); router.replace(`/admin/collect/?member=${id}`); };

  return (
    <>
      <PageHeader eyebrow="Daily" title="Collect fee" />
      {member ? (
        <Loaded q={opts} skeleton={<FormSkeleton fields={5} />} home="/admin/" offlineNote="Payments need a connection, so the form below can't be sent until you're back online.">{(o) => <CollectForm key={o.member.id} o={o} planFromUrl={params.get('plan')} onChangeMember={() => setPicking(true)} />}</Loaded>
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-mut">Who is paying?</span>
          <Button onClick={() => setPicking(true)}>Choose member</Button>
        </Card>
      )}
      {picking && <MemberPicker onPick={pick} onClose={() => setPicking(false)} />}

      <BranchChips />
      <Loaded q={today} skeleton={<ListSkeleton rows={4} />} home="/admin/" offlineNote="Today's list is from that time.">{(d) => (
        <Card className="space-y-2">
          <div className="flex items-center justify-between"><SectionLabel>Today&apos;s payments</SectionLabel><b>{formatINR(d.total_paise)}</b></div>
          {d.rows.length ? (
            <ul aria-label="Today's payments" className="m-0 list-none divide-y divide-sep p-0 text-sm">
              {d.rows.map((p) => (
                <li key={p.id}>
                  <Link href={`/admin/receipt/?no=${encodeURIComponent(p.receipt_no)}`} className={cn('flex min-h-11 items-center justify-between gap-2 py-2', p.voided && 'text-mut line-through')}>
                    <span><b>{p.member}</b> · {methodLabel(p.method)}<span className="block text-xs text-mut">{p.receipt_no}{p.by ? ` · by ${p.by}` : ''}</span></span>
                    <b>{formatINR(p.amount_paise)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-mut">No payments yet today. Choose a member above to collect the first one — it shows here with its receipt.</p>}
        </Card>
      )}</Loaded>
    </>
  );
}
