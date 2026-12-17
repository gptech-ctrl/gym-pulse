'use client';

import { useState } from 'react';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { useGymId, usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { TableSkeleton } from '@/components/portal/states';
import { ReportView, gstAsReport } from '@/components/portal/reports/ReportView';
import { ScheduleDialog } from '@/components/portal/reports/ScheduleDialog';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/States';
import { cn } from '@/lib/cn';
import { freshOnly } from '@/lib/data/rpc-core';
import { dayLabel, todayInTz } from '@/lib/dates';
import { branchArg } from '@/lib/portal/scope';
import { CATALOG, GROUPS, entryOf, type Entry } from '@/lib/reports/catalog';
import { monthOf, periodRange, weekStart, type PeriodKind } from '@/lib/reports/period';
import type { ReportResult } from '@/supabase/functions/_shared/report-names';

/**
 * Reports (SUPER-ADMIN-AND-REPORTS §4): grouped list, branch filter, period control, then KPIs, one chart and a table,
 * with CSV / Excel / PDF and Email me. States that can't happen here: nothing is saved except a schedule (in its dialog);
 * offline shows the last loaded report with its time.
 */
export default function ReportsPage() {
  return <PageGate perm="reports"><Reports /></PageGate>;
}

type Week = 'this' | 'last' | 'two_ago';
const d = (iso: string) => dayLabel(iso, { year: true, weekday: false });

function Reports() {
  const { branch, gymName, setBranch } = usePortal();
  const gym = useGymId();
  const today = todayInTz();
  const [key, setKey] = useState<string>('new_joins');
  const [kind, setKind] = useState<PeriodKind>('this_month');
  const [custom, setCustom] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState<Week>('this');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [emailing, setEmailing] = useState(false);
  const entry = entryOf(key);

  const r = periodRange(kind, today, custom);
  const w0 = weekStart(week, today);
  const { args, text } = argsFor(entry, { r, day, w0, month });
  const bad = entry.period === 'range' && kind === 'custom' && (!custom.from || !custom.to);
  const q = freshOnly(usePortalRpc<ReportResult | Parameters<typeof gstAsReport>[0]>(gym && !bad ? entry.rpc : null,
    entry.key === 'gst' ? { p_branch: branchArg(branch), ...args } : { p_gym: gym, p_branch: branchArg(branch), ...args }));
  const fileBase = `${gymName.replace(/\W+/g, '-').toLowerCase()}-${entry.key}-${text.replace(/\W+/g, '-').toLowerCase()}`;

  return (
    <>
      <PageHeader eyebrow="Business" title="Reports" />
      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Reports" className="print:hidden">
          {GROUPS.map((g) => (
            <div key={g} className="mb-2">
              <div className="px-1 pb-1 text-[11px] font-bold tracking-wide text-mut uppercase">{g}</div>
              <div className="flex gap-1.5 overflow-x-auto lg:flex-col">
                {CATALOG.filter((c) => c.group === g).map((c) => (
                  <button key={c.key} type="button" aria-pressed={c.key === key} onClick={() => setKey(c.key)}
                    className={cn('min-h-10 shrink-0 rounded-xl px-3 text-left text-sm font-semibold whitespace-nowrap', c.key === key ? 'bg-vio text-white' : 'bg-tile hover:bg-fill')}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-3">
          <div className="space-y-3 print:hidden">
            <BranchChips />
            {entry.period === 'range' && (
              <>
                <ChipGroup ariaLabel="Period" value={kind} onChange={setKind} options={[
                  { value: 'today', label: 'Today' }, { value: 'this_week', label: 'This week' }, { value: 'this_month', label: 'This month' },
                  { value: 'last_month', label: 'Last month' }, { value: 'this_year', label: 'This year' }, { value: 'custom', label: 'Custom' }]} />
                {kind === 'custom' && (
                  <div className="flex flex-wrap gap-3">
                    <div className="w-44"><DateInput label="From" value={custom.from} max={today} error={!custom.from ? 'Pick the first day.' : undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></div>
                    <div className="w-44"><DateInput label="To" value={custom.to} max={today} error={!custom.to ? 'Pick the last day.' : undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div>
                  </div>
                )}
              </>
            )}
            {entry.period === 'day' && <div className="w-44"><DateInput label="Day" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>}
            {entry.period === 'week' && <Segmented ariaLabel="Week" value={week} onChange={setWeek} className="max-w-md"
              options={[{ value: 'this', label: 'This week' }, { value: 'last', label: 'Last week' }, { value: 'two_ago', label: '2 weeks ago' }]} />}
            {entry.period === 'month' && <div className="w-44"><Input label="Month" type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>}
          </div>
          <Loaded q={q} home="/admin/" offlineNote="This report is from that time. You can still export it; changing the period needs a connection."
            skeleton={<><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-[190px] rounded-2xl" /><TableSkeleton rows={6} /></>}>{(raw) => (
            <ReportView entry={entry} gymName={gymName} periodText={`${text}${branch === 'all' ? ' · All branches' : ''}`} fileBase={fileBase}
              data={entry.key === 'gst' ? gstAsReport(raw as Parameters<typeof gstAsReport>[0]) : (raw as ReportResult)}
              onEmail={entry.key === 'gst' ? undefined : () => setEmailing(true)}
              emptyOthers={[
                ...(entry.period === 'range' && kind !== 'this_year' ? [{ label: 'This year', onClick: () => setKind('this_year') }] : []),
                ...(branch !== 'all' ? [{ label: 'All branches', onClick: () => setBranch('all') }] : []),
              ]} />
          )}</Loaded>
        </div>
      </div>
      <ScheduleDialog key={entry.key} entry={entry} open={emailing} onClose={() => setEmailing(false)} />
    </>
  );
}

function argsFor(e: Entry, p: { r: { from: string; to: string }; day: string; w0: string; month: string }): { args: Record<string, string>; text: string } {
  switch (e.period) {
    case 'day': return { args: { p_day: p.day }, text: d(p.day) };
    case 'week': {
      const end = new Date(`${p.w0}T00:00:00Z`);
      end.setUTCDate(end.getUTCDate() + 6);
      return { args: { p_week_start: p.w0 }, text: `${d(p.w0)} – ${d(end.toISOString().slice(0, 10))}` };
    }
    case 'month': return { args: { p_month: monthOf(p.month) }, text: new Date(`${monthOf(p.month)}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) };
    default: return { args: { p_from: p.r.from, p_to: p.r.to }, text: p.r.from === p.r.to ? d(p.r.from) : `${d(p.r.from)} – ${d(p.r.to)}` };
  }
}
