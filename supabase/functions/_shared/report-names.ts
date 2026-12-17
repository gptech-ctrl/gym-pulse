// No imports: report keys and names, shared by send-reports and the web Reports page (SUPER-ADMIN-AND-REPORTS §4.2).
export const REPORTS = {
  new_joins: 'New joins', renewals: 'Renewals', pt: 'PT', expiring: 'Expiring & expired', freezes: 'Freezes', dues: 'Dues',
  attendance_daily: 'Daily attendance', attendance_weekly: 'Weekly attendance', attendance_monthly: 'Monthly attendance',
  peak_hours: 'Peak hours', absentees: 'Absentees', collections: 'Collections', payment_methods: 'Payment methods',
  profit: 'Expenses & profit', leads: 'Leads & conversion', retention: 'Retention', trainers: 'Trainers', checklists: 'Checklists',
} as const;
export type ReportKey = keyof typeof REPORTS;

/** Column headings for row keys the report functions return. */
export const COLUMN_LABELS: Record<string, string> = {
  date: 'Date', member_no: 'Member ID', name: 'Name', member: 'Member', plan: 'Plan', old_plan: 'Old plan', trainer: 'Trainer',
  trainer_no: 'Trainer ID', source: 'Source', paid_paise: 'Paid', days_late: 'Days late', on_time: 'On time', amount_paise: 'Amount',
  collected_by: 'Collected by', package: 'Package', used: 'Sessions used', total: 'Sessions total', ends_on: 'Ends', value_paise: 'Value',
  status: 'Status', phone: 'Phone', last_visit: 'Last visit', due_paise: 'Due', from: 'From', to: 'To', days: 'Days', reason: 'Reason',
  time: 'Time', branch: 'Branch', how: 'How', day: 'Day', checkins: 'Check-ins', unique: 'Unique members', busiest_hour: 'Busiest hour',
  vs_last_week: 'vs last week', visits: 'Visits', per_week: 'Per week', hour: 'Hour', per_day: 'Per day', note: 'Note',
  days_away: 'Days away', receipt: 'Receipt', method: 'Method', share: 'Share %', payments: 'Payments', month: 'Month', label: 'Period',
  collected_paise: 'Collected', expenses_paise: 'Expenses', profit_paise: 'Profit', margin: 'Margin %', enquiries: 'Enquiries',
  trials: 'Trials', joined: 'Joined', conversion: 'Conversion %', revenue_paise: 'Revenue', active_start: 'Active at start',
  left: 'Left', active_end: 'Active at end', churn: 'Churn %', members: 'Members', pt_sessions: 'PT sessions',
  renewal_rate: 'Renewal rate %', rating: 'Rating', pt_revenue_paise: 'PT revenue', tasks: 'Tasks', done: 'Done', missed: 'Missed',
};

/** Keys never shown or exported (internal ids, helper flags). */
export const HIDDEN_COLUMNS = new Set(['member_id', 'staff_id', 'h', 'part', 'upgrade', 'to_renew', 'closed', 'label_short']);

export type ReportResult = {
  kpis: { key: string; label: string; value: unknown; kind: string }[];
  chart: { kind: 'bar' | 'line' | 'pie'; points: { label: string | number; value: number; closed?: boolean }[] };
  rows: Record<string, unknown>[];
};

/** Table and export columns per report, in the §4.2 order (jsonb reorders object keys, so rows can't carry it). */
export const REPORT_COLUMNS: Record<ReportKey, string[]> = {
  new_joins: ['date', 'member_no', 'name', 'plan', 'trainer', 'source', 'paid_paise'],
  renewals: ['date', 'member_no', 'name', 'old_plan', 'plan', 'on_time', 'days_late', 'amount_paise', 'collected_by'],
  pt: ['member_no', 'name', 'trainer', 'package', 'used', 'total', 'ends_on', 'value_paise'],
  expiring: ['member_no', 'name', 'plan', 'ends_on', 'status', 'phone', 'last_visit', 'due_paise'],
  freezes: ['member_no', 'name', 'from', 'to', 'days', 'reason', 'status'],
  dues: ['member_no', 'name', 'plan', 'ends_on', 'status', 'due_paise', 'phone'],
  attendance_daily: ['time', 'member_no', 'name', 'branch', 'how'],
  attendance_weekly: ['day', 'date', 'checkins', 'unique', 'busiest_hour', 'vs_last_week'],
  attendance_monthly: ['member_no', 'name', 'plan', 'visits', 'per_week', 'last_visit'],
  peak_hours: ['hour', 'checkins', 'per_day', 'note'],
  absentees: ['member_no', 'name', 'last_visit', 'days_away', 'plan', 'trainer', 'phone'],
  collections: ['date', 'receipt', 'member_no', 'member', 'plan', 'method', 'collected_by', 'amount_paise', 'branch'],
  payment_methods: ['method', 'share', 'amount_paise', 'payments'],
  profit: ['label', 'collected_paise', 'expenses_paise', 'profit_paise', 'margin'],
  leads: ['source', 'enquiries', 'trials', 'joined', 'conversion', 'revenue_paise'],
  retention: ['label', 'active_start', 'joined', 'left', 'active_end', 'churn'],
  trainers: ['trainer_no', 'trainer', 'members', 'pt_sessions', 'renewal_rate', 'rating', 'pt_revenue_paise'],
  checklists: ['label', 'tasks', 'done', 'on_time', 'missed'],
};

export function columnsOf(rows: Record<string, unknown>[], report?: string): string[] {
  const fixed = report ? REPORT_COLUMNS[report as ReportKey] : undefined;
  if (fixed) return fixed;
  const keys: string[] = [];
  for (const r of rows.slice(0, 50)) for (const k of Object.keys(r)) if (!HIDDEN_COLUMNS.has(k) && !keys.includes(k)) keys.push(k);
  return keys;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** A cell as text (exports keep money in rupees as numbers; see cellValue). */
export function cellText(key: string, v: unknown): string {
  if (v === null || v === undefined) return '';
  if (key.endsWith('_paise') && typeof v === 'number') return rupees(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

/** A cell for a spreadsheet: money as rupees (number), the rest as is. */
export function cellValue(key: string, v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (key.endsWith('_paise') && typeof v === 'number') return v / 100;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

export function kpiText(k: ReportResult['kpis'][number]): string {
  const v = k.value;
  if (v === null || v === undefined) return '—';
  if (k.kind === 'money' && typeof v === 'number') return rupees(v);
  if (k.kind === 'pct' && typeof v === 'number') return `${v}%`;
  return typeof v === 'number' ? v.toLocaleString('en-IN') : String(v);
}

export function columnLabel(key: string): string {
  return COLUMN_LABELS[key] ?? key.replace(/_paise$/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
