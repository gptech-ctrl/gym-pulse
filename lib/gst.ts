// GST on receipts (design §GST). Identical to public.gstin_valid / gst_split / gst_on_top in SQL.
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** 15-character GSTIN with a valid mod-36 check character. */
export function gstinValid(s: string): boolean {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CHARS.indexOf(s[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36] === s[14];
}

/** Split an amount that includes GST: taxable rounded half-up, the tax halved into CGST (rounded down) and SGST. */
export function gstSplit(amountPaise: number, rateBp: number): { taxable: number; cgst: number; sgst: number } {
  const d = 10000 + rateBp;
  const taxable = Math.floor((2 * amountPaise * 10000 + d) / (2 * d));
  const tax = amountPaise - taxable;
  const cgst = Math.floor(tax / 2);
  return { taxable, cgst, sgst: tax - cgst };
}

/** GST added on top of a price, rounded half-up to the paisa. */
export function gstOnTop(pricePaise: number, rateBp: number): number {
  return Math.floor((2 * pricePaise * rateBp + 10000) / 20000);
}
