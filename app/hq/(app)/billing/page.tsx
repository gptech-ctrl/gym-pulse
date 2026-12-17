'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/portal/Page';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Segmented } from '@/components/ui/Segmented';
import { Switch, SwitchRow } from '@/components/ui/Switch';
import { Table } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { Gated, HqLoaded, StatusPill, day, downloadCsv } from '@/components/hq/ui';
import { FEATURE_KEYS, featureLabel } from '@/lib/portal/errors';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqRpc, useHqRpc } from '@/lib/hq/rpc';
import { useHq } from '@/components/hq/HqAuthGate';
import { formatINR, rupeesToPaise } from '@/lib/money';

type Tab = 'gyms' | 'invoices' | 'plans' | 'rules';

/** Billing (§2.4): subscriptions, invoices, plans and the billing rules. */
export default function BillingPage() {
  const [tab, setTab] = useState<Tab>('gyms');
  return (
    <>
      <PageHeader eyebrow="GymPulse HQ" title="Billing" />
      <Segmented ariaLabel="Billing view" value={tab} onChange={setTab}
        options={[{ value: 'gyms', label: 'Gyms' }, { value: 'invoices', label: 'Invoices' }, { value: 'plans', label: 'Plans' }, { value: 'rules', label: 'Rules' }]} />
      {tab === 'gyms' && <Subscriptions />}
      {tab === 'invoices' && <Invoices />}
      {tab === 'plans' && <Plans />}
      {tab === 'rules' && <Rules />}
    </>
  );
}

type Sub = { gym_id: string; gym_code: string; name: string; status: string; plan: string; cycle: string; price_paise: number; mrr_paise: number;
  trial_ends_on: string | null; paid_till: string | null; next_invoice_on: string | null; pending_plan: string | null; due_paise: number };

function Subscriptions() {
  const q = useHqRpc<Sub[]>('hq_subscriptions');
  return (
    <HqLoaded q={q}>{(rows) => (
      <Card pad={false}>
        <Table<Sub> caption="Subscriptions" rows={rows} rowKey={(r) => r.gym_id}
          columns={[
            { key: 'gym', header: 'Gym', cell: (r) => <Link href={`/hq/gyms/?gym=${r.gym_id}`} className="font-bold underline">{r.name}</Link> },
            { key: 'plan', header: 'Plan', cell: (r) => `${r.plan} · ${r.cycle}${r.pending_plan ? ` → ${r.pending_plan}` : ''}` },
            { key: 'mrr', header: 'MRR', numeric: true, cell: (r) => formatINR(r.mrr_paise) },
            { key: 'till', header: 'Paid till', cell: (r) => r.trial_ends_on ? `Trial · ${day(r.trial_ends_on)}` : day(r.paid_till) },
            { key: 'next', header: 'Next invoice', cell: (r) => day(r.next_invoice_on) },
            { key: 'due', header: 'Due', numeric: true, cell: (r) => r.due_paise ? formatINR(r.due_paise) : '—' },
            { key: 'status', header: 'Status', cell: (r) => <StatusPill s={r.status} /> },
          ]}
          cardBelow={(r) => (
            <Link href={`/hq/gyms/?gym=${r.gym_id}`} className="block border-t border-sep p-3">
              <div className="flex justify-between"><b>{r.name}</b><StatusPill s={r.status} /></div>
              <div className="text-xs text-mut">{r.plan} · {r.cycle} · MRR {formatINR(r.mrr_paise)}{r.due_paise ? ` · due ${formatINR(r.due_paise)}` : ''}</div>
            </Link>
          )} />
      </Card>
    )}</HqLoaded>
  );
}

type Inv = { id: string; invoice_no: string; gym: string; gym_code: string; issued_on: string; due_on: string; amount_paise: number; gst_paise: number;
  status: string; paid_on: string | null; plan: string | null; paid_by: string | null; owner_email: string | null; owner_phone: string | null };

