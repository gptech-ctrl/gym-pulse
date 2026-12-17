'use client';

import { Fragment, Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loaded } from '@/components/portal/Page';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { doneText, EmptyState, Skeleton } from '@/components/ui/States';
import { portalActionError, useFieldErrors } from '@/components/portal/states';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import type { Receipt } from '@/components/portal/collect/types';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatINR } from '@/lib/money';
import { methodLabel } from '@/lib/portal/labels';
import { waLink } from '@/lib/portal/share';
import { receiptText } from '@/components/portal/collect/receipt-text';
import { GstRows } from '@/components/portal/collect/GstRows';
import { ShareButton } from '@/components/pwa/ShareButton';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Receipt (Gym admin portal and trainer app): print, share on WhatsApp; owners can void. */
export function ReceiptPage() {
  return <Suspense><ReceiptView /></Suspense>;
}

/**
 * Receipt. Built: loading (receipt-shaped skeleton), slow, error, offline, permission, session expired (Loaded);
 * empty (no receipt number in the link → back to Collect); success (just collected: "Payment recorded" and what to do
 * next); validation (void form: reason and PIN under their fields).
 * Can't happen: no results (a receipt is opened by its number from a list, not searched).
 */
function ReceiptView() {
  const params = useSearchParams();
  const no = params.get('no');
  const { base } = usePortal();
  const q = usePortalRpc<Receipt>(no ? 'portal_receipt' : null, { p_receipt_no: no });
  if (!no) {
    return (
      <Card className="mx-auto w-full max-w-[560px]">
        <EmptyState title="No receipt chosen" body="This link has no receipt number. Receipts open from Today's payments on Collect fee, or from a member's payments." action={<Link className={buttonClass('primary', 'sm')} href={`${base}/collect/`}>Go to Collect fee</Link>} />
      </Card>
    );
  }
  const skeleton = (
    <Card className="mx-auto w-full max-w-[560px] space-y-3">
      <Skeleton className="h-7 w-1/2" /><Skeleton className="h-3 w-2/3" />
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="flex justify-between"><Skeleton className="h-3 w-1/4" /><Skeleton className="h-3 w-1/3" /></div>)}
      <Skeleton className="h-6 w-full" />
    </Card>
  );
  return (
    <Loaded q={q} skeleton={skeleton} home={`${base}/`} offlineNote="You can still print or share this receipt. Voiding needs a connection.">
      {(r) => <Body r={r} reload={q.reload} justPaid={params.get('done') === '1'} />}
    </Loaded>
  );
}

