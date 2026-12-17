import { describe, expect, it } from 'vitest';
import { columnsOf, REPORT_COLUMNS, REPORTS } from '@/supabase/functions/_shared/report-names';

// jsonb sorts object keys (shorter first), so rows from the database don't keep the order they were built in.
const jsonbOrder = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.length - b.length || a.localeCompare(b)));

describe('report columns keep the §4.2 order whatever order the row keys arrive in', () => {
  it('daily attendance: Time, Member ID, Name, Branch, How (hour and member_id hidden)', () => {
    const row = jsonbOrder({ time: '06:10', hour: 6, member_no: 'IT-1001', name: 'Aparna R.', branch: 'Iron Temple Fitness', how: 'qr', member_id: 'x' });
    expect(columnsOf([row], 'attendance_daily')).toEqual(['time', 'member_no', 'name', 'branch', 'how']);
  });
  it('peak hours shows the hour; collections keeps its order', () => {
    expect(columnsOf([jsonbOrder({ hour: '06:00', h: 6, checkins: 9, per_day: 1.2, note: 'busy' })], 'peak_hours')).toEqual(['hour', 'checkins', 'per_day', 'note']);
    expect(columnsOf([jsonbOrder({ date: 'd', receipt: 'r', member_no: 'n', member: 'm', plan: 'p', method: 'upi', collected_by: 'c', amount_paise: 1, branch: 'b', part: false })], 'collections'))
      .toEqual(['date', 'receipt', 'member_no', 'member', 'plan', 'method', 'collected_by', 'amount_paise', 'branch']);
  });
  it('every report has a column order', () => {
    expect(Object.keys(REPORT_COLUMNS).sort()).toEqual(Object.keys(REPORTS).sort());
  });
  it('without a report key, falls back to the keys as they come (minus hidden ones)', () => {
    expect(columnsOf([{ b: 1, a: 2, member_id: 'x' }])).toEqual(['b', 'a']);
  });
});
