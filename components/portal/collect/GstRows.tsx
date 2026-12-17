import { Fragment } from 'react';
import { formatINR } from '@/lib/money';
import type { ReceiptGst } from './types';

/** Tax-invoice lines for a receipt's <dl>: seller GSTIN and SAC, then taxable value, CGST and SGST for this payment. */
export function GstRows({ g, amountPaise }: { g: ReceiptGst; amountPaise: number }) {
  const half = `${g.rate_bp / 200}%`;
  const rows: [string, string][] = [
    ['Seller', `${g.legal_name}${g.address ? ` · ${g.address}` : ''}`],
    ['GSTIN', g.gstin],
    ['Service', `SAC ${g.sac}`],
    ['Taxable value', formatINR(g.taxable_paise, { paise: true })],
    [`CGST ${half}`, formatINR(g.cgst_paise, { paise: true })],
    [`SGST ${half}`, formatINR(g.sgst_paise, { paise: true })],
    ['Total paid', formatINR(amountPaise, { paise: true })],
  ];
  return <>{rows.map(([k, v]) => <Fragment key={k}><dt className="text-mut">{k}</dt><dd className="m-0">{k === 'GSTIN' ? `GSTIN ${v}` : v}</dd></Fragment>)}</>;
}
