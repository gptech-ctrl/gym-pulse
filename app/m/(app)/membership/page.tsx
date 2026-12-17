'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loaded } from '@/components/portal/Page';
import { memberCall, useMemberRpc } from '@/components/member/data';
import { MemberHeader } from '@/components/member/MemberHeader';
import type { Receipt } from '@/components/portal/collect/types';
import { GstRows } from '@/components/portal/collect/GstRows';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Skeleton, doneText } from '@/components/ui/States';
import { StatusTag, Tag } from '@/components/ui/Tag';
import { useToast } from '@/components/ui/Toast';
import { errorCopy, fieldOf } from '@/lib/data/copy';
import { dayLabel } from '@/lib/dates';
import { formatINR } from '@/lib/money';
import type { MemberStatus } from '@/lib/status';
import { cn } from '@/lib/cn';

type Req = { id: string; kind: 'renew' | 'freeze'; status: 'open' | 'approved' | 'rejected'; payload: Record<string, string>; created_at: string; decision_note: string | null };
type Data = {
  today: string; max_freeze_days: number; balance_paise: number;
  card: { no: string; name: string; plan: string | null; starts_on: string | null; ends_on: string | null; status: MemberStatus | null; days_left: number | null; branch: string;
          addons: { name: string; price_paise: number }[]; pt_sessions_total: number | null };
  payments: { receipt_no: string; received_on: string; amount_paise: number; method: string; voided: boolean }[];
  requests: Req[];
  plans: { id: string; name: string; price_paise: number; duration_months: number | null }[];
};

/**
 * Membership: card, dues, renew / freeze requests, payments and receipts.
 * States built: loading (card, buttons, requests and payments skeleton; receipt skeleton), error (LoadError + retry;
 * receipt error with Try again + ask the desk), offline (last copy; requests aren't queued and say why), slow (Loaded),
 * empty (no plan → choose one; no payments → when receipts appear; no plans online → ask the desk), validation (plan,
 * From and Days messages under each field, server codes mapped with fieldOf), success (toasts with the desk's next step),
 * permission denied (someone else's receipt number), session expired (shell; the freeze reason is kept).
 * Can't happen here:
 * - No results: there's no search; receipts open from your own list.
 * - Whole-page empty: every member has a member card, even before their first plan.
 */
export default function MembershipPage() {
  return <Suspense fallback={<MembershipSkeleton />}><Membership /></Suspense>;
}

function MembershipSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-52 rounded-[26px]" />
      <div className="grid grid-cols-2 gap-3"><Skeleton className="h-11 rounded-xl" /><Skeleton className="h-11 rounded-xl" /></div>
      <Skeleton className="h-24 rounded-[22px]" />
      <Skeleton className="h-40 rounded-[22px]" />
    </div>
  );
}

const OFFLINE_REQUEST = 'You’re offline. The desk has to see this request to act on it, so it isn’t saved for later. Try again when you’re online, or ask at the front desk.';

function Membership() {
  const q = useMemberRpc<Data>('member_membership');
  const sp = useSearchParams();
  const router = useRouter();
  const receipt = sp.get('receipt');
  const openReceipt = (no: string | null) => router.replace(no ? `/m/membership/?receipt=${encodeURIComponent(no)}` : '/m/membership/', { scroll: false });
  return (
    <>
      <MemberHeader title="Membership" back="/m/profile/" />
      <Loaded q={q} home="/m/" skeleton={<MembershipSkeleton />}
        offlineNote="Your card, plan dates and receipts below still open. Renewal and freeze requests need a connection.">{(d) => <Body d={d} reload={q.reload} onReceipt={openReceipt} />}</Loaded>
      {receipt && <ReceiptModal no={receipt} onClose={() => openReceipt(null)} />}
    </>
  );
}

const REQ_STATUS: Record<Req['status'], string> = { open: 'Waiting for the desk', approved: 'Approved', rejected: 'Not approved' };

function reqTitle(r: Req) {
  if (r.kind === 'renew') return `Renewal · ${r.payload.plan_name ?? ''}`;
  const days = r.payload.from && r.payload.to ? (Date.parse(r.payload.to) - Date.parse(r.payload.from)) / 864e5 + 1 : null;
  return `Freeze · ${days} days${r.payload.from ? ` from ${dayLabel(r.payload.from, { weekday: false })}` : ''}`;
}

