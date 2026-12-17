'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/portal/Page';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars } from '@/components/ui/Charts';
import { HqLoaded, Kpi, StatusPill, day, when } from '@/components/hq/ui';
import { useHqRpc } from '@/lib/hq/rpc';
import { formatINR } from '@/lib/money';

type Overview = {
  kpis: { active: number; trial: number; mrr_paise: number; overdue_paise: number; members: number; branches: number; checkins_30d: number; open_tickets: number };
  mrr_6m: { month: string; mrr_paise: number }[];
  by_plan: { plan: string; gyms: number }[];
  attention: { kind: string; gym_id: string; name: string; gym_code: string; status?: string; date?: string; reason?: string; checkins?: number }[];
  latest: { id: number; at: string; actor_name: string; action: string; target: string | null }[];
};
const ATTN: Record<string, string> = { overdue: 'Payment overdue', trial_ending: 'Trial ends soon', disabled: 'Disabled', low_use: 'Low use (30 days)' };

/** Overview (§2.2): the business at a glance and gyms that need attention. */
export default function OverviewPage() {
  const q = useHqRpc<Overview>('hq_overview');
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Overview" />
      <HqLoaded q={q}>{(d) => (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Active gyms" value={d.kpis.active} />
            <Kpi label="On trial" value={d.kpis.trial} />
            <Kpi label="MRR" value={formatINR(d.kpis.mrr_paise)} />
            <Kpi label="Overdue" value={formatINR(d.kpis.overdue_paise)} />
            <Kpi label="Members (all gyms)" value={d.kpis.members.toLocaleString('en-IN')} />
            <Kpi label="Branches" value={d.kpis.branches} />
            <Kpi label="Check-ins, 30 days" value={d.kpis.checkins_30d.toLocaleString('en-IN')} />
            <Kpi label="Open tickets" value={d.kpis.open_tickets} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card><SectionLabel>MRR, last 6 months</SectionLabel><Bars label="MRR by month" data={d.mrr_6m.map((m) => ({ label: m.month.slice(5), value: Math.round(m.mrr_paise / 100) }))} /></Card>
            <Card><SectionLabel>Gyms by plan</SectionLabel><Bars label="Gyms by plan" data={d.by_plan.map((p) => ({ label: p.plan, value: p.gyms }))} /></Card>
          </div>
          <Card>
            <SectionLabel>Needs attention</SectionLabel>
            {d.attention.length === 0 ? <p className="m-0 text-sm text-mut">Nothing needs attention right now.</p> : (
              <ul aria-label="Needs attention" className="m-0 list-none divide-y divide-sep p-0">
                {d.attention.map((a) => (
                  <li key={a.kind + a.gym_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><Link href={`/hq/gyms/?gym=${a.gym_id}`} className="font-bold underline">{a.name}</Link> <span className="text-mut">{a.gym_code}</span></span>
                    <span className="flex items-center gap-2 text-mut">
                      {ATTN[a.kind] ?? a.kind}{a.date ? ` · ${day(a.date)}` : ''}{a.checkins != null ? ` · ${a.checkins} check-ins` : ''}{a.reason ? ` · ${a.reason}` : ''}
                      {a.status && <StatusPill s={a.status} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <SectionLabel>Latest HQ activity</SectionLabel>
            <ul className="m-0 list-none divide-y divide-sep p-0 text-sm">
              {d.latest.map((a) => <li key={a.id} className="flex justify-between gap-3 py-1.5"><span><b>{a.actor_name}</b> {a.action}{a.target ? ` · ${a.target}` : ''}</span><span className="shrink-0 text-xs text-mut">{when(a.at)}</span></li>)}
            </ul>
          </Card>
        </>
      )}</HqLoaded>
    </>
  );
}
