'use client';

import { useState } from 'react';
import { useHydrated } from '@/lib/use-hydrated';
import { siteOrigin, withBase } from '@/lib/base-path';
import Link from 'next/link';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { CopyLink } from '@/components/pwa/CopyLink';
import { ShareButton } from '@/components/pwa/ShareButton';
import { env } from '@/lib/env';
import { gymAppLinks, type GymAppLink } from '@/lib/portal/share';
import { useHq } from '@/components/hq/HqAuthGate';
import { Gated, HqLoaded, StatusPill, day, when } from '@/components/hq/ui';
import { featureLabel } from '@/lib/portal/errors';
import { hqErrorCopy } from '@/lib/hq/copy';
import { hqRpc, useHqRpc } from '@/lib/hq/rpc';
import { formatINR, rupeesToPaise } from '@/lib/money';
import { supabaseHq } from '@/lib/supabase/client';

type Usage = { used: number; limit: number };
export type HqGym = {
  id: string; gym_code: string; slug: string; name: string; city: string | null; status: string; status_reason: string | null;
  note: string | null; customer_since: string; owner: { name: string; phone: string; email: string | null } | null;
  subscription: { plan_id: string; plan: string; cycle: string; price_paise: number; mrr_paise: number; trial_ends_on: string | null;
    paid_till: string | null; next_invoice_on: string | null; pending_plan: string | null; pending_cycle: string | null };
  usage: { members: Usage; branches: Usage; staff: Usage };
  features: Record<string, boolean>; feature_overrides: Record<string, boolean>; plan_features: Record<string, boolean>;
  last_active: string | null;
  invoices: { id: string; invoice_no: string; issued_on: string; due_on: string; amount_paise: number; gst_paise: number; status: string }[];
};
type Plan = { id: string; name: string; on_sale: boolean };
const GYM_FEATURES = ['events', 'diet', 'leads', 'multi_branch', 'scheduled_reports'];
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** One gym (§2.3): status, subscription, usage, features, note, support tools. Every change is audited by the database. */
export function GymDetail({ id }: { id: string }) {
  const q = useHqRpc<HqGym>('hq_gym', { p_gym: id });
  return (
    <>
      <Link href="/hq/gyms/" className="text-sm font-bold underline">← All gyms</Link>
      <HqLoaded q={q}>{(g) => <Detail g={g} reload={q.reload} />}</HqLoaded>
    </>
  );
}

