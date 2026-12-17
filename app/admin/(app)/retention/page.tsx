'use client';

import { useState } from 'react';
import { withBase } from '@/lib/base-path';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { buttonClass } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { SwitchRow } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { ListSkeleton, portalActionError } from '@/components/portal/states';
import { branchArg } from '@/lib/portal/scope';
import { waLink } from '@/lib/portal/share';

type Kind = 'absent' | 'expiring' | 'grace' | 'inactive';
type Row = { id: string; name: string; no: string; phone: string; trainer: string | null; trainer_id: string | null; days: number; ends_on: string | null; action: string };
type Automations = { grace3: boolean; absent5: boolean; birthday: boolean; renew7: boolean; review: boolean };
type RetentionData = Record<Kind, Row[]> & { automations: Automations; can_edit: boolean; trainers: { id: string; name: string }[] };

const TABS: { value: Kind; label: string; empty: string }[] = [
  { value: 'absent', label: 'Absent 5+ days', empty: 'Everyone has been in recently.' },
  { value: 'expiring', label: 'Expiring this week', empty: 'No plans end this week.' },
  { value: 'grace', label: 'In grace', empty: 'Nobody is in grace.' },
  { value: 'inactive', label: 'Inactive this month', empty: 'Nobody went inactive this month.' },
];
const EMPTY_NEXT: Record<Kind, string> = {
  absent: 'Members show here after 5 days without a check-in. Check the other tabs for plans ending soon.',
  expiring: 'Members whose plan ends in the next 7 days show here, so you can remind them to renew.',
  grace: 'Members show here for a few days after their plan ends. The grace reminder below messages them for you.',
  inactive: 'Members whose grace ran out this month show here. A friendly call often brings them back.',
};
const AUTOMATIONS: { key: keyof Automations; label: string; note: string }[] = [
  { key: 'grace3', label: 'Grace reminder', note: 'Day 1 and day 3 after the plan ends' },
  { key: 'absent5', label: 'Absent 5 days', note: 'A nudge to the member and their trainer' },
  { key: 'birthday', label: 'Birthday wish', note: 'In the morning on their birthday' },
  { key: 'renew7', label: 'Renewal reminder', note: '7 days before the plan ends' },
  { key: 'review', label: 'Review request', note: 'On the 1st of every month' },
];

function detail(k: Kind, r: Row): string {
  if (k === 'absent') return `Not seen for ${r.days} days`;
  if (k === 'expiring') return r.days === 0 ? 'Plan ends today' : `Plan ends in ${r.days} day${r.days === 1 ? '' : 's'}`;
  if (k === 'grace') return `Plan ended ${r.days} day${r.days === 1 ? '' : 's'} ago`;
  return `Inactive · ended ${r.days} days ago`;
}

/**
 * Retention: members at risk by tab (call, WhatsApp, assign a trainer) and the automation switches.
 * States that can't happen here:
 * - No results: there is no search; the tabs and branch chips narrow the list and each tab explains when empty.
 * - Offline queueing: assigning a trainer and switching automations aren't saved for later. Call and WhatsApp
 *   links still work offline because they open the phone's own apps.
 */
export default function RetentionPage() {
  return <PageGate perm="members"><Retention /></PageGate>;
}

function Retention() {
  const { branch } = usePortal();
  const [tab, setTab] = useState<Kind>('absent');
  const q = usePortalRpc<RetentionData>('portal_retention', { p_branch: branchArg(branch) });
  return (
    <>
      <PageHeader eyebrow="Members" title="Retention" />
      <BranchChips />
      <Loaded q={q} home="/admin/" offlineNote="These lists are from that time. Call and WhatsApp still work; assigning a trainer or changing automations needs a connection."
        skeleton={<div className="grid gap-4 lg:grid-cols-[1fr_340px]"><div className="space-y-3"><Skeleton className="h-11 rounded-full" /><ListSkeleton rows={5} /></div><Skeleton className="h-72 rounded-2xl" /></div>}>{(d) => (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            <Segmented ariaLabel="At risk" value={tab} onChange={setTab} options={TABS.map((t) => ({ value: t.value, label: `${t.label} ${d[t.value].length}` }))} />
            {d[tab].length === 0 ? <Card><EmptyState title={TABS.find((t) => t.value === tab)!.empty} body={EMPTY_NEXT[tab]} /></Card> : (
              <ul aria-label={TABS.find((t) => t.value === tab)!.label} className="m-0 grid list-none gap-2 p-0">
                {d[tab].map((r) => <li key={r.id}><AtRisk kind={tab} r={r} trainers={d.trainers} onChanged={q.reload} /></li>)}
              </ul>
            )}
          </div>
          <Automations d={d} onChanged={q.reload} />
        </div>
      )}</Loaded>
    </>
  );
}

