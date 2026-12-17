/** Same rules as SQL normalize_phone: Indian mobile → +91XXXXXXXXXX, otherwise null. */
export function normalizePhone(p: string | null | undefined): string | null {
  let d = (p ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 && /^[6-9]/.test(d) ? `+91${d}` : null;
}

/** +919446022871 → 94460 22871 */
export function formatPhone(p: string): string {
  const d = p.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : p;
}
