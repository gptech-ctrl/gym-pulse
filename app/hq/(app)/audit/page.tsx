'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/portal/Page';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars } from '@/components/ui/Charts';
import { Input, Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Button } from '@/components/ui/Button';
import { HqLoaded, Kpi, downloadCsv, when } from '@/components/hq/ui';
import { useHqRpc } from '@/lib/hq/rpc';
import { formatINR } from '@/lib/money';

type Row = { id: number; at: string; actor: string; role: string; action: string; gym: string | null; target: string | null; details: unknown; ip: string | null };
type Monthly = { month: string; kpis: Record<string, number>; rows: Row[]; actors: string[]; actions: string[] };
type Yearly = { year: number; kpis: Record<string, number>; by_month: { month: string; count: number; gyms_added: number; payments: number }[]; top_actions: { action: string; count: number }[] };

const istMonth = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);

/** Audit report (§2.8): every HQ and system action, monthly with filters and CSV, or the year at a glance. */
export default function AuditPage() {
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly');
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Audit" />
      <Segmented ariaLabel="Audit view" value={view} onChange={setView} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
      {view === 'monthly' ? <MonthlyView /> : <YearlyView />}
    </>
  );
}

function MonthlyView() {
  const [month, setMonth] = useState(istMonth());
  const [who, setWho] = useState('');
  const [action, setAction] = useState('');
  const q = useHqRpc<Monthly>('hq_audit_monthly', { p_month: `${month}-01`, p_who: who, p_action: action });
  return (
    <>
      <Card className="grid gap-3 sm:grid-cols-3">
        <Input label="Month" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <Select label="Who" value={who} onChange={(e) => setWho(e.target.value)} options={[{ value: '', label: 'Everyone' }, ...(q.data?.actors ?? []).map((a) => ({ value: a, label: a }))]} />
        <Select label="Action" value={action} onChange={(e) => setAction(e.target.value)} options={[{ value: '', label: 'All actions' }, ...(q.data?.actions ?? []).map((a) => ({ value: a, label: a }))]} />
      </Card>
      <HqLoaded q={q}>{(d) => (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Total actions" value={d.kpis.total} />
            <Kpi label="Gyms added" value={d.kpis.gyms_added} />
            <Kpi label="Disabled / enabled" value={`${d.kpis.disabled} / ${d.kpis.enabled}`} />
            <Kpi label="Payments" value={`${d.kpis.payments} · ${formatINR(d.kpis.payments_paise ?? 0)}`} />
            <Kpi label="Plan changes" value={d.kpis.plan_changes} />
            <Kpi label="Admin actions" value={d.kpis.admin_actions} />
            <Kpi label="Support access" value={d.kpis.support_access} />
          </div>
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>{d.rows.length} entries{who || action ? ' (filtered)' : ''}</SectionLabel>
              <Button size="sm" variant="line" disabled={d.rows.length === 0}
                onClick={() => downloadCsv(`gympulse-audit-${d.month}.csv`, ['When', 'Who', 'Role', 'Action', 'Gym', 'Target', 'Details', 'IP'],
                  d.rows.map((r) => [r.at, r.actor, r.role, r.action, r.gym, r.target, JSON.stringify(r.details ?? {}), r.ip]))}>Export CSV</Button>
            </div>
            {d.rows.length === 0 ? <p className="m-0 text-sm text-mut">Nothing logged for this month.</p> : (
              <ul aria-label="Audit entries" className="m-0 list-none divide-y divide-sep p-0 text-sm">
                {d.rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span><b>{r.actor}</b> <span className="text-mut">({r.role})</span> · {r.action}{r.gym ? ` · ${r.gym}` : ''}{r.target ? ` · ${r.target}` : ''}</span>
                    <span className="text-xs text-mut">{when(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}</HqLoaded>
    </>
  );
}

function YearlyView() {
  const thisYear = Number(istMonth().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const q = useHqRpc<Yearly>('hq_audit_yearly', { p_year: year });
  return (
    <>
      <Card><Select label="Year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))}
        options={[0, 1, 2].map((i) => ({ value: String(thisYear - i), label: String(thisYear - i) }))} /></Card>
      <HqLoaded q={q}>{(d) => (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Kpi label="Total actions" value={d.kpis.total} />
            <Kpi label="Gyms added" value={d.kpis.gyms_added} />
            <Kpi label="Gyms disabled" value={d.kpis.disabled} />
            <Kpi label="Payments" value={d.kpis.payments} />
            <Kpi label="Revenue recorded" value={formatINR(d.kpis.revenue_paise ?? 0)} />
            <Kpi label="Plan changes" value={d.kpis.plan_changes} />
          </div>
          <Card><SectionLabel>Actions by month</SectionLabel><Bars label="Actions by month" data={d.by_month.map((m) => ({ label: m.month.slice(5), value: m.count }))} /></Card>
          <Card>
            <SectionLabel>Most common actions</SectionLabel>
            <ul className="m-0 list-none divide-y divide-sep p-0 text-sm">{d.top_actions.map((a) => <li key={a.action} className="flex justify-between py-1"><span>{a.action}</span><b>{a.count}</b></li>)}</ul>
          </Card>
        </>
      )}</HqLoaded>
    </>
  );
}
