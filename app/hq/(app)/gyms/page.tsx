'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/portal/Page';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { Table } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { AddGym } from '@/components/hq/gyms/AddGym';
import { GymDetail } from '@/components/hq/gyms/GymDetail';
import { Gated, HqLoaded, StatusPill, day, when } from '@/components/hq/ui';
import { useHqRpc } from '@/lib/hq/rpc';
import { formatINR } from '@/lib/money';

type Row = {
  id: string; gym_code: string; slug: string; name: string; city: string | null; status: string;
  owner: { name: string; phone: string; email: string | null } | null; plan: string | null; cycle: string | null;
  price_paise: number | null; paid_till: string | null; trial_ends_on: string | null; members: number; last_active: string | null;
};
type Filter = 'all' | 'trial' | 'active' | 'overdue' | 'read_only' | 'disabled';

export default function GymsPage() {
  return <Suspense><Gyms /></Suspense>;
}

function Gyms() {
  const id = useSearchParams().get('gym');
  return id ? <GymDetail key={id} id={id} /> : <GymList />;
}

/** Gyms (§2.3): search by name, city, code, address or gym admin; filter by status. */
function GymList() {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const list = useHqRpc<Row[]>('hq_gyms', { p_q: q.trim(), p_status: status });
  const open = (r: Row) => router.push(`/hq/gyms/?gym=${r.id}`);

  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Gyms" actions={<Gated perm="gyms.add" onClick={() => setAdding(true)}>Add gym</Gated>} />
      <Card className="space-y-3">
        <Input label="Search gyms" placeholder="Name, city, GP- code, address or gym admin" value={q} onChange={(e) => setQ(e.target.value)} />
        <Segmented ariaLabel="Status" value={status} onChange={setStatus} className="overflow-x-auto"
          options={[{ value: 'all', label: 'All' }, { value: 'trial', label: 'Trial' }, { value: 'active', label: 'Active' }, { value: 'overdue', label: 'Overdue' }, { value: 'read_only', label: 'Read-only' }, { value: 'disabled', label: 'Disabled' }]} />
      </Card>
      <HqLoaded q={list}>{(rows) => rows.length === 0 ? (
        <Card><p className="m-0 text-sm text-mut">No gyms match{q ? ` “${q}”` : ''}.</p></Card>
      ) : (
        <Card pad={false}>
          <Table<Row>
            caption="Gyms"
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={open}
            columns={[
              { key: 'code', header: 'ID', cell: (r) => <span className="font-mono text-xs">{r.gym_code}</span> },
              { key: 'name', header: 'Gym', cell: (r) => <><b>{r.name}</b><div className="text-xs text-mut">{r.city}</div></> },
              { key: 'admin', header: 'Gym admin', cell: (r) => r.owner ? <>{r.owner.name}<div className="text-xs text-mut">{r.owner.phone}</div></> : '—' },
              { key: 'plan', header: 'Plan', cell: (r) => r.plan ? `${r.plan} · ${r.cycle}` : '—' },
              { key: 'price', header: 'Price', numeric: true, cell: (r) => r.price_paise != null ? formatINR(r.price_paise) : '—' },
              { key: 'members', header: 'Members', numeric: true, cell: (r) => r.members.toLocaleString('en-IN') },
              { key: 'till', header: 'Paid till / trial', cell: (r) => r.trial_ends_on ? `Trial · ${day(r.trial_ends_on)}` : day(r.paid_till) },
              { key: 'active', header: 'Last active', cell: (r) => <span className="text-xs">{when(r.last_active)}</span> },
              { key: 'status', header: 'Status', cell: (r) => <StatusPill s={r.status} /> },
            ]}
            cardBelow={(r) => (
              <button type="button" onClick={() => open(r)} className="block w-full border-t border-sep p-3 text-left">
                <div className="flex items-center justify-between gap-2"><b>{r.name}</b><StatusPill s={r.status} /></div>
                <div className="text-xs text-mut">{r.gym_code} · {r.city} · {r.plan ?? '—'} · {r.members} members</div>
              </button>
            )}
          />
        </Card>
      )}</HqLoaded>
      <AddGym open={adding} onClose={() => setAdding(false)} onAdded={(code) => { setAdding(false); toast({ text: `Gym ${code} added. The gym admin has an email to set their password.` }); list.reload(); }} />
    </>
  );
}
