export type CsvColumn = { key: string; header: string };

/** One CSV cell: text starting with = + - @ is prefixed with ' so spreadsheets don't run it as a formula; then quoted if needed. */
function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: CsvColumn[], rows: Record<string, unknown>[]): string {
  return [columns.map((c) => cell(c.header)).join(','), ...rows.map((r) => columns.map((c) => cell(r[c.key])).join(','))].join('\r\n');
}

/** Save a CSV file (with a BOM so Excel reads ₹ and Malayalam names correctly). */
export function downloadCsv(name: string, columns: CsvColumn[], rows: Record<string, unknown>[]): void {
  const url = URL.createObjectURL(new Blob([`﻿${toCsv(columns, rows)}`], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