function AtRisk({ kind, r, trainers, onChanged }: { kind: Kind; r: Row; trainers: RetentionData['trainers']; onChanged: () => void }) {
  const { gymName } = usePortal();
  const toast = useToast();
  const assign = async (trainerId: string) => {
    if (!trainerId) return;
    const res = await callRpc('admin', 'assign_trainer', { p_member: r.id, p_trainer: trainerId });
    if (!res.ok && res.error === 'signed_out') return;
    toast({ text: res.ok ? doneText(`Assigned to ${trainers.find((t) => t.id === trainerId)?.name}.`, 'They see this member in the trainer app and can follow up.') : portalActionError(res.error, 'Assigning a trainer') });
    if (res.ok) onChanged();
  };
  const msg = kind === 'absent' ? `Hi ${r.name.split(' ')[0]}, we miss you at ${gymName}! See you this week?`
    : `Hi ${r.name.split(' ')[0]}, your ${gymName} membership ${kind === 'expiring' ? 'ends soon' : 'has ended'}. Renew at the desk to keep going.`;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
      <div className="min-w-0">
        <a className="font-bold" href={withBase(`/admin/members/?member=${r.id}`)}>{r.name}</a> <span className="text-sm text-mut">· {r.no}</span>
        <div className="text-sm">{detail(kind, r)} · <span className="text-mut">{r.action}</span></div>
        <div className="text-xs text-mut">{r.trainer ? `Trainer: ${r.trainer}` : 'No trainer'}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a className={buttonClass('soft', 'sm')} href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}>Call</a>
        <a className={buttonClass('whatsapp', 'sm')} href={waLink(r.phone, msg)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.name}`}>WhatsApp</a>
        <div className="w-44"><Select aria-label={`Assign ${r.name} to a trainer`} value="" onChange={(e) => assign(e.target.value)}
          options={[{ value: '', label: 'Assign to trainer…' }, ...trainers.map((t) => ({ value: t.id, label: t.name }))]} /></div>
      </div>
    </Card>
  );
}

function Automations({ d, onChanged }: { d: RetentionData; onChanged: () => void }) {
  const toast = useToast();
  const [a, setA] = useState(d.automations);
  const flip = async (k: keyof Automations, v: boolean) => {
    setA((x) => ({ ...x, [k]: v }));
    const r = await callRpc('admin', 'set_automations', { p: { [k]: v } });
    if (!r.ok) { setA((x) => ({ ...x, [k]: !v })); if (r.error !== 'signed_out') toast({ text: portalActionError(r.error, 'This switch') }); return; }
    const label = AUTOMATIONS.find((x) => x.key === k)!;
    toast({ text: v ? doneText(`${label.label} on.`, `Messages go out by themselves: ${label.note.toLowerCase()}.`) : doneText(`${label.label} off.`, 'No more of these messages go out until you switch it back on.') });
    onChanged();
  };
  return (
    <Card pad={false} className="order-first h-fit lg:order-none">
      <div className="px-3.5 pt-3.5"><SectionLabel>Automations</SectionLabel></div>
      <div className="divide-y divide-sep">
        {AUTOMATIONS.map((x) => <SwitchRow key={x.key} label={x.label} note={x.note} checked={!!a[x.key]} disabled={!d.can_edit} onChange={(v) => flip(x.key, v)} />)}
      </div>
      {!d.can_edit && <p className="px-3.5 pb-3.5 text-xs text-mut">Only the gym admin or someone with Settings access can change these. Ask them if one should be on or off.</p>}
    </Card>
  );
}
