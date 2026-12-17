// Scheduled report emails (SUPER-ADMIN-AND-REPORTS §4.1): Daily every evening (from 8 pm gym time), Weekly on
// Monday, the rest on the 1st of the month. Runs hourly from pg_cron; each schedule is sent once per day.
// Email goes through Resend when RESEND_API_KEY is set; without it nothing is sent.
import { buildPdf } from './pdf.ts';
import { REPORTS, type ReportResult, cellText, cellValue, columnLabel, columnsOf, kpiText } from './report-names.ts';
import { buildXlsx } from './xlsx.ts';

export interface ReportDeps {
  rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T>;
  resendKey: string | null;
  from: string;
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

type Schedule = { id: string; gym: string; timezone: string; report: keyof typeof REPORTS; frequency: 'daily' | 'weekly' | 'monthly';
  emails: string[]; staff_email: string | null; last_sent_on: string | null };
export type Local = { date: string; hour: number; dow: number };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

export function localNow(now: Date, tz: string): Local {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!);
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), dow };
}

export function isDue(freq: Schedule['frequency'], l: Local, lastSent: string | null): boolean {
  if (lastSent && lastSent >= l.date) return false;
  if (freq === 'daily') return l.hour >= 20;
  if (freq === 'weekly') return l.dow === 1 && l.hour >= 7;
  return l.date.endsWith('-01') && l.hour >= 7;
}

export function reportPeriod(freq: Schedule['frequency'], today: string): { from: string; to: string } {
  if (freq === 'daily') return { from: today, to: today };
  if (freq === 'weekly') {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const thisMonday = addDays(today, -((dow + 6) % 7));
    return { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };
  }
  const first = `${today.slice(0, 7)}-01`;
  const lastPrev = addDays(first, -1);
  return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nice = (s: string, year = false) => `${Number(s.slice(8))} ${MONTHS[Number(s.slice(5, 7)) - 1]}${year ? ` ${s.slice(0, 4)}` : ''}`;
const periodText = (p: { from: string; to: string }) => (p.from === p.to ? nice(p.from, true) : `${nice(p.from)} – ${nice(p.to, true)}`);

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function reportFiles(name: string, gym: string, period: string, r: ReportResult, report?: string) {
  const cols = columnsOf(r.rows, report);
  const xlsx = buildXlsx([
    { name, rows: [[`${name} · ${gym}`], [period], [], ...r.kpis.map((k) => [k.label, kpiText(k)]), [], cols.map(columnLabel),
      ...r.rows.map((row) => cols.map((c) => cellValue(c, row[c])))] },
  ]);
  const lines = [period, '', ...r.kpis.map((k) => `${k.label}: ${kpiText(k)}`), '', cols.map(columnLabel).join(' | '),
    ...r.rows.map((row) => cols.map((c) => cellText(c, row[c])).join(' | '))];
  return { xlsx, pdf: buildPdf(`${name} · ${gym}`, lines) };
}

export async function sendReports(now: Date, deps: ReportDeps): Promise<{ skipped: string } | { sent: number; failed: number }> {
  if (!deps.resendKey) return { skipped: 'not_configured' };
  const all = await deps.rpc<Schedule[]>('report_schedules_all', {});
  let sent = 0, failed = 0;
  for (const s of all) {
    const l = localNow(now, s.timezone);
    if (!isDue(s.frequency, l, s.last_sent_on)) continue;
    const to = [...new Set([s.staff_email, ...(s.emails ?? [])].filter((e): e is string => !!e))];
    if (!to.length) continue;
    const period = reportPeriod(s.frequency, l.date);
    try {
      const r = await deps.rpc<ReportResult>('report_run_service', { p_schedule: s.id, p_from: period.from, p_to: period.to });
      const name = REPORTS[s.report] ?? s.report;
      const files = reportFiles(name, s.gym, periodText(period), r, s.report);
      const res = await deps.fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${deps.resendKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: deps.from, to,
          subject: `${name} · ${s.gym} · ${periodText(period)}`,
          text: [`${name} for ${s.gym}, ${periodText(period)}.`, '', ...r.kpis.map((k) => `${k.label}: ${kpiText(k)}`), '',
            'The full report is attached as Excel and PDF. Change or stop these emails in Reports → Email me.'].join('\n'),
          attachments: [
            { filename: `${s.report}-${period.from}.xlsx`, content: b64(files.xlsx) },
            { filename: `${s.report}-${period.from}.pdf`, content: b64(files.pdf) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`resend ${res.status}`);
      await deps.rpc('report_mark_sent', { p_schedule: s.id, p_day: l.date });
      sent++;
    } catch {
      failed++;
    }
  }
  return { sent, failed };
}

/** Edge Function body: only the scheduler (service key) may start a run. */
export async function handleSendReports(authorization: string | null, deps: ReportDeps & { isServiceCaller(a: string | null): boolean }) {
  if (!deps.isServiceCaller(authorization)) return { status: 401, body: { error: 'forbidden' } };
  return { status: 200, body: await sendReports(new Date(), deps) };
}
