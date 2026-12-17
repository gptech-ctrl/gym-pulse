/** Edit distance between two short strings (for "did you mean"). */
export function distance(a: string, b: string): number {
  const m = a.length, n = b.length;
  const d = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[n]!;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').trim();

/**
 * Likely typo fixes for a search that found nothing: words from known names that are close to what was typed.
 * Phone numbers: the same digits without a country code or spaces.
 */
export function suggestFixes(query: string, known: string[], max = 3): string[] {
  const q = norm(query);
  if (!q) return [];
  const digits = query.replace(/\D/g, '');
  if (digits.length >= 6) {
    const local = digits.replace(/^(91|0)(?=\d{10}$)/, '');
    return local !== query.trim() ? [local] : [];
  }
  const words = new Set<string>();
  for (const k of known) for (const w of norm(k).split(/\s+/)) if (w.length > 1) words.add(w);
  const limit = q.length <= 4 ? 1 : 2;
  return [...words]
    .map((w) => ({ w, d: Math.min(distance(q, w), w.startsWith(q.slice(0, -1)) && q.length > 2 ? 1 : 99) }))
    .filter((x) => x.d <= limit && x.w !== q)
    .sort((a, b) => a.d - b.d || a.w.localeCompare(b.w))
    .slice(0, max)
    .map((x) => x.w);
}
