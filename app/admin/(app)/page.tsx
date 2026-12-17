'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BranchChips, Loaded, PageHeader } from '@/components/portal/Page';
import { PushAsk } from '@/components/shell/PushSwitch';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars, Donut } from '@/components/ui/Charts';
import { Segmented } from '@/components/ui/Segmented';
import { Stat } from '@/components/ui/Stat';
import { Table } from '@/components/ui/Table';
import { EmptyState } from '@/components/ui/States';
import type { Dashboard, Period } from '@/components/portal/dashboard/types';
import { formatINR } from '@/lib/money';
import { activityLabel, approvalLabel, hourLabel, methodLabel, timeAgo } from '@/lib/portal/labels';
import { can } from '@/lib/portal/perms';
import { branchArg } from '@/lib/portal/scope';
import { StatsSkeleton } from '@/components/portal/states';

const PERIOD_LABEL: Record<Period, string> = { today: 'today', week: 'this week', month: 'this month' };
const money = (p: number | null) => (p === null ? '—' : formatINR(p));

/**
 * Dashboard. States: loading (stat tiles + charts skeleton), slow, error, offline (last copy), permission and session
 * expired come from Loaded; each card has its own empty line (no payments, nothing waiting, no tasks, no activity).
 * Can't happen: no results (nothing is searched), form validation (no form), success (no actions here — the
 * buttons open Members and Collect).
 */
