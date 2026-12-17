'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { StatusTag } from '@/components/ui/Tag';
import { usePortal } from '@/components/portal/PortalContext';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { formatINR, parseRupees } from '@/lib/money';
import { collectTotal, offerApplies } from '@/lib/portal/collect';
import { gstOnTop } from '@/lib/gst';
import type { CollectOptions } from './types';

type Method = 'cash' | 'upi' | 'card' | 'bank';
const METHODS: { value: Method; label: string }[] = [{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'bank', label: 'Bank' }];
const SERVER_COPY: Record<string, string> = {
  amount_more_than_due: 'The amount is more than what is due.',
  amount_must_equal_total: 'Collect the full total, or tick part payment.',
  received_on_future: 'The received date cannot be in the future.',
  offer_not_valid: 'That offer is not valid for this plan today.',
  no_current_membership: 'Add-ons and PT need a current membership first.',
  settle_previous_first: 'Collect the previous balance on its own first — the GST setting has changed since that bill.',
};

export function CollectForm({ o, planFromUrl, onChangeMember }: { o: CollectOptions; planFromUrl: string | null; onChangeMember: () => void }) {
  const router = useRouter();
  const { app, base } = usePortal();
  const hasBalance = o.balance_paise > 0;
  const [mode, setMode] = useState<'balance' | 'plan'>(hasBalance && !planFromUrl ? 'balance' : 'plan');
  const [planId, setPlanId] = useState(o.plans.some((p) => p.id === planFromUrl) ? planFromUrl! : (o.plans[0]?.id ?? ''));
  const [addons, setAddons] = useState<string[]>([]);
  const [offerId, setOfferId] = useState('');
  const [method, setMethod] = useState<Method>('cash');
  const [reference, setReference] = useState('');
  const [receivedOn, setReceivedOn] = useState(o.today);
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const fe = useFieldErrors<'amount' | 'date' | 'pin' | 'offer'>();
  const [busy, setBusy] = useState(false);

  const plan = o.plans.find((p) => p.id === planId);
  const offers = o.offers.filter((x) => plan && offerApplies(x, plan.id));
  const offer = offers.find((x) => x.id === offerId) ?? null;
  const t = collectTotal({ planPaise: plan?.price_paise ?? 0, addonPaise: o.addons.filter((a) => addons.includes(a.id)).map((a) => a.price_paise), offer });
  // A new membership carries forward what is still owed (collect_payment adds it as "Previous balance").
  const carried = mode === 'plan' && plan?.kind === 'membership' ? o.balance_paise : 0;
  // GST: a new membership follows the gym's setting; a PT pack follows the current membership's (collect_payment does the same).
  const gst = plan?.kind === 'membership' ? (o.gst?.enabled ? o.gst : null) : (o.current_gst ?? null);
  const tax = mode === 'plan' && plan && gst && !gst.inclusive ? gstOnTop(t.total, gst.rate_bp) : 0;
  const due = mode === 'balance' ? o.balance_paise : t.total + tax + carried;
  const paying = amount.trim() ? parseRupees(amount) : due;
  const part = paying < due;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const errs = {
      amount: !Number.isFinite(paying) || paying <= 0
        ? 'Enter the amount received in rupees, like 1500 — or leave it empty for the full amount.'
        : paying > due ? `That is more than the ${formatINR(due)} due. Enter ${formatINR(due)} or less.` : undefined,
      date: receivedOn > o.today ? 'The received date can’t be in the future. Pick today or an earlier day.' : undefined,
      pin: mode === 'plan' && t.needsPin && !/^\d{4,6}$/.test(pin) ? 'A discount above 10% needs the gym admin’s 4–6 digit PIN. Ask the gym admin to enter it.' : undefined,
    };
    fe.setErrors(errs);
    if (errs.amount || errs.date || errs.pin) return;
    setBusy(true);
    const r = mode === 'balance'
      ? await callRpc<{ receipt_no: string }>(app, 'pay_balance', { p_member: o.member.id, p_amount_paise: paying, p_method: method, p_reference: reference || null, p_received_on: receivedOn })
      : await callRpc<{ receipt_no: string }>(app, 'collect_payment', {
          p_member: o.member.id, p_plan: planId, p_addons: addons, p_amount_paise: paying, p_method: method, p_reference: reference || null,
          p_received_on: receivedOn, p_part_payment: part, p_offer: offer?.id ?? null, p_pin: t.needsPin ? pin : null,
        });
    setBusy(false);
    if (!r.ok) {
      const field = ({ amount_more_than_due: 'amount', amount_must_equal_total: 'amount', received_on_future: 'date', offer_not_valid: 'offer', wrong_pin: 'pin', pin_locked: 'pin', pin_not_set: 'pin' } as const)[r.error as 'wrong_pin'];
      if (field) return fe.set(field, SERVER_COPY[r.error] ?? errorCopy(r.error));
      return setErr(SERVER_COPY[r.error] ?? portalActionError(r.error, 'A payment'));
    }
    router.push(`${base}/receipt/?no=${encodeURIComponent(r.data.receipt_no)}&done=1`);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-lg font-bold">{o.member.name}</div>
            <div className="text-sm text-mut">{o.member.no} · {o.member.plan ?? 'No plan'}{o.member.ends_on ? ` · till ${o.member.ends_on}` : ''}</div>
            <div className="mt-1"><StatusTag status={o.member.status} /></div>
          </div>
          <Button size="sm" variant="line" onClick={onChangeMember}>Change</Button>
        </div>
        {hasBalance && (
          <Segmented ariaLabel="What are they paying" value={mode} onChange={(v) => { setMode(v); setAmount(''); }}
            options={[{ value: 'balance', label: `Balance ${formatINR(o.balance_paise)}` }, { value: 'plan', label: 'New plan' }]} />
        )}
        {mode === 'plan' && (
          <>
            <Select label="Plan" value={planId} onChange={(e) => { setPlanId(e.target.value); setOfferId(''); setAmount(''); }}
              options={o.plans.map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.price_paise)}` }))} />
            {o.addons.length > 0 && (
              <div>
                <SectionLabel>Add-ons</SectionLabel>
                <ChipGroup multi ariaLabel="Add-ons" value={addons} onChange={(v) => { setAddons(v); setAmount(''); }}
                  options={o.addons.map((a) => ({ value: a.id, label: `${a.name} · ${formatINR(a.price_paise)}` }))} />
              </div>
            )}
            {offers.length > 0 && (
              <Select label="Offer" error={fe.errors.offer} value={offerId} onChange={(e) => { setOfferId(e.target.value); setAmount(''); }}
                options={[{ value: '', label: 'No offer' }, ...offers.map((x) => ({ value: x.id, label: x.name }))]} />
            )}
          </>
        )}
        <div>
          <SectionLabel>Method</SectionLabel>
          <ChipGroup ariaLabel="Method" value={method} onChange={setMethod} options={METHODS} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {method !== 'cash' && <Input label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI / card ref" />}
          <DateInput label="Received on" value={receivedOn} max={o.today} onChange={(e) => { setReceivedOn(e.target.value); fe.set('date', undefined); }} error={fe.errors.date} />
          <Input label="Amount received (₹)" name="amount" inputMode="decimal" value={amount} placeholder={String(due / 100)} onChange={(e) => { setAmount(e.target.value); fe.set('amount', undefined); }} error={fe.errors.amount}
            hint={part ? `Part payment · ${formatINR(due - paying)} stays due` : 'Leave empty for the full amount'} />
          {mode === 'plan' && t.needsPin && <Input label="Gym admin PIN" type="password" inputMode="numeric" value={pin} onChange={(e) => { setPin(e.target.value); fe.set('pin', undefined); }} hint="Discounts above 10% need the gym admin PIN" error={fe.errors.pin} />}
        </div>
      </Card>
      <Card className="h-fit space-y-2">
        <SectionLabel>Total</SectionLabel>
        {mode === 'plan' && plan && (
          <dl className="m-0 space-y-1 text-sm">
            <Row k={plan.name} v={formatINR(plan.price_paise)} />
            {o.addons.filter((a) => addons.includes(a.id)).map((a) => <Row key={a.id} k={a.name} v={formatINR(a.price_paise)} />)}
            {t.discount > 0 && <Row k={offer!.name} v={`− ${formatINR(t.discount)}`} />}
            {t.freeDays > 0 && <Row k={offer!.name} v={`+${t.freeDays} days`} />}
            {tax > 0 && <Row k={`GST ${gst!.rate_bp / 100}%`} v={formatINR(tax, { paise: true })} />}
            {carried > 0 && <Row k="Previous balance" v={formatINR(carried)} />}
          </dl>
        )}
        {mode === 'plan' && plan && gst && (tax > 0
          ? <p className="m-0 text-xs text-mut">Plan {formatINR(t.total)} + GST {gst.rate_bp / 100}% {formatINR(tax)} = {formatINR(t.total + tax)}</p>
          : <p className="m-0 text-xs text-mut">Prices include GST {gst.rate_bp / 100}%</p>)}
        <div className="flex items-baseline justify-between border-t border-sep pt-2"><span className="font-bold">Due</span><span className="bc text-[30px]">{formatINR(due)}</span></div>
        <div className="flex items-baseline justify-between text-sm"><span>Paying now</span><b data-testid="paying">{Number.isFinite(paying) ? formatINR(paying) : '—'}</b></div>
        {fe.has && <p role="alert" className="text-sm font-semibold text-red">Check the highlighted field{Object.values(fe.errors).filter(Boolean).length > 1 ? 's' : ''} on the left.</p>}
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>{busy ? 'Saving…' : `Collect ${Number.isFinite(paying) ? formatINR(paying) : ''}`}</Button>
      </Card>
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-2"><dt>{k}</dt><dd className="m-0 font-semibold">{v}</dd></div>;
}
