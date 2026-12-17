import { formatINR } from '@/lib/money';
import { methodLabel } from '@/lib/portal/labels';
import type { Receipt } from './types';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Plain-text receipt for WhatsApp. */
export function receiptText(r: Receipt): string {
  const g = r.gst;
  return [
    `${r.gym.name} — ${g ? 'Tax invoice' : 'Receipt'} ${r.receipt_no}`,
    ...(g ? [`${g.legal_name} · GSTIN ${g.gstin}`, `SAC ${g.sac}`] : []),
    `${r.member_name} (${r.member_no})`,
    r.plan ? `${r.plan}${r.ends_on ? ` · valid till ${day(r.ends_on)}` : ''}` : null,
    ...(g ? gstLines(g) : []),
    `Paid ${formatINR(r.amount_paise)} by ${methodLabel(r.method)} on ${day(r.received_on)}`,
    r.balance_paise ? `Balance due ${formatINR(r.balance_paise)}` : 'Fully paid',
  ].filter(Boolean).join('\n');
}


/** "Taxable value ₹1,525.42", "CGST 9% ₹137.29", "SGST 9% ₹137.29" for this payment. */
export function gstLines(g: NonNullable<Receipt['gst']>): string[] {
  const half = `${g.rate_bp / 200}%`;
  return [`Taxable value ${formatINR(g.taxable_paise, { paise: true })}`, `CGST ${half} ${formatINR(g.cgst_paise, { paise: true })}`,
    `SGST ${half} ${formatINR(g.sgst_paise, { paise: true })}`];
}