export default function DashboardPage() {
  const { session, branch } = usePortal();
  const [period, setPeriod] = useState<Period>('today');
  const q = usePortalRpc<Dashboard>('portal_dashboard', { p_branch: branchArg(branch), p_period: period });
  const first = session.name.split(' ')[0];

  return (
    <>
      <PageHeader
        eyebrow={`Hello, ${first}`}
        title="Dashboard"
        actions={
          <>
            {can(session, 'members') && <Link href="/admin/members/?add=1" className={buttonClass('line', 'sm')}>Add member</Link>}
            {can(session, 'collect') && <Link href="/admin/collect/" className={buttonClass('primary', 'sm')}>Collect fee</Link>}
          </>
        }
      />
      <PushAsk app="admin" title="Get alerts for code requests and approvals" body="We’ll tell you on this device when a member asks for a code, a request needs you, or an issue is reported." />
      <BranchChips />
      <Segmented ariaLabel="Period" className="max-w-[360px]" value={period} onChange={setPeriod}
        options={[{ value: 'today', label: 'Today' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      <Loaded q={q} skeleton={<StatsSkeleton />} home="/admin/" offlineNote="The numbers are from that time. Collecting fees and adding members need a connection.">{(d) => <Body d={d} period={period} showMoney={d.kpi.collected_paise !== null} canSettings={can(session, 'settings')} />}</Loaded>
    </>
  );
}

function Body({ d, period, showMoney, canSettings }: { d: Dashboard; period: Period; showMoney: boolean; canSettings: boolean }) {
  const hours = Array.from({ length: 17 }, (_, i) => i + 5); // 5am–9pm
  const byHour = new Map(d.by_hour.map((x) => [x.h, x.n]));
  const peak = Math.max(0, ...d.by_hour.map((x) => x.n));
  return (
    <>
      {d.closed.today && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-orat px-4 py-3 text-ora">
          <span className="font-bold">Gym closed today · {d.closed.reason}</span>
          {canSettings && <Link href="/admin/settings/?tab=gym" className="text-sm font-bold underline">Set/edit holidays</Link>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {showMoney && <Stat label={`Collected ${PERIOD_LABEL[period]}`} value={money(d.kpi.collected_paise)} gradient="lime" />}
        <Stat label={`Check-ins ${PERIOD_LABEL[period]}`} value={d.kpi.checkins} gradient="violet" />
        <Stat label="On the floor" value={d.kpi.on_floor} sub="Checked in, last 90 min" gradient="sky" />
        {showMoney && <Stat label="Fees due" value={money(d.kpi.fees_due_paise)} gradient="peach" />}
      </div>

      {d.branches.length > 0 && (
        <Card pad={false}>
          <div className="px-4 pt-4"><SectionLabel>Compare branches</SectionLabel></div>
          <Table caption="Compare branches" rows={d.branches} rowKey={(b) => b.id} columns={[
            { key: 'name', header: 'Branch', cell: (b) => <b>{b.name}</b> },
            ...(showMoney ? [{ key: 'col', header: 'Collected', numeric: true, cell: (b: Dashboard['branches'][number]) => money(b.collected_paise) }] : []),
            { key: 'chk', header: 'Check-ins', numeric: true, cell: (b) => b.checkins },
            { key: 'act', header: 'Active members', numeric: true, cell: (b) => b.active },
          ]} />
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        {showMoney && d.by_plan && d.by_method && (
          <Card className="space-y-4">
            <SectionLabel>Collected by plan</SectionLabel>
            {d.by_plan.length ? <Donut label="Collected by plan" format={formatINR} data={d.by_plan.map((x) => ({ label: x.label, value: x.paise }))} /> : <p className="text-sm text-mut">No payments {PERIOD_LABEL[period]}. Try Week or Month above, or <Link href="/admin/collect/" className="font-bold underline">collect a fee</Link>.</p>}
            {d.by_method.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-sm">
                {d.by_method.map((m) => <li key={m.label} className="rounded-xl bg-tile px-3 py-1.5"><b>{methodLabel(m.label)}</b> {formatINR(m.paise)}</li>)}
              </ul>
            )}
          </Card>
        )}
        <Card className="space-y-3">
          <SectionLabel>Check-ins by hour</SectionLabel>
          <Bars label="Check-ins by hour" height={170} data={hours.map((h) => ({ label: hourLabel(h), value: byHour.get(h) ?? 0, highlight: peak > 0 && byHour.get(h) === peak }))} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-2">
          <div className="flex items-center justify-between"><SectionLabel>Approvals</SectionLabel><Link href="/admin/approvals/" className="text-sm font-bold">See all ({d.approvals_open})</Link></div>
          {d.approvals.length ? (
            <ul className="m-0 list-none divide-y divide-sep p-0">
              {d.approvals.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span><b>{a.name ?? '—'}</b> · {approvalLabel(a.kind)}</span><span className="text-xs text-mut">{timeAgo(a.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="Nothing waiting" body="Freeze, renewal and leave requests from members and staff show up here." />}
        </Card>
        <Card className="space-y-2">
          <SectionLabel>Today&apos;s tasks</SectionLabel>
          {d.tasks.total ? (
            <>
              <div className="bc text-[34px]">{d.tasks.done}/{d.tasks.total}</div>
              <div className="h-2.5 overflow-hidden rounded-full bg-fill" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={d.tasks.total} aria-valuenow={d.tasks.done}>
                <div className="h-full rounded-full bg-grn" style={{ width: `${(d.tasks.done / d.tasks.total) * 100}%` }} />
              </div>
            </>
          ) : <p className="text-sm text-mut">No checklist tasks set up yet. <Link href="/admin/checklists/" className="font-bold underline">Add daily tasks</Link> so the team knows what to do.</p>}
        </Card>
        <Card className="space-y-2">
          <SectionLabel>Latest activity</SectionLabel>
          {d.activity.length ? (
            <ul className="m-0 list-none divide-y divide-sep p-0">
              {d.activity.map((a, i) => (
                <li key={i} className="py-2 text-sm"><b>{a.who ?? 'System'}</b> {activityLabel(a.text)}<div className="text-xs text-mut">{timeAgo(a.at)}</div></li>
              ))}
            </ul>
          ) : <p className="text-sm text-mut">Nothing yet. Payments, check-ins and changes by your team appear here as they happen.</p>}
        </Card>
      </div>
    </>
  );
}