function Detail({ g, reload }: { g: HqGym; reload: () => void }) {
  const toast = useToast();
  const { can } = useHq();
  const plans = useHqRpc<Plan[]>('hq_plans');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('7');
  const [plan, setPlan] = useState(g.subscription.plan_id);
  const [cycle, setCycle] = useState(g.subscription.cycle);
  const [pay, setPay] = useState({ amount: '', method: 'upi', reference: '', on: today() });
  const [feats, setFeats] = useState<Record<string, boolean>>(g.features);
  const [note, setNote] = useState(g.note ?? '');

  async function run(fn: string, args: Record<string, unknown>, done: string, after?: () => void) {
    setBusy(true);
    setErr(null);
    const r = await hqRpc(fn, args);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return false; }
    toast({ text: done });
    after?.();
    reload();
    return true;
  }

  async function viewAsSupport() {
    const r = await hqRpc<{ slug: string }>('hq_start_support', { p_gym: g.id });
    if (!r.ok) { setErr(r.error); return; }
    // A different app (the gym admin portal): a full page load, same tab, so the support flag in sessionStorage carries over.
    location.assign(new URL(withBase(`/admin/?gym=${encodeURIComponent(r.data.slug)}&support=1`), location.origin).href);
  }

  async function resetPassword() {
    const r = await hqRpc<{ email: string; slug: string }>('hq_reset_owner_password', { p_gym: g.id });
    if (!r.ok) { setErr(r.error); return; }
    const { error } = await supabaseHq().auth.resetPasswordForEmail(r.data.email, {
      redirectTo: `${location.origin}${withBase(`/admin/reset/?gym=${encodeURIComponent(r.data.slug)}`)}`,
    });
    if (error) { setErr('server'); return; }
    toast({ text: `Reset link sent to ${r.data.email}` });
  }

  const s = g.subscription;
  const onSale = (plans.data ?? []).filter((p) => p.on_sale || p.id === s.plan_id);
  const featsChanged = GYM_FEATURES.some((k) => !!feats[k] !== !!g.features[k]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 text-xl font-extrabold">{g.name}</h2>
        <span className="text-sm text-mut">{g.gym_code} · {g.city ?? '—'} · {g.slug}</span>
        <StatusPill s={g.status} />
      </div>
      {g.status_reason && <p className="m-0 text-sm text-mut">Reason: {g.status_reason}</p>}
      {err && <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(err)}</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        <GymLinks slug={g.slug} name={g.name} />

        <Card className="space-y-2">
          <SectionLabel>Gym admin</SectionLabel>
          <p className="m-0 text-sm">{g.owner ? <>{g.owner.name} · {g.owner.phone}{g.owner.email ? ` · ${g.owner.email}` : ''}</> : '—'}</p>
          <p className="m-0 text-xs text-mut">Customer since {day(g.customer_since.slice(0, 10))} · last active {when(g.last_active)}</p>
          <div className="flex flex-wrap gap-2">
            <Gated perm="support" size="sm" variant="soft" onClick={viewAsSupport}>View as support</Gated>
            <Gated perm="support" size="sm" variant="line" onClick={resetPassword} disabled={!g.owner?.email}>Reset gym admin password</Gated>
          </div>
        </Card>

        <Card className="space-y-2">
          <SectionLabel>Status</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {g.status !== 'disabled' && <Gated perm="gyms.status" size="sm" variant="red" disabled={busy} onClick={() => setDisableOpen(true)}>Disable gym</Gated>}
            {g.status !== 'read_only' && g.status !== 'disabled' && (
              <Gated perm="gyms.status" size="sm" variant="line" disabled={busy} onClick={() => run('hq_set_gym_status', { p_gym: g.id, p_status: 'read_only', p_reason: 'Set by GymPulse' }, 'Gym is now read-only')}>Make read-only</Gated>
            )}
            {g.status !== 'active' && g.status !== 'trial' && (
              <Gated perm="gyms.status" size="sm" disabled={busy} onClick={() => run('hq_set_gym_status', { p_gym: g.id, p_status: 'active', p_reason: null }, 'Gym enabled')}>Enable gym</Gated>
            )}
          </div>
        </Card>

        <Card className="space-y-2">
          <SectionLabel>Subscription</SectionLabel>
          <p className="m-0 text-sm"><b>{s.plan} · {s.cycle}</b> · {formatINR(s.price_paise)} · MRR {formatINR(s.mrr_paise)}</p>
          <p className="m-0 text-xs text-mut">
            {s.trial_ends_on ? `Trial ends ${day(s.trial_ends_on)} · ` : ''}Paid till {day(s.paid_till)} · next invoice {day(s.next_invoice_on)}
            {s.pending_plan ? ` · changes to ${s.pending_plan} · ${s.pending_cycle} at next invoice` : ''}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Select label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} options={onSale.map((p) => ({ value: p.id, label: p.name }))} />
            <Select label="Cycle" value={cycle} onChange={(e) => setCycle(e.target.value)} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
            <Gated perm="billing" size="sm" disabled={busy || (plan === s.plan_id && cycle === s.cycle)} onClick={() => run('hq_change_plan', { p_gym: g.id, p_plan: plan, p_cycle: cycle }, 'Plan changed')}>Change plan</Gated>
          </div>
          {g.status === 'trial' && (
            <div className="flex items-end gap-2">
              <Input label="Extra trial days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className="w-28" />
              <Gated perm="billing" size="sm" variant="soft" disabled={busy} onClick={() => run('hq_extend_trial', { p_gym: g.id, p_days: Number(days) }, 'Trial extended')}>Extend trial</Gated>
            </div>
          )}
        </Card>

        <Card className="space-y-2">
          <SectionLabel>Record payment</SectionLabel>
          <form
            className="grid gap-2 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              let paise = 0;
              try { paise = rupeesToPaise(pay.amount); } catch { setErr('bad_amount'); return; }
              void run('hq_record_payment', { p_gym: g.id, p_amount_paise: paise, p_method: pay.method, p_reference: pay.reference, p_received_on: pay.on },
                'Payment recorded', () => setPay({ amount: '', method: 'upi', reference: '', on: today() }));
            }}
          >
            <Input label="Amount (₹)" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            <Select label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}
              options={[{ value: 'upi', label: 'UPI' }, { value: 'bank', label: 'Bank transfer' }, { value: 'cheque', label: 'Cheque' }, { value: 'cash', label: 'Cash' }, { value: 'online', label: 'Online' }]} />
            <Input label="Reference" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
            <Input label="Received on" type="date" max={today()} value={pay.on} onChange={(e) => setPay({ ...pay, on: e.target.value })} />
            <div className="sm:col-span-2"><Gated perm="billing" type="submit" size="sm" disabled={busy || !pay.amount}>Record payment</Gated></div>
          </form>
        </Card>

        <Card className="space-y-2">
          <SectionLabel>Usage</SectionLabel>
          <ul className="m-0 list-none space-y-1 p-0 text-sm">
            {(['members', 'branches', 'staff'] as const).map((k) => (
              <li key={k} className="flex justify-between"><span className="capitalize">{k}</span><span>{g.usage[k].used.toLocaleString('en-IN')} / {g.usage[k].limit.toLocaleString('en-IN')}</span></li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-2">
          <SectionLabel>Features</SectionLabel>
          <p className="m-0 text-xs text-mut">Switches here override the plan for this gym only.</p>
          {GYM_FEATURES.map((k) => (
            <div key={k} className="flex items-center justify-between text-sm">
              <span>{featureLabel(k)}{k in g.feature_overrides ? ' · override' : ''}</span>
              <Switch label={featureLabel(k)} checked={!!feats[k]} disabled={!can('plans')} onChange={(v) => setFeats({ ...feats, [k]: v })} />
            </div>
          ))}
          <Gated perm="plans" size="sm" disabled={busy || !featsChanged}
            onClick={() => {
              const over = Object.fromEntries(GYM_FEATURES.filter((k) => !!feats[k] !== !!g.plan_features?.[k]).map((k) => [k, !!feats[k]]));
              void run('hq_set_features', { p_gym: g.id, p_features: over }, 'Features saved');
            }}>Save features</Gated>
        </Card>

        <Card className="space-y-2 lg:col-span-2">
          <SectionLabel>Internal note</SectionLabel>
          <Textarea label="Note (only HQ sees this)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
          <Gated perm="support" any={['billing']} size="sm" variant="soft" disabled={busy || note === (g.note ?? '')} onClick={() => run('hq_set_note', { p_gym: g.id, p_note: note }, 'Note saved')}>Save note</Gated>
        </Card>

        <Card className="space-y-2 lg:col-span-2">
          <SectionLabel>Invoices</SectionLabel>
          {g.invoices.length === 0 ? <p className="m-0 text-sm text-mut">No invoices yet.</p> : (
            <ul className="m-0 list-none divide-y divide-sep p-0 text-sm">
              {g.invoices.map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span><b>{i.invoice_no}</b> · issued {day(i.issued_on)} · due {day(i.due_on)}</span>
                  <span className="flex items-center gap-2">{formatINR(i.amount_paise + i.gst_paise)} <StatusPill s={i.status} /></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={disableOpen} onClose={() => setDisableOpen(false)} title={`Disable ${g.name}?`}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('hq_set_gym_status', { p_gym: g.id, p_status: 'disabled', p_reason: reason }, 'Gym disabled')) { setDisableOpen(false); setReason(''); }
          }}
        >
          <p className="m-0 text-sm text-mut">Members, trainers and staff see “App paused” until the gym is enabled. Data is kept.</p>
          <Input label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
          <Gated perm="gyms.status" type="submit" variant="red" disabled={busy || !reason.trim()}>Disable gym</Gated>
        </form>
      </Modal>
    </div>
  );
}

/** The gym's app links, to send to the gym: copy, or share (WhatsApp, mail… through the phone's share sheet). */
function GymLinks({ slug, name }: { slug: string; name: string }) {
  // Only in the browser: the shared-site address comes from this page's own address.
  const hydrated = useHydrated();
  const links: GymAppLink[] = hydrated ? gymAppLinks(slug, { staticSite: env.staticSite, rootDomain: env.rootDomain, site: siteOrigin() }) : [];
  return (
    <Card className="space-y-3 lg:col-span-2" role="region" aria-label="Gym links">
      <SectionLabel>Gym links</SectionLabel>
      {links.map((l) => (
        <div key={l.key} role="group" aria-label={l.label} className="space-y-1.5">
          <div className="text-sm font-bold">{l.label}</div>
          <div className="break-all rounded-xl bg-tile px-3 py-2 font-mono text-[13px]" data-testid="gym-app-link">{l.url}</div>
          <div className="flex flex-wrap gap-2">
            <CopyLink url={l.url} />
            <ShareButton title={`${name} · ${l.label}`} text={`${name} ${l.label.toLowerCase()}: open this link on your phone.`} url={l.url} />
          </div>
        </div>
      ))}
    </Card>
  );
}