function Body({ r, reload, justPaid }: { r: Receipt; reload: () => void; justPaid?: boolean }) {
  const { session, base } = usePortal();
  const [voiding, setVoiding] = useState(false);
  return (
    <div className="mx-auto w-full max-w-[560px] space-y-3">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Link href={`${base}/collect/`} className={buttonClass('line', 'sm')}>Back to Collect fee</Link>
        <Button size="sm" onClick={() => window.print()}>Print</Button>
        <a className={buttonClass('whatsapp', 'sm')} target="_blank" rel="noreferrer" href={waLink(r.member_phone, receiptText(r))}>Share on WhatsApp</a>
        <ShareButton title={`Receipt ${r.receipt_no}`} text={receiptText(r)} phone={r.member_phone} />
        {session.role === 'owner' && !r.voided && <Button size="sm" variant="ghost" onClick={() => setVoiding(true)}>Void payment</Button>}
      </div>
      {justPaid && !r.voided && (
        <div role="status" className="rounded-2xl bg-grnt px-4 py-3 text-sm print:hidden">
          <b>Payment recorded · {formatINR(r.amount_paise)}.</b>{' '}
          {r.balance_paise ? `${formatINR(r.balance_paise)} is still due and shows on the member's card. ` : 'Nothing is left to pay. '}
          Next: share the receipt on WhatsApp or print it. {r.plan ? 'The new plan dates show in the member\'s app right away.' : ''}
        </div>
      )}
      {voiding && <VoidForm r={r} onClose={() => setVoiding(false)} onDone={() => { setVoiding(false); reload(); }} />}
      <Card className="space-y-3 print:shadow-none">
        <header className="border-b border-sep pb-3">
          {r.gst && <h1 className="m-0 mb-1 text-xs font-extrabold uppercase tracking-wide text-mut">Tax invoice</h1>}
          <div className="bc text-[26px] leading-none">{r.gym.name}</div>
          <div className="text-xs text-mut">{r.branch}{r.gym.address ? ` · ${r.gym.address}` : ''}{r.gym.phone ? ` · ${r.gym.phone}` : ''}</div>
        </header>
        {r.voided && <div role="status" className="rounded-xl bg-redt px-3 py-2 text-sm font-bold text-red">Voided{r.void_reason ? ` · ${r.void_reason}` : ''}</div>}
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-mut">Receipt no.</dt><dd className="m-0 font-bold" data-testid="receipt-no">{r.receipt_no}</dd>
          <dt className="text-mut">Date</dt><dd className="m-0">{day(r.received_on)}</dd>
          <dt className="text-mut">Member</dt><dd className="m-0">{r.member_name} · {r.member_no}</dd>
          {r.plan && <><dt className="text-mut">Plan</dt><dd className="m-0">{r.plan}{r.starts_on && r.ends_on ? ` · ${day(r.starts_on)} – ${day(r.ends_on)}` : ''}</dd></>}
          {r.items.map((i, n) => <Fragment key={n}><dt className="text-mut">{i.carried_from ? 'Carried' : 'Add-on'}</dt><dd className="m-0">{i.name} · {formatINR(i.price_paise)}</dd></Fragment>)}
          {r.total_paise !== null && <><dt className="text-mut">Total</dt><dd className="m-0">{formatINR(r.total_paise)}{r.discount_paise ? ` (after ${formatINR(r.discount_paise)} off)` : ''}</dd></>}
          <dt className="text-mut">Method</dt><dd className="m-0">{methodLabel(r.method)}{r.reference ? ` · ${r.reference}` : ''}</dd>
          {r.collected_by && <><dt className="text-mut">Collected by</dt><dd className="m-0">{r.collected_by}</dd></>}
          {r.gst && <GstRows g={r.gst} amountPaise={r.amount_paise} />}
        </dl>
        <div className="flex items-baseline justify-between border-t border-sep pt-3">
          <span className="font-bold">Paid {formatINR(r.amount_paise)}</span>
          <span className="text-sm">{r.balance_paise ? <>Balance due <b>{formatINR(r.balance_paise)}</b></> : <b className="text-grn">Fully paid</b>}</span>
        </div>
      </Card>
    </div>
  );
}

function VoidForm({ r, onClose, onDone }: { r: Receipt; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { app } = usePortal();
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const fe = useFieldErrors<'reason' | 'pin'>();
  return (
    <Modal open onClose={onClose} title={`Void ${r.receipt_no}`}>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        if (reason.trim().length < 3) return fe.setErrors({ reason: 'Say in a few words why this payment is being voided, like "wrong amount entered".' });
        fe.clear();
        const res = await callRpc(app, 'void_payment', { p_payment: r.id, p_reason: reason.trim(), p_pin: pin || null });
        if (!res.ok) {
          if (fe.fromServer(res.error, { pin_not_set: 'pin' })) return;
          return setErr(portalActionError(res.error, 'Voiding a payment'));
        }
        toast({ text: doneText('Payment voided.', 'The receipt stays, marked void, and the amount comes off the member\'s paid total. Collect again if they still owe it.') }, 6000);
        onDone();
      }}>
        <p className="m-0 text-sm text-mut">The receipt stays, marked void, and the amount comes off the member&apos;s paid total.</p>
        <Input label="Reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} error={fe.errors.reason} />
        <Input label="Gym admin PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} error={fe.errors.pin} />
        {err && <p role="alert" className="text-sm font-semibold text-red">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="line" onClick={onClose}>Cancel</Button><Button type="submit" variant="red">Void payment</Button></div>
      </form>
    </Modal>
  );
}
