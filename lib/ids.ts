// Member and trainer ID formats (docs/ID-NUMBERS.md §2). Mirrors public.id_template_error / public.id_fill.
export type IdTemplateError = 'seq_missing' | 'seq_twice' | 'bad_char' | 'too_long' | 'year_needed';
export type IdFormat = { template: string; next_seq: number; yearly_reset: boolean; seq_year: number | null };

const SEQ = /\{SEQ:([1-8])\}/g;
const TOKENS = /\{(SEQ:[1-8]|YYYY|YY|BR)\}/g;
const count = (t: string, re: RegExp) => (t.match(re) ?? []).length;

export function templateError(t: string, yearly: boolean): IdTemplateError | null {
  const seqs = [...t.matchAll(SEQ)];
  if (seqs.length === 0) return 'seq_missing';
  if (seqs.length > 1) return 'seq_twice';
  const rest = t.replace(TOKENS, '');
  if (!/^[A-Z0-9/-]*$/.test(rest)) return 'bad_char';
  if (yearly && !/\{(YYYY|YY)\}/.test(t)) return 'year_needed';
  const filled = rest.length + Number(seqs[0]![1]) + 4 * count(t, /\{YYYY\}/g) + 2 * count(t, /\{YY\}/g) + 5 * count(t, /\{BR\}/g);
  return filled > 20 ? 'too_long' : null;
}

export function fillTemplate(t: string, seq: number, year: number, code: string): string {
  return t
    .replace(SEQ, (_, n: string) => String(seq).padStart(Number(n), '0'))
    .replaceAll('{YYYY}', String(year))
    .replaceAll('{YY}', String(year).slice(-2))
    .replaceAll('{BR}', code);
}

/** The next n IDs this format will give (ignores IDs already taken, which the database skips). */
export function previewIds(f: IdFormat, code: string, year: number, n = 4): string[] {
  const start = f.yearly_reset && f.seq_year !== year ? 1 : f.next_seq;
  return Array.from({ length: n }, (_, i) => fillTemplate(f.template, start + i, year, code));
}

export const ID_ERROR_COPY: Record<IdTemplateError, string> = {
  seq_missing: 'Add {SEQ} once — it’s the running number.',
  seq_twice: 'Use {SEQ} only once.',
  bad_char: 'Use capital letters, numbers, - and / only.',
  too_long: 'IDs can be at most 20 characters.',
  year_needed: 'Yearly restart needs {YYYY} or {YY} in the format, or IDs would repeat.',
};
