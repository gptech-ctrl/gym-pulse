'use client';

import { Card, SectionLabel } from '@/components/ui/Card';
import { Bars, Donut } from '@/components/ui/Charts';
import { Button } from '@/components/ui/Button';
import { NoResults } from '@/components/ui/States';
import { Table } from '@/components/ui/Table';
import { buildXlsx } from '@/lib/export/xlsx';
import { downloadCsv } from '@/lib/portal/csv';
import type { Entry } from '@/lib/reports/catalog';
import { cellText, cellValue, columnLabel, columnsOf, kpiText, type ReportResult } from '@/supabase/functions/_shared/report-names';

export const SHOW_ROWS = 40;
type Row = Record<string, unknown>;

const LABELS: Record<string, string> = { type: 'Type', taxable_paise: 'Taxable value', cgst_paise: 'CGST', sgst_paise: 'SGST', total_paise: 'Total' };
const label = (k: string) => LABELS[k] ?? columnLabel(k);
const header = (k: string) => `${label(k)}${k.endsWith('_paise') ? ' (₹)' : ''}`;

/** KPI tiles, one chart and the table (§4.1). Every number is the server's; tiles are worked out from the same rows. */
export function ReportView({ entry, data, gymName, periodText, fileBase, onEmail, emptyOthers }: {
  entry: Entry; data: ReportResult & { closed?: boolean }; gymName: string; periodText: string; fileBase: string;
  onEmail?: () => void; emptyOthers: { label: string; onClick: () => void }[];
}) {
  const cols = columnsOf(data.rows, entry.key);
  const pts = data.chart.points ?? [];
  const exportCsv = () => downloadCsv(`${fileBase}.csv`, cols.map((k) => ({ key: k, header: header(k) })),
    data.rows.map((r) => Object.fromEntries(cols.map((k) => [k, cellValue(k, r[k])]))));
  const exportXlsx = () => {
    const bytes = buildXlsx([{ name: entry.label, rows: [cols.map(header), ...data.rows.map((r) => cols.map((k) => cellValue(k, r[k])))] }]);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${fileBase}.xlsx` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section id="report-print" aria-label={`${entry.label} report`} className="space-y-3">
      <div className="hidden print:block">
        <h1 className="m-0 text-xl font-extrabold">{gymName} · {entry.label}</h1>
        <p className="m-0 text-sm">{periodText}</p>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="m-0 text-lg font-extrabold print:hidden">{entry.label}</h2>
          <p className="m-0 text-sm text-mut">{entry.description}</p>
          <p className="m-0 text-xs text-mut print:hidden">{periodText}{data.closed ? ' · closed day' : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button size="sm" variant="line" disabled={!data.rows.length} onClick={exportCsv}>Export CSV</Button>
          <Button size="sm" variant="line" disabled={!data.rows.length} onClick={exportXlsx}>Excel</Button>
          <Button size="sm" variant="line" onClick={() => window.print()}>PDF</Button>
          {onEmail && <Button size="sm" variant="soft" onClick={onEmail}>Email me</Button>}
        </div>
      </div>

      {data.kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.kpis.map((k) => (
            <Card key={k.key} role="group" aria-label={k.label} className="space-y-0.5">
              <div className="text-xs font-bold text-mut">{k.label}</div>
              <div className="text-xl font-extrabold" data-kpi={k.key}>{kpiText(k)}</div>
            </Card>
          ))}
        </div>
      )}

      {pts.length > 0 && (
        <Card>
          <SectionLabel>{entry.chart}</SectionLabel>
          {data.chart.kind === 'pie'
            ? <Donut label={entry.chart} data={pts.map((p) => ({ label: String(p.label), value: Number(p.value) }))} />
            : <Bars label={entry.chart} height={140} data={pts.map((p) => ({ label: String(p.label), value: Number(p.value), muted: !!p.closed }))} />}
        </Card>
      )}

      <Card pad={false}>
        <div className="px-3.5 pt-3.5"><SectionLabel>{data.rows.length} row{data.rows.length === 1 ? '' : 's'}{data.rows.length > SHOW_ROWS ? ` · showing ${SHOW_ROWS}, exports include all` : ''}</SectionLabel></div>
        {data.rows.length === 0 ? (
          <NoResults query={`${entry.label}, ${periodText}`} fixes={[]} others={emptyOthers}
            tip="Nothing was recorded for this report in that period. Pick another period or branch, or another report." />
        ) : (
          <Table<Row> caption={`${entry.label} table`} rows={data.rows.slice(0, SHOW_ROWS)} rowKey={(r) => JSON.stringify(r)}
            columns={cols.map((k) => ({ key: k, header: label(k), numeric: typeof data.rows[0]?.[k] === 'number', cell: (r: Row) => cellText(k, r[k]) || '—' }))} />
        )}
      </Card>
    </section>
  );
}

/** The Phase 9 GST summary in the shape the other reports use. */
export function gstAsReport(d: { rows: { month: string; voided: boolean; taxable_paise: number; cgst_paise: number; sgst_paise: number; total_paise: number }[] }): ReportResult {
  const rows = d.rows.map((r) => ({ month: r.month.slice(0, 7), type: r.voided ? 'Voided' : 'Sales', taxable_paise: r.taxable_paise, cgst_paise: r.cgst_paise, sgst_paise: r.sgst_paise, total_paise: r.total_paise }));
  const sum = (k: 'taxable_paise' | 'cgst_paise' | 'sgst_paise') => rows.reduce((a, r) => a + r[k], 0);
  const byMonth = new Map<string, number>();
  for (const r of rows) byMonth.set(r.month, (byMonth.get(r.month) ?? 0) + Math.round((r.cgst_paise + r.sgst_paise) / 100));
  return {
    kpis: [
      { key: 'taxable', label: 'Taxable value', value: sum('taxable_paise'), kind: 'money' },
      { key: 'gst', label: 'GST', value: sum('cgst_paise') + sum('sgst_paise'), kind: 'money' },
    ],
    chart: { kind: 'bar', points: [...byMonth].sort().map(([label, value]) => ({ label, value })) },
    rows,
  };
}
