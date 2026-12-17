const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });

/** Format integer paise as rupees, Indian grouping (₹1,25,000). Paise show when asked for or when there are any. */
export function formatINR(paise: number, opts: { paise?: boolean } = {}): string {
  return (opts.paise || paise % 100 !== 0 ? exact : whole).format(paise / 100);
}

/** Parse a rupee amount typed by a person ("3999.99") into integer paise. */
export function rupeesToPaise(input: string): number {
  const m = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/.exec(input);
  if (!m) throw new Error(`Invalid amount: ${input}`);
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Like rupeesToPaise but forgiving of "₹", commas and a trailing dot; NaN instead of throwing (safe while typing). */
export function parseRupees(input: string): number {
  const s = input.replace(/[₹,\s]/g, '').replace(/\.$/, '');
  return /^\d+(\.\d{1,2})?$/.test(s) ? rupeesToPaise(s) : NaN;
}
