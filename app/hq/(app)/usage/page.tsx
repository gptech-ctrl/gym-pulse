'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/portal/Page';
import { Card } from '@/components/ui/Card';
import { Table } from '@/components/ui/Table';
import { HqLoaded, Kpi, StatusPill, when } from '@/components/hq/ui';
import { useHqRpc } from '@/lib/hq/rpc';

type G = { id: string; gym_code: string; name: string; status: string; members: number; members_limit: number; branches: number; branches_limit: number;
  staff: number; staff_limit: number; checkins_30d: number; last_active: string | null };
type U = { gyms: G[]; platform: Record<string, number | string> | null; push_today: number };

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
function Meter({ used, limit }: { used: number; limit: number }) {
  const p = pct(used, limit);
  return <span className={p >= 90 ? 'font-bold text-red' : p >= 75 ? 'font-bold text-orange' : ''}>{used.toLocaleString('en-IN')} / {limit.toLocaleString('en-IN')}</span>;
}

/** Usage (§2.5): what each gym uses against its plan, and platform load. */
export default function UsagePage() {
  const q = useHqRpc<U>('hq_usage');
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Usage" />
      <HqLoaded q={q}>{(u) => (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Gyms" value={u.gyms.length} />
            <Kpi label="Members" value={u.gyms.reduce((a, g) => a + g.members, 0).toLocaleString('en-IN')} />
            <Kpi label="Check-ins, 30 days" value={u.gyms.reduce((a, g) => a + g.checkins_30d, 0).toLocaleString('en-IN')} />
            <Kpi label="Notifications today" value={u.push_today.toLocaleString('en-IN')} />
          </div>
          <Card pad={false}>
            <Table<G> caption="Usage by gym" rows={u.gyms} rowKey={(g) => g.id}
              columns={[
                { key: 'gym', header: 'Gym', cell: (g) => <Link href={`/hq/gyms/?gym=${g.id}`} className="font-bold underline">{g.name}</Link> },
                { key: 'members', header: 'Members', numeric: true, cell: (g) => <Meter used={g.members} limit={g.members_limit} /> },
                { key: 'branches', header: 'Branches', numeric: true, cell: (g) => <Meter used={g.branches} limit={g.branches_limit} /> },
                { key: 'staff', header: 'Staff', numeric: true, cell: (g) => <Meter used={g.staff} limit={g.staff_limit} /> },
                { key: 'checkins', header: 'Check-ins 30d', numeric: true, cell: (g) => g.checkins_30d.toLocaleString('en-IN') },
                { key: 'active', header: 'Last active', cell: (g) => <span className="text-xs">{when(g.last_active)}</span> },
                { key: 'status', header: 'Status', cell: (g) => <StatusPill s={g.status} /> },
              ]}
              cardBelow={(g) => (
                <Link href={`/hq/gyms/?gym=${g.id}`} className="block border-t border-sep p-3 text-sm">
                  <div className="flex justify-between"><b>{g.name}</b><StatusPill s={g.status} /></div>
                  <div className="text-xs text-mut">Members <Meter used={g.members} limit={g.members_limit} /> · {g.checkins_30d} check-ins</div>
                </Link>
              )} />
          </Card>
        </>
      )}</HqLoaded>
    </>
  );
}