function Invoices() {
  const toast = useToast();
  const [status, setStatus] = useState('all');
  const [err, setErr] = useState<string | null>(null);
  const q = useHqRpc<Inv[]>('hq_invoices', { p_status: status });
  async function act(fn: string, i: Inv, done: string) {
    setErr(null);
    const r = await hqRpc<{ email?: string; phone?: string }>(fn, { p_invoice: i.id });
    if (!r.ok) { setErr(r.error); return; }
    if (fn === 'hq_send_reminder' && r.data?.email) {
      const body = `Invoice ${i.invoice_no} for ${formatINR(i.amount_paise + i.gst_paise)} is due on ${day(i.due_on)}. Please pay to keep ${i.gym} running.`;
      window.open(`mailto:${r.data.email}?subject=${encodeURIComponent(`GymPulse invoice ${i.invoice_no}`)}&body=${encodeURIComponent(body)}`);
    }
    toast({ text: done });
    q.reload();
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented ariaLabel="Invoice status" value={status} onChange={setStatus}
          options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'overdue', label: 'Overdue' }, { value: 'paid', label: 'Paid' }, { value: 'written_off', label: 'Written off' }]} />
        {q.data && (
          <Gated perm="gyms.view" size="sm" variant="line" onClick={() => downloadCsv(`gympulse-invoices-${status}.csv`,
            ['Invoice', 'Gym', 'Gym ID', 'Plan', 'Issued', 'Due', 'Amount (₹)', 'GST (₹)', 'Status', 'Paid on', 'Paid by'],
            q.data!.map((i) => [i.invoice_no, i.gym, i.gym_code, i.plan, i.issued_on, i.due_on, (i.amount_paise / 100).toFixed(2), (i.gst_paise / 100).toFixed(2), i.status, i.paid_on, i.paid_by]))}>
            Export CSV
          </Gated>
        )}
      </div>
      {err && <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(err)}</p>}
      <HqLoaded q={q}>{(rows) => rows.length === 0 ? <Card><p className="m-0 text-sm text-mut">No invoices.</p></Card> : (
        <Card>
          <ul aria-label="Invoices" className="m-0 list-none divide-y divide-sep p-0 text-sm">
            {rows.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{i.invoice_no}</b> · {i.gym} · {i.plan ?? '—'}<div className="text-xs text-mut">Issued {day(i.issued_on)} · due {day(i.due_on)}{i.paid_on ? ` · paid ${day(i.paid_on)} (${i.paid_by ?? ''})` : ''}</div></span>
                <span className="flex flex-wrap items-center gap-2">
                  {formatINR(i.amount_paise + i.gst_paise)} <StatusPill s={i.status} />
                  {(i.status === 'open' || i.status === 'overdue') && <>
                    <Gated perm="billing" size="sm" variant="soft" onClick={() => act('hq_send_reminder', i, 'Reminder logged')}>Send reminder</Gated>
                    <Gated perm="billing" size="sm" variant="line" onClick={() => { if (confirm(`Write off ${i.invoice_no}?`)) void act('hq_write_off', i, 'Invoice written off'); }}>Write off</Gated>
                  </>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}</HqLoaded>
    </>
  );
}

type Plan = { id: string; name: string; monthly_paise: number; yearly_paise: number; max_branches: number; max_members: number; max_staff: number;
  features: Record<string, boolean>; description: string | null; trial_days: number; on_sale: boolean; gyms: number; used: boolean };
type Draft = { id?: string; name: string; monthly: string; yearly: string; max_branches: string; max_members: string; max_staff: string; trial_days: string;
  description: string; features: Record<string, boolean> };
const blank: Draft = { name: '', monthly: '', yearly: '', max_branches: '1', max_members: '300', max_staff: '5', trial_days: '14', description: '', features: {} };

function Plans() {
  const toast = useToast();
  const q = useHqRpc<Plan[]>('hq_plans');
  const { can } = useHq();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(fn: string, args: Record<string, unknown>, done: string) {
    setErr(null);
    setBusy(true);
    const r = await hqRpc(fn, args);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return false; }
    toast({ text: done });
    q.reload();
    return true;
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    let mo = 0, yr = 0;
    try { mo = rupeesToPaise(draft.monthly); yr = rupeesToPaise(draft.yearly); } catch { setErr('bad_plan'); return; }
    const ok = await call('hq_save_plan', { p: { id: draft.id ?? null, name: draft.name, monthly_paise: mo, yearly_paise: yr,
      max_branches: Number(draft.max_branches), max_members: Number(draft.max_members), max_staff: Number(draft.max_staff),
      trial_days: Number(draft.trial_days), description: draft.description, features: draft.features } }, 'Plan saved');
    if (ok) setDraft(null);
  }
  const edit = (p: Plan): Draft => ({ id: p.id, name: p.name, monthly: String(p.monthly_paise / 100), yearly: String(p.yearly_paise / 100),
    max_branches: String(p.max_branches), max_members: String(p.max_members), max_staff: String(p.max_staff), trial_days: String(p.trial_days),
    description: p.description ?? '', features: p.features });

  return (
    <>
      <div><Gated perm="plans" onClick={() => { setErr(null); setDraft(blank); }}>Add plan</Gated></div>
      {err && !draft && <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(err)}</p>}
      <HqLoaded q={q}>{(plans) => (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => (
            <Card key={p.id} className="space-y-2" aria-label={`Plan ${p.name}`}>
              <div className="flex items-center justify-between"><h3 className="m-0 text-lg font-extrabold">{p.name}</h3>
                <Switch label={`${p.name} on sale`} checked={p.on_sale} disabled={busy || !can('plans')}
                  onChange={(v) => void call('hq_set_plan_on_sale', { p_plan: p.id, p_on: v }, v ? `${p.name} is on sale` : `${p.name} hidden from new gyms`)} />
              </div>
              <p className="m-0 text-sm">{formatINR(p.monthly_paise)} / month · {formatINR(p.yearly_paise)} / year</p>
              <p className="m-0 text-xs text-mut">{p.max_branches} branches · {p.max_members.toLocaleString('en-IN')} members · {p.max_staff} staff · {p.trial_days}-day trial · {p.gyms} gyms</p>
              <p className="m-0 text-xs text-mut">{FEATURE_KEYS.filter((k) => p.features[k]).map(featureLabel).join(' · ') || 'No extra features'}</p>
              <div className="flex gap-2">
                <Gated perm="plans" size="sm" variant="soft" onClick={() => { setErr(null); setDraft(edit(p)); }}>Edit</Gated>
                <Gated perm="plans" size="sm" variant="line" disabled={p.used || p.gyms > 0}
                  title={p.used || p.gyms > 0 ? 'Plans that gyms have used can only be hidden' : undefined}
                  onClick={() => { if (confirm(`Delete ${p.name}?`)) void call('hq_delete_plan', { p_plan: p.id }, 'Plan deleted'); }}>Delete</Gated>
              </div>
            </Card>
          ))}
        </div>
      )}</HqLoaded>
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit plan' : 'Add plan'} wide>
        {draft && (
          <form onSubmit={save} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Plan name" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <Input label="Free trial days" inputMode="numeric" value={draft.trial_days} onChange={(e) => setDraft({ ...draft, trial_days: e.target.value })} />
              <Input label="Monthly price (₹)" inputMode="decimal" required value={draft.monthly} onChange={(e) => setDraft({ ...draft, monthly: e.target.value })} />
              <Input label="Yearly price (₹)" inputMode="decimal" required value={draft.yearly} onChange={(e) => setDraft({ ...draft, yearly: e.target.value })} />
              <Input label="Max branches" inputMode="numeric" value={draft.max_branches} onChange={(e) => setDraft({ ...draft, max_branches: e.target.value })} />
              <Input label="Max members" inputMode="numeric" value={draft.max_members} onChange={(e) => setDraft({ ...draft, max_members: e.target.value })} />
              <Input label="Max staff" inputMode="numeric" value={draft.max_staff} onChange={(e) => setDraft({ ...draft, max_staff: e.target.value })} />
            </div>
            <Textarea label="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            <div className="grid gap-1 sm:grid-cols-2">
              {FEATURE_KEYS.map((k) => <SwitchRow key={k} label={featureLabel(k)} checked={!!draft.features[k]} onChange={(v) => setDraft({ ...draft, features: { ...draft.features, [k]: v } })} />)}
            </div>
            {draft.id && <p className="m-0 text-xs text-mut">Gyms already on this plan keep their price until their next renewal.</p>}
            {err && <p role="alert" className="m-0 text-sm font-semibold text-red">{hqErrorCopy(err)}</p>}
            <div className="flex justify-end gap-2"><Gated perm="plans" variant="line" onClick={() => setDraft(null)}>Cancel</Gated><Gated perm="plans" type="submit" disabled={busy}>Save plan</Gated></div>
          </form>
        )}
      </Modal>
    </>
  );
}

