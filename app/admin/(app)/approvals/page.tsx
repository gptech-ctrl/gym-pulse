'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import type { ApprovalItem, ApprovalsData } from '@/components/portal/codes/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { formatINR } from '@/lib/money';
import { approvalLabel, timeAgo } from '@/lib/portal/labels';
import { branchArg } from '@/lib/portal/scope';
import { CardsSkeleton, portalActionError } from '@/components/portal/states';
import { doneText } from '@/components/ui/States';

type Tab = 'all' | 'freeze' | 'renew' | 'leave' | 'device';
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;

/**
 * Approvals. Built: loading (card skeleton), slow, error, offline, permission, session expired (Loaded); empty per
 * tab (why + a way to see all or another branch); success (approve/reject says what the member sees next);
 * offline actions say why they aren't queued.
 * Can't happen: no results (no search — tabs only filter what's loaded), form validation (no fields).
 */
export default function ApprovalsPage() {
  return <PageGate perm="members" deskOnly><Approvals /></PageGate>;
}

function Approvals() {
  const { branch } = usePortal();
  const [tab, setTab] = useState<Tab>('all');
  const q = usePortalRpc<ApprovalsData>('portal_approvals', { p_branch: branchArg(branch) });
  const n = (k: Exclude<Tab, 'all'>) => q.data?.counts[k] ?? 0;
  return (
    <>
      <PageHeader eyebrow="Daily" title="Approvals & alerts" />
      <BranchChips />
      <Segmented ariaLabel="Kind" value={tab} onChange={setTab} options={[
        { value: 'all', label: 'All' }, { value: 'freeze', label: `Freeze ${n('freeze') || ''}`.trim() }, { value: 'renew', label: `Renewal ${n('renew') || ''}`.trim() },
        { value: 'leave', label: `Leave ${n('leave') || ''}`.trim() }, { value: 'device', label: `Phone ${n('device') || ''}`.trim() },
      ]} />
      <Loaded q={q} skeleton={<CardsSkeleton />} home="/admin/" offlineNote="Approving and rejecting need a connection.">{(d) => {
        const items = d.items.filter((i) => tab === 'all' || i.kind === tab);
        return items.length ? (
          <ul aria-label="Approvals" className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
            {items.map((i) => <li key={i.id}><Item i={i} reload={q.reload} /></li>)}
          </ul>
        ) : (
          <Card>
            <EmptyState
              title={tab === 'all' ? 'Nothing waiting' : `No ${approvalLabel(tab).toLowerCase()} requests`}
              body={tab === 'all' ? 'New freeze, renewal, leave and phone requests from members and staff show up here, and you get an alert.' : 'Requests of this kind show up here when someone sends one.'}
              action={tab !== 'all' ? <Button size="sm" variant="line" onClick={() => setTab('all')}>Show all requests</Button> : <Link className={buttonClass('line', 'sm')} href="/admin/">Back to the dashboard</Link>}
            />
          </Card>
        );
      }}</Loaded>
    </>
  );
}

function Item({ i, reload }: { i: ApprovalItem; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    const r = await callRpc('admin', 'decide_approval', { p_id: i.id, p_approve: approve, p_note: null });
    setBusy(false);
    toast({
      text: r.ok
        ? approve
          ? doneText('Approved.', i.kind === 'freeze' ? 'The membership end date moves out by the freeze days, and the member sees it in their app.' : 'They are told in their app and inbox.')
          : doneText('Turned down.', 'They are told in their app and inbox. Nothing else changes.')
        : portalActionError(r.error, 'A decision'),
    }, r.ok ? 5000 : 7000);
    if (r.ok) reload();
  };
  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span><b>{i.name ?? '—'}</b>{i.no && <span className="text-sm text-mut"> · {i.no}</span>}</span>
        <Tag tone={i.kind === 'device' ? 'orange' : i.kind === 'renew' ? 'green' : 'violet'}>{approvalLabel(i.kind)}</Tag>
      </div>
      <div className="text-sm">
        {i.kind === 'freeze' && i.from && i.to && <>Freeze {day(i.from)} – {day(i.to)} ({days(i.from, i.to)} days){i.reason ? ` · ${i.reason}` : ''}</>}
        {i.kind === 'renew' && <>Wants to renew {i.plan_name}{i.price_paise !== null ? ` · ${formatINR(i.price_paise)}` : ''} · will pay at the desk</>}
        {i.kind === 'leave' && i.from && i.to && <>Leave {day(i.from)} – {day(i.to)}{i.cover ? ` · cover: ${i.cover}` : ''}{i.reason ? ` · ${i.reason}` : ''}</>}
        {i.kind === 'device' && <>New phone: {i.device_label ?? 'unknown'} · over the phone limit</>}
      </div>
      <div className="text-xs text-mut">{timeAgo(i.created_at)}</div>
      <div className="flex flex-wrap gap-2">
        {i.kind === 'renew' ? (
          <Link className={buttonClass('primary', 'sm')} href={`/admin/collect/?member=${i.member_id}${i.plan_id ? `&plan=${i.plan_id}` : ''}`}>Collect fee</Link>
        ) : i.kind === 'device' ? (
          <Link className={buttonClass('line', 'sm')} href="/admin/codes/">Open App codes</Link>
        ) : i.can_decide ? (
          <Button size="sm" disabled={busy} onClick={() => decide(true)}>Approve</Button>
        ) : <span className="text-sm text-mut">A gym admin or manager decides leave.</span>}
        {i.can_decide && <Button size="sm" variant="line" disabled={busy} onClick={() => decide(false)}>Reject</Button>}
      </div>
    </Card>
  );
}