function Body({ d, reload, onReceipt }: { d: Data; reload: () => void; onReceipt: (no: string) => void }) {
  const [renew, setRenew] = useState(false);
  const [freeze, setFreeze] = useState(false);
  const c = d.card;
  return (
    <div className="space-y-3">
      <div className="rounded-[26px] bg-[var(--accent)] p-5 text-white">
        <div className="flex items-start justify-between"><span className="text-xs font-bold opacity-80">MEMBER CARD</span>{c.status && <StatusTag status={c.status} />}</div>
        <div className="bc mt-3 text-[34px] uppercase leading-none">{c.name}</div>
        <div className="mt-1 font-mono text-sm tracking-widest">{c.no}</div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div><div className="text-xs opacity-70">Plan</div><b>{c.plan ?? 'No plan'}</b></div>
          <div><div className="text-xs opacity-70">Valid till</div><b>{c.ends_on ? dayLabel(c.ends_on, { year: true, weekday: false }) : '—'}</b></div>
          <div><div className="text-xs opacity-70">Branch</div><b>{c.branch}</b></div>
          <div><div className="text-xs opacity-70">Days left</div><b>{Math.max(c.days_left ?? 0, 0)}</b></div>
        </div>
      </div>
      {!c.plan && <Card className="text-sm"><b>No plan yet.</b> Tap Renew to pick one — the front desk sets it up when you pay.</Card>}
      {d.balance_paise > 0 && <Card className="bg-redt text-sm shadow-none"><b>{formatINR(d.balance_paise)} still due.</b> Pay at the front desk.</Card>}
      {c.addons.length > 0 && <Card className="text-sm"><SectionLabel>Add-ons</SectionLabel>{c.addons.map((a, i) => <div key={i}>{a.name}</div>)}</Card>}
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={() => setRenew(true)}>Renew</Button>
        <Button variant="line" onClick={() => setFreeze(true)}>Going away?</Button>
      </div>

      {d.requests.length > 0 && (
        <Card pad={false}>
          <div className="px-4 pt-3"><SectionLabel>Requests</SectionLabel></div>
          <ul aria-label="Requests" className="m-0 divide-y divide-sep p-0">
            {d.requests.map((r) => (
              <li key={r.id} className="flex list-none items-center gap-2 px-4 py-3">
                <div className="grow"><b className="block text-sm">{reqTitle(r)}</b><span className="text-xs text-mut">{r.decision_note ?? `Asked ${dayLabel(r.created_at.slice(0, 10), { weekday: false })}`}</span></div>
                <Tag tone={r.status === 'open' ? 'orange' : r.status === 'approved' ? 'green' : 'grey'}>{REQ_STATUS[r.status]}</Tag>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card pad={false}>
        <div className="px-4 pt-3"><SectionLabel>Payments</SectionLabel></div>
        {d.payments.length === 0 ? <p className="px-4 pb-4 text-sm text-mut">No payments yet. Receipts show here as soon as you pay at the desk.</p> : (
          <ul aria-label="Payments" className="m-0 divide-y divide-sep p-0">
            {d.payments.map((p) => (
              <li key={p.receipt_no} className="list-none">
                <button type="button" onClick={() => onReceipt(p.receipt_no)} className="flex min-h-14 w-full items-center gap-2 px-4 py-3 text-left">
                  <span className="grow"><b className={cn('block', p.voided && 'line-through')}>{formatINR(p.amount_paise)}</b>
                    <span className="text-xs text-mut">{dayLabel(p.received_on, { weekday: false, year: true })} · {p.receipt_no}</span></span>
                  {p.voided ? <Tag tone="grey">Voided</Tag> : <span className="text-sm font-bold text-mut">Receipt ›</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {renew && <RenewModal d={d} onClose={() => setRenew(false)} onDone={() => { setRenew(false); reload(); }} />}
      {freeze && <FreezeModal d={d} onClose={() => setFreeze(false)} onDone={() => { setFreeze(false); reload(); }} />}
    </div>
  );
}

function RenewModal({ d, onClose, onDone }: { d: Data; onClose: () => void; onDone: () => void }) {
  const [plan, setPlan] = useState(d.plans[0]?.id ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Modal open onClose={onClose} title="Renew">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        if (!plan) return setPlanErr('Pick a plan above, then send the request.');
        setBusy(true);
        const r = await memberCall('request_renewal', { p_plan: plan });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          if (r.error === 'offline') return setErr(OFFLINE_REQUEST);
          if (r.error === 'already_requested') return setErr('You already asked to renew. The desk will confirm it — it’s under Requests.');
          return setErr(errorCopy(r.error));
        }
        toast({ text: doneText('Renewal requested.', 'Next: pay at the front desk — your new end date shows here once they confirm.') });
        onDone();
      }}>
        <p className="m-0 text-sm text-mut">Choose a plan. The front desk confirms and you pay there.</p>
        {d.plans.length === 0 && <p className="m-0 text-sm font-semibold">Your gym hasn&apos;t put its plans online yet. Ask at the front desk to renew.</p>}
        <div role="radiogroup" aria-label="Plan" className="space-y-2">
          {d.plans.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={plan === p.id} onClick={() => { setPlan(p.id); setPlanErr(null); }}
              className={cn('flex w-full items-center justify-between rounded-2xl border-2 bg-tile p-3 text-left', plan === p.id ? 'border-vio' : 'border-transparent')}>
              <b>{p.name}</b><span className="font-bold">{formatINR(p.price_paise)}</span>
            </button>
          ))}
        </div>
        {planErr && <p role="alert" className="m-0 text-sm font-semibold text-red">{planErr}</p>}
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy || d.plans.length === 0}>Send request</Button>
      </form>
    </Modal>
  );
}

function FreezeModal({ d, onClose, onDone }: { d: Data; onClose: () => void; onDone: () => void }) {
  const [from, setFrom] = useState(d.today);
  const [days, setDays] = useState('15');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<{ from?: string; days?: string }>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Modal open onClose={onClose} title="Going away?">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(days);
        const bad = {
          from: !from ? 'Pick the first day you’ll be away.' : from < d.today ? 'Pick today or a later day — a freeze can’t start in the past.' : undefined,
          days: !Number.isInteger(n) || n < 7 || n > d.max_freeze_days ? `A freeze is 7 to ${d.max_freeze_days} days. Type a whole number in that range.` : undefined,
        };
        setFe(bad);
        if (bad.from || bad.days) return;
        const to = new Date(Date.parse(`${from}T00:00:00Z`) + (n - 1) * 864e5).toISOString().slice(0, 10);
        setBusy(true);
        const r = await memberCall('request_freeze', { p_from: from, p_to: to, p_reason: reason.trim() });
        setBusy(false);
        if (!r.ok) {
          if (r.error === 'signed_out') return;
          if (r.error === 'bad_dates') return setFe({ from: 'Pick today or a later day — a freeze can’t start in the past.' });
          const f = fieldOf(r.error);
          if (f === 'date') return setFe({ from: errorCopy(r.error) });
          if (f === 'value') return setFe({ days: errorCopy(r.error) });
          return setErr(r.error === 'already_requested' ? 'You already asked. The desk will reply soon — it’s under Requests.' : r.error === 'offline' ? OFFLINE_REQUEST : errorCopy(r.error));
        }
        toast({ text: doneText('Freeze requested.', 'The desk reviews it under Requests; your end date moves once they approve.') });
        onDone();
      }}>
        <p className="m-0 text-sm text-mut">Your plan pauses and the end date moves by the same number of days once the desk approves.</p>
        <DateInput label="From" value={from} min={d.today} error={fe.from} onChange={(e) => { setFrom(e.target.value); setFe((x) => ({ ...x, from: undefined })); }} />
        <Input label="Days" inputMode="numeric" value={days} error={fe.days} onChange={(e) => { setDays(e.target.value); setFe((x) => ({ ...x, days: undefined })); }} hint={`7 to ${d.max_freeze_days} days`} />
        <Textarea label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Travel, exams, injury…" />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <Button type="submit" block disabled={busy}>Ask to freeze</Button>
      </form>
    </Modal>
  );
}

function ReceiptModal({ no, onClose }: { no: string; onClose: () => void }) {
  const q = useMemberRpc<Receipt>('portal_receipt', { p_receipt_no: no });
  return (
    <Modal open onClose={onClose} title={`${q.data?.gst ? 'Tax invoice' : 'Receipt'} ${no}`}>
      {q.error && !q.data ? (
        q.error === 'forbidden' || q.error === 'not_found'
          ? <p className="text-sm">That receipt isn&apos;t yours, or the number is wrong. Your own receipts are listed under Payments.</p>
          : <div className="space-y-2 text-sm"><p className="m-0">{errorCopy(q.error)}</p>
              {q.error !== 'signed_out' && <><Button variant="line" onClick={q.reload}>Try again</Button><p className="m-0 text-mut">Or ask the front desk for a printed copy.</p></>}</div>
      ) : !q.data ? <Skeleton className="h-40" /> : (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-mut">Gym</dt><dd className="m-0">{q.data.gym.name} · {q.data.branch}</dd>
          <dt className="text-mut">Member</dt><dd className="m-0">{q.data.member_name} · {q.data.member_no}</dd>
          <dt className="text-mut">Date</dt><dd className="m-0">{dayLabel(q.data.received_on, { year: true })}</dd>
          {q.data.plan && <><dt className="text-mut">Plan</dt><dd className="m-0">{q.data.plan}{q.data.ends_on ? ` · till ${dayLabel(q.data.ends_on, { weekday: false, year: true })}` : ''}</dd></>}
          <dt className="text-mut">Paid</dt><dd className="m-0 font-bold">{formatINR(q.data.amount_paise)} · {q.data.method.toUpperCase()}</dd>
          {q.data.balance_paise != null && <><dt className="text-mut">Balance</dt><dd className="m-0">{q.data.balance_paise > 0 ? `${formatINR(q.data.balance_paise)} due` : 'Fully paid'}</dd></>}
          {q.data.gst && <GstRows g={q.data.gst} amountPaise={q.data.amount_paise} />}
          {q.data.voided && <><dt className="text-mut">Status</dt><dd className="m-0 text-red">Voided{q.data.void_reason ? ` · ${q.data.void_reason}` : ''}</dd></>}
        </dl>
      )}
    </Modal>
  );
}
