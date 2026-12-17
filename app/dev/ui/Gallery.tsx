'use client';

import { useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars, Donut } from '@/components/ui/Charts';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal, Sheet } from '@/components/ui/Overlay';
import { Segmented } from '@/components/ui/Segmented';
import { Stat } from '@/components/ui/Stat';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { SwitchRow } from '@/components/ui/Switch';
import { Table } from '@/components/ui/Table';
import { StatusTag, Tag } from '@/components/ui/Tag';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { ThemeSwitch } from '@/components/shell/ThemeSwitch';
import { formatINR } from '@/lib/money';
import type { MemberStatus } from '@/lib/status';

const MEMBERS: { id: string; name: string; no: string; plan: string; status: MemberStatus; due: number }[] = [
  { id: '1', name: 'Aparna R.', no: 'IT-1001', plan: 'Quarterly', status: 'active', due: 0 },
  { id: '2', name: 'Sneha Menon', no: 'IT-1002', plan: 'Monthly', status: 'expiring', due: 0 },
  { id: '3', name: 'Kiran Das', no: 'IT-1003', plan: 'Half-yearly', status: 'fee_due', due: 250000 },
  { id: '4', name: 'Joel Mathew', no: 'IT-1006', plan: 'Monthly', status: 'in_grace', due: 150000 },
  { id: '5', name: 'Rahul S.', no: 'IT-1008', plan: 'Monthly', status: 'inactive', due: 0 },
  { id: '6', name: 'Anjali V.', no: 'IT-1009', plan: 'Yearly', status: 'frozen', due: 0 },
];

