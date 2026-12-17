import { REPORTS, type ReportKey } from '@/supabase/functions/_shared/report-names';

/** The Reports page catalogue (SUPER-ADMIN-AND-REPORTS §4.2): 18 reports plus the GST summary kept from Phase 9. */
export type Group = 'Membership' | 'Attendance' | 'Money' | 'Growth' | 'Team';
export type PeriodMode = 'range' | 'day' | 'week' | 'month' | 'none';
export type CatalogKey = ReportKey | 'gst';
export type Entry = { key: CatalogKey; group: Group; label: string; rpc: string; period: PeriodMode; chart: string; description: string };

const e = (key: CatalogKey, group: Group, period: PeriodMode, chart: string, description: string): Entry =>
  ({ key, group, label: key === 'gst' ? 'GST summary' : REPORTS[key], rpc: `report_${key}`, period, chart, description });

export const CATALOG: Entry[] = [
  e('new_joins', 'Membership', 'range', 'New members by source', 'Members who joined in the period, where they came from and what they paid.'),
  e('renewals', 'Membership', 'range', 'Renewals by plan', 'Memberships that ended in the period and whether they were renewed within the grace period.'),
  e('pt', 'Membership', 'range', 'PT clients by trainer', 'Personal training packages, sessions used and packages to renew.'),
  e('expiring', 'Membership', 'range', 'Members by status', 'Memberships expiring soon, in grace or already inactive.'),
  e('freezes', 'Membership', 'range', 'Freezes by reason', 'Memberships paused in the period and the days added.'),
  e('dues', 'Membership', 'range', 'Due by plan', 'Members who still owe fees.'),
  e('attendance_daily', 'Attendance', 'day', 'Check-ins by hour', 'Every check-in on one day.'),
  e('attendance_weekly', 'Attendance', 'week', 'Check-ins by day', 'Check-ins for each day of a week, against the week before. Closed days are greyed.'),
  e('attendance_monthly', 'Attendance', 'month', 'Check-ins by day of month', 'Member-wise attendance for a month. Closed days are greyed and never count as absences.'),
  e('peak_hours', 'Attendance', 'range', 'Check-ins by hour', 'When the gym is busiest and quietest.'),
  e('absentees', 'Attendance', 'range', 'Days away', 'Active members who have not come in for 5 days or more.'),
  e('collections', 'Money', 'range', 'Collected by method', 'Every fee collected in the period.'),
  e('payment_methods', 'Money', 'range', 'Share by method', 'How members paid.'),
  e('profit', 'Money', 'range', 'Profit by month', 'Collections against expenses, month by month.'),
  e('gst', 'Money', 'range', 'GST by month', 'Taxable value and GST collected, for filing.'),
  e('leads', 'Growth', 'range', 'Joined by source', 'Enquiries, trials and how many joined, by source.'),
  e('retention', 'Growth', 'range', 'Members who left by month', 'Active members at the start and end of each month, joins and churn.'),
  e('trainers', 'Team', 'range', 'PT sessions by trainer', 'Each trainer’s members, PT sessions, renewal rate and rating.'),
  e('checklists', 'Team', 'range', 'Tasks done by day', 'Daily checklist tasks done, on time and missed.'),
];

export const GROUPS: Group[] = ['Membership', 'Attendance', 'Money', 'Growth', 'Team'];
export const entryOf = (k: string): Entry => CATALOG.find((x) => x.key === k) ?? CATALOG[0]!;
/** Email schedules (§4.1): daily report every evening, weekly every Monday, the rest on the 1st. */
export const scheduleFrequency = (k: CatalogKey): 'daily' | 'weekly' | 'monthly' => (k === 'attendance_daily' ? 'daily' : k === 'attendance_weekly' ? 'weekly' : 'monthly');
