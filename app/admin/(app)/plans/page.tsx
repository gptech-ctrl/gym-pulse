'use client';

import { useState } from 'react';
import { Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Switch } from '@/components/ui/Switch';
import { Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { EmptyState, doneText } from '@/components/ui/States';
import { CardsSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { formatINR, parseRupees } from '@/lib/money';
import { cn } from '@/lib/cn';

type Kind = 'membership' | 'pt' | 'addon';
type Plan = { id: string; name: string; kind: Kind; price_paise: number; duration_months: number | null; sessions: number | null; per_month: boolean; active: boolean; members: number };
type Offer = { id: string; name: string; description: string | null; kind: 'percent' | 'flat' | 'free_days'; value: number; active: boolean };
type Data = { plans: Plan[]; offers: Offer[] };

const KINDS: { kind: Kind; title: string }[] = [{ kind: 'membership', title: 'Memberships' }, { kind: 'pt', title: 'Personal training' }, { kind: 'addon', title: 'Add-ons' }];
const offerValue = (o: Pick<Offer, 'kind' | 'value'>) => (o.kind === 'percent' ? `${o.value}% off` : o.kind === 'flat' ? `${formatINR(o.value)} off` : `${o.value} free days`);
const planLength = (p: Plan) => (p.kind === 'membership' ? `${p.duration_months} month${p.duration_months === 1 ? '' : 's'}` : p.kind === 'pt' ? `${p.sessions} sessions` : p.per_month ? 'per month' : 'one time');

/**
 * Plans & offers: plans grouped by kind, offers below; add and edit in dialogs.
 * States that can't happen here:
 * - No results: there is no search; a gym has a short list of plans.
 * - Offline queueing: prices change what members are charged, so changes aren't saved for later.
 * Empty can happen per group (a gym with no PT plans yet), so each group and the offers list explain it.
 */
export default function PlansPage() {
  return <PageGate perm="settings"><Plans /></PageGate>;
}

function Plans() {
  const q = usePortalRpc<Data>('portal_plans');
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<Plan> | null>(null);
  const [offer, setOffer] = useState(false);
  /** Saves; returns null when it worked, else the error code (forms show it under a field, toggles toast it). */
  const save = async (fn: string, p: Record<string, unknown>, ok: React.ReactNode, toastErrors = true): Promise<string | null> => {
    const r = await callRpc('admin', fn, { p });
    if (r.ok) { toast({ text: ok }); q.reload(); return null; }
    if (toastErrors && r.error !== 'signed_out') toast({ text: portalActionError(r.error, 'This change') });
    return r.error;
  };
  return (
    <>
      <PageHeader eyebrow="Business" title="Plans & offers" actions={<Button size="sm" onClick={() => setEdit({ kind: 'membership' })}>Add plan</Button>} />
      <Loaded q={q} skeleton={<CardsSkeleton cards={4} lines={3} />} home="/admin/"
        offlineNote="Prices shown are from that time. Changing plans or offers needs a connection.">{(d) => (
        <>
          {KINDS.map(({ kind, title }) => (
            <Card key={kind} className="space-y-1">
              <SectionLabel>{title}</SectionLabel>
              {!d.plans.some((p) => p.kind === kind) && (
                <p className="m-0 py-2 text-sm text-mut">No {title.toLowerCase()} plans yet. Use <b>Add plan</b> above and pick this kind to sell one.</p>
              )}
              <ul aria-label={title} className="m-0 list-none divide-y divide-sep p-0">
                {d.plans.filter((p) => p.kind === kind).map((p) => (
                  <li key={p.id} className={cn('flex flex-wrap items-center justify-between gap-2 py-2.5', !p.active && 'text-mut')}>
                    <span><b>{p.name}</b> <span className="text-sm text-mut">· {planLength(p)} · {p.members} active</span>{!p.active && <> <Tag tone="grey">Hidden</Tag></>}</span>
                    <span className="flex items-center gap-3">
                      <b data-testid={`price-${p.name}`}>{formatINR(p.price_paise)}</b>
                      <Button size="sm" variant="line" onClick={() => setEdit(p)}>Edit</Button>
                      <Switch label={`Show ${p.name}`} checked={p.active} onChange={(v) => save('upsert_plan', { id: p.id, active: v }, v ? doneText('Shown.', 'Staff can pick it when collecting fees.') : doneText('Hidden.', 'Members already on it keep it; it just can’t be sold now.'))} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          <Card className="space-y-1">
            <div className="flex items-center justify-between"><SectionLabel>Offers</SectionLabel><Button size="sm" variant="line" onClick={() => setOffer(true)}>Add offer</Button></div>
            {d.offers.length === 0 && (
              <EmptyState title="No offers yet" body="Offers are discounts staff can apply while collecting a fee, like 10% off for Diwali."
                action={<Button size="sm" variant="line" onClick={() => setOffer(true)}>Add your first offer</Button>} />
            )}
            <ul aria-label="Offers" className="m-0 list-none divide-y divide-sep p-0">
              {d.offers.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span><b>{o.name}</b> <span className="text-sm text-mut">· {offerValue(o)}{o.description ? ` · ${o.description}` : ''}</span></span>
                  <Switch label={o.name} checked={o.active} onChange={(v) => save('set_offer', { id: o.id, active: v }, v ? doneText('Offer on.', 'It appears on the Collect page.') : doneText('Offer off.', 'It can’t be applied to new payments.'))} />
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}</Loaded>
      {edit && <PlanForm plan={edit} onClose={() => setEdit(null)} onSave={async (p) => {
        const e = await save('upsert_plan', p, edit.id ? doneText('Saved.', 'New prices apply to the next payment; past receipts don’t change.') : doneText('Plan added.', 'Staff can pick it on the Collect page now.'), false);
        if (!e) setEdit(null);
        return e;
      }} />}
      {offer && <OfferForm onClose={() => setOffer(false)} onSave={async (p) => {
        const e = await save('set_offer', p, doneText('Offer added.', 'Staff can apply it on the Collect page.'), false);
        if (!e) setOffer(false);
        return e;
      }} />}
    </>
  );
}

function PlanForm({ plan, onClose, onSave }: { plan: Partial<Plan>; onClose: () => void; onSave: (p: Record<string, unknown>) => Promise<string | null> }) {
  const [kind, setKind] = useState<Kind>(plan.kind ?? 'membership');
  const [name, setName] = useState(plan.name ?? '');
  const [price, setPrice] = useState(plan.price_paise !== undefined ? String(plan.price_paise / 100) : '');
  const [months, setMonths] = useState(String(plan.duration_months ?? 1));
  const [sessions, setSessions] = useState(String(plan.sessions ?? 12));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'price' | 'months' | 'sessions'>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    fe.clear(); setErr(null);
    const paise = parseRupees(price);
    let bad = false;
    if (name.trim().length < 2) { fe.set('name', 'Give the plan a name of at least 2 letters, like “3 months”.'); bad = true; }
    if (!Number.isFinite(paise) || paise < 0) { fe.set('price', 'Enter a price in rupees, like 1500. Use 0 for a free plan.'); bad = true; }
    if (kind === 'membership' && !(Number.isInteger(Number(months)) && Number(months) >= 1 && Number(months) <= 36)) { fe.set('months', 'Enter a whole number of months from 1 to 36.'); bad = true; }
    if (kind === 'pt' && !(Number.isInteger(Number(sessions)) && Number(sessions) >= 1)) { fe.set('sessions', 'Enter how many sessions, like 12.'); bad = true; }
    if (bad) return;
    setBusy(true);
    const code = await onSave({ ...(plan.id ? { id: plan.id } : {}), name: name.trim(), kind, price_paise: paise,
      duration_months: kind === 'membership' ? Number(months) : null, sessions: kind === 'pt' ? Number(sessions) : null });
    setBusy(false);
    if (!code || code === 'signed_out') return;
    if (!fe.fromServer(code, { bad_price: 'price', bad_months: 'months', bad_sessions: 'sessions' })) setErr(portalActionError(code, 'This plan'));
  };
  return (
    <Modal open onClose={onClose} title={plan.id ? `Edit ${plan.name}` : 'Add plan'}>
      <form onSubmit={submit} className="space-y-3">
        {!plan.id && <Select label="Kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} options={[{ value: 'membership', label: 'Membership' }, { value: 'pt', label: 'Personal training' }, { value: 'addon', label: 'Add-on' }]} />}
        <Input label="Name" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} />
        <Input label="Price (₹)" name="price" inputMode="decimal" value={price} error={fe.errors.price} onChange={(e) => { setPrice(e.target.value); fe.set('price', undefined); }} />
        {kind === 'membership' && <Input label="Months" name="months" inputMode="numeric" value={months} error={fe.errors.months} onChange={(e) => { setMonths(e.target.value); fe.set('months', undefined); }} />}
        {kind === 'pt' && <Input label="Sessions" name="sessions" inputMode="numeric" value={sessions} error={fe.errors.sessions} onChange={(e) => { setSessions(e.target.value); fe.set('sessions', undefined); }} />}
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></div>
      </form>
    </Modal>
  );
}

function OfferForm({ onClose, onSave }: { onClose: () => void; onSave: (p: Record<string, unknown>) => Promise<string | null> }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Offer['kind']>('percent');
  const [value, setValue] = useState('10');
  const [description, setDescription] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'name' | 'value'>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    fe.clear(); setErr(null);
    const n = kind === 'flat' ? parseRupees(value) : Number(value);
    let bad = false;
    if (name.trim().length < 2) { fe.set('name', 'Give the offer a name of at least 2 letters, like “Diwali 10% off”.'); bad = true; }
    if (!Number.isFinite(n) || n <= 0 || (kind === 'percent' && n > 100) || (kind === 'free_days' && n > 90)) {
      fe.set('value', kind === 'percent' ? 'Enter a percent from 1 to 100.' : kind === 'flat' ? 'Enter the rupees off, more than 0.' : 'Enter free days from 1 to 90.');
      bad = true;
    }
    if (bad) return;
    setBusy(true);
    const code = await onSave({ name: name.trim(), kind, value: n, description: description.trim() || null, active: true });
    setBusy(false);
    if (!code || code === 'signed_out') return;
    if (!fe.fromServer(code, { bad_value: 'value', offer_name: 'name' })) setErr(portalActionError(code, 'This offer'));
  };
  return (
    <Modal open onClose={onClose} title="Add offer">
      <form onSubmit={submit} className="space-y-3">
        <Input label="Name" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} placeholder="Diwali 10% off" />
        <Select label="Type" value={kind} onChange={(e) => setKind(e.target.value as Offer['kind'])}
          options={[{ value: 'percent', label: '% off the plan' }, { value: 'flat', label: '₹ off the plan' }, { value: 'free_days', label: 'Free days' }]} />
        <Input label={kind === 'percent' ? 'Percent' : kind === 'flat' ? 'Amount (₹)' : 'Days'} name="value" inputMode="decimal" value={value} error={fe.errors.value} onChange={(e) => { setValue(e.target.value); fe.set('value', undefined); }} />
        <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} hint="Optional" />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add offer'}</Button></div>
      </form>
    </Modal>
  );
}