type Settings = { trial_days: number; member_grace_days: number; read_only_after: number; disable_after: number; reminders: boolean; enforce_dry_run: boolean; gstin: string | null; invoice_prefix: string };

/** Rules: when overdue gyms turn read-only and then disabled. Edited in Settings by a super admin. */
function Rules() {
  const q = useHqRpc<Settings>('hq_settings');
  const { can } = useHq();
  return (
    <HqLoaded q={q}>{(s) => (
      <Card className="space-y-2">
        <SectionLabel>Billing rules</SectionLabel>
        <ul className="m-0 list-disc space-y-1 pl-5 text-sm">
          <li>New gyms get a {s.trial_days}-day free trial.</li>
          <li>An unpaid invoice makes the gym <b>overdue</b> on its due date; reminders are {s.reminders ? 'on' : 'off'}.</li>
          <li>After {s.read_only_after} days overdue the gym becomes <b>read-only</b>; after {s.disable_after} days it is <b>disabled</b>.</li>
          <li>Members keep {s.member_grace_days} days of grace on their own memberships.</li>
          <li>Invoices are numbered {s.invoice_prefix}0001…; GST is {s.gstin ? `added (GSTIN ${s.gstin})` : 'not added (no GSTIN set)'}.</li>
          {s.enforce_dry_run && <li><b>Trial run:</b> the nightly job reports what it would change but changes nothing.</li>}
        </ul>
        {can('plans') && <Link href="/hq/settings/" className="text-sm font-bold underline">Change in Settings</Link>}
      </Card>
    )}</HqLoaded>
  );
}