function Demo() {
  const toast = useToast();
  const [seg, setSeg] = useState<'today' | 'week' | 'month'>('today');
  const [goal, setGoal] = useState<string | null>('fat');
  const [health, setHealth] = useState<string[]>(['knee']);
  const [sw, setSw] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState(false);

  return (
    <main className="mx-auto max-w-[960px] px-4 pt-[max(16px,env(safe-area-inset-top))] pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="bc text-[44px]">GymPulse UI kit</h1>
        <div className="w-[240px]"><ThemeSwitch app="site" gymDefault="auto" /></div>
      </div>

      <SectionLabel>Buttons</SectionLabel>
      <Card className="flex flex-wrap gap-2">
        <Button>Primary</Button>
        <Button variant="soft">Soft</Button>
        <Button variant="line">Line</Button>
        <Button variant="volt">Volt</Button>
        <Button variant="red">Red</Button>
        <Button variant="whatsapp">WhatsApp</Button>
        <Button size="sm">Small</Button>
        <Button disabled>Disabled</Button>
      </Card>

      <SectionLabel>Tags</SectionLabel>
      <Card className="flex flex-wrap gap-2">
        {(['green', 'orange', 'red', 'violet', 'sky', 'grey', 'lime'] as const).map((t) => <Tag key={t} tone={t}>{t}</Tag>)}
        {MEMBERS.map((m) => <StatusTag key={m.id} status={m.status} />)}
      </Card>

      <SectionLabel>Segmented, chips, switch</SectionLabel>
      <Card className="space-y-4">
        <Segmented ariaLabel="Period" value={seg} onChange={setSeg} options={[{ value: 'today', label: 'Today' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        <ChipGroup ariaLabel="Goal" value={goal} onChange={setGoal} options={[{ value: 'fat', label: 'Fat loss' }, { value: 'muscle', label: 'Muscle gain' }, { value: 'fit', label: 'Stay fit' }]} />
        <ChipGroup multi ariaLabel="Health" value={health} onChange={setHealth} options={[{ value: 'knee', label: 'Knee pain' }, { value: 'bp', label: 'BP' }, { value: 'back', label: 'Back pain' }, { value: 'none', label: 'None' }]} />
        <div className="-mx-4 border-t border-sep"><SwitchRow label="Fee reminders" note="3 days before and on the due date" checked={sw} onChange={setSw} /></div>
      </Card>

      <SectionLabel>Inputs</SectionLabel>
      <Card className="grid gap-3 sm:grid-cols-2">
        <Input label="Mobile number" inputMode="tel" placeholder="98470 00001" />
        <Input label="With error" defaultValue="12" error="That code doesn't match. Check with the front desk." />
        <Select label="Plan" options={[{ value: 'm', label: 'Monthly · ₹1,500' }, { value: 'q', label: 'Quarterly · ₹3,999' }]} />
        <DateInput label="Received on" defaultValue="2026-12-09" />
        <div className="sm:col-span-2"><Textarea label="Note" placeholder="Anything to add?" /></div>
      </Card>

      <SectionLabel>Avatars and stats</SectionLabel>
      <Card className="flex flex-wrap gap-3">{MEMBERS.map((m) => <Avatar key={m.id} name={m.name} />)}</Card>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Collected today" value={formatINR(1845000)} sub="12 payments" gradient="violet" />
        <Stat label="Check-ins" value="86" sub="On the floor: 23" gradient="peach" />
        <Stat label="Fees due" value="14" sub={formatINR(3250000)} gradient="pink" />
        <Stat label="New members" value="5" sub="This week" />
      </div>

      <SectionLabel>Charts</SectionLabel>
      <div className="grid gap-3 md:grid-cols-2">
        <Card><Bars label="Check-ins by hour" data={['5a', '6a', '7a', '8a', '9a', '4p', '5p', '6p', '7p', '8p'].map((l, i) => ({ label: l, value: [8, 22, 18, 9, 4, 6, 14, 26, 20, 10][i]!, highlight: l === '6p' }))} /></Card>
        <Card><Donut label="Collected by plan" centre={<span className="bc text-2xl">₹4.2L</span>} data={[{ label: 'Monthly', value: 48 }, { label: 'Quarterly', value: 31 }, { label: 'Yearly', value: 12 }, { label: 'PT', value: 9 }]} /></Card>
      </div>

      <SectionLabel>Table</SectionLabel>
      <Card pad={false} className="py-1">
        <Table
          caption="Members"
          rows={MEMBERS}
          rowKey={(m) => m.id}
          columns={[
            { key: 'n', header: 'Member', cell: (m) => <div className="flex items-center gap-2.5"><Avatar name={m.name} size={34} /><div><b>{m.name}</b><div className="text-xs text-mut">{m.no}</div></div></div> },
            { key: 'p', header: 'Plan', cell: (m) => m.plan },
            { key: 's', header: 'Status', cell: (m) => <StatusTag status={m.status} /> },
            { key: 'd', header: 'Due', numeric: true, cell: (m) => (m.due ? formatINR(m.due) : '—') },
          ]}
          cardBelow={(m) => <div className="flex items-center gap-3 px-4 py-3"><Avatar name={m.name} size={36} /><div className="grow"><b>{m.name}</b><div className="text-xs text-mut">{m.plan}</div></div><StatusTag status={m.status} /></div>}
        />
      </Card>

      <SectionLabel>Overlays and feedback</SectionLabel>
      <Card className="flex flex-wrap gap-2">
        <Button variant="soft" onClick={() => setSheet(true)}>Open sheet</Button>
        <Button variant="soft" onClick={() => setModal(true)}>Open modal</Button>
        <Button variant="soft" onClick={() => toast({ text: <>Payment received <b>₹3,999</b> · IT/26-27/000123</> })}>Show toast</Button>
        <Button variant="soft" onClick={() => toast({ text: 'New version ready', action: { label: 'Reload', onClick: () => {} } }, 0)}>Update toast</Button>
      </Card>

      <SectionLabel>States</SectionLabel>
      <div className="grid gap-3 md:grid-cols-3">
        <Card><EmptyState title="No requests" body="Code requests from members show up here." /></Card>
        <Card className="space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></Card>
        <Card><ErrorState message="Couldn't load members." onRetry={() => {}} /></Card>
      </div>
      <div className="hero mt-3 rounded-[26px] p-[18px]"><div className="bc text-[30px]">Hero card</div><div className="text-sm opacity-85">Used for the check-in card and membership card.</div></div>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Install the app">
        <p className="text-mut">Opens instantly · Works offline · Reminders</p>
        <Button block className="mt-4" onClick={() => setSheet(false)}>Close</Button>
      </Sheet>
      <Modal open={modal} onClose={() => setModal(false)} title="Add member">
        <Card className="space-y-3"><Input label="Name" /><Input label="Mobile" inputMode="tel" /></Card>
      </Modal>
    </main>
  );
}

export function Gallery() {
  return (
    <ToastProvider>
      <Demo />
    </ToastProvider>
  );
}
