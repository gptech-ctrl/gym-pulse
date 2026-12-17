'use client';

import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { Tag } from '@/components/ui/Tag';
import { Button } from '@/components/ui/Button';
import { dayLabel } from '@/lib/dates';
import { hqErrorCopy } from '@/lib/hq/copy';
import type { HqState } from '@/lib/hq/rpc';
import { useHq as useHqLazy } from '@/components/hq/HqAuthGate';

export const day = (d: string | null | undefined) => (d ? dayLabel(d, { year: true, weekday: false }) : '—');
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const STATUS: Record<string, { label: string; tone: 'green' | 'violet' | 'orange' | 'red' | 'grey' | 'sky' }> = {
  trial: { label: 'Trial', tone: 'violet' }, active: { label: 'Active', tone: 'green' }, overdue: { label: 'Overdue', tone: 'orange' },
  read_only: { label: 'Read-only', tone: 'red' }, disabled: { label: 'Disabled', tone: 'red' },
  open: { label: 'Open', tone: 'grey' }, paid: { label: 'Paid', tone: 'green' }, written_off: { label: 'Written off', tone: 'grey' },
  waiting: { label: 'Waiting', tone: 'sky' }, solved: { label: 'Solved', tone: 'green' },
  invited: { label: 'Invited', tone: 'violet' },
};
export function StatusPill({ s }: { s: string }) {
  const v = STATUS[s] ?? { label: s, tone: 'grey' as const };
  return <Tag tone={v.tone}>{v.label}</Tag>;
}

/** Loading / error / content for a console read. */
export function HqLoaded<T>({ q, children, rows = 4 }: { q: HqState<T>; children: (d: T) => React.ReactNode; rows?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) {
    return (
      <Card className="space-y-2">
        <p role="alert" className="m-0 font-semibold text-red">{hqErrorCopy(q.error)}</p>
        <Button size="sm" variant="line" onClick={q.reload}>Retry</Button>
      </Card>
    );
  }
  return <div aria-busy="true" aria-label="Loading" className="space-y-2">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>;
}

export function Kpi({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Card role="group" aria-label={label} className="space-y-0.5">
      <div className="text-xs font-bold text-mut">{label}</div>
      <div className="text-2xl font-extrabold">{value}</div>
    </Card>
  );
}

/** Downloads rows as a CSV file (Excel-friendly: BOM, CRLF). */
export function downloadCsv(name: string, header: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A console action the signed-in role may not use stays visible but greyed (§2.7). */
export function Gated({ perm, any, disabled, title, ...rest }: React.ComponentProps<typeof Button> & { perm: import('@/lib/hq/perms').HqPerm; any?: import('@/lib/hq/perms').HqPerm[] }) {
  const { can } = useHqLazy();
  const ok = can(perm) || (any ?? []).some((p) => can(p));
  return <Button {...rest} disabled={!ok || disabled} title={ok ? title : "Your HQ role can't do this"} />;
}
