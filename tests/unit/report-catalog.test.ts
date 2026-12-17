import { describe, expect, it } from 'vitest';
import { CATALOG, GROUPS, scheduleFrequency } from '@/lib/reports/catalog';
import { REPORTS } from '@/supabase/functions/_shared/report-names';

describe('report catalogue', () => {
  it('has the 18 reports of §4.2 plus GST, each in a known group, keys unique', () => {
    const keys = CATALOG.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => k !== 'gst').sort()).toEqual(Object.keys(REPORTS).sort());
    expect(CATALOG.every((c) => GROUPS.includes(c.group))).toBe(true);
  });
  it('attendance reports use their own period pickers', () => {
    expect(CATALOG.find((c) => c.key === 'attendance_daily')!.period).toBe('day');
    expect(CATALOG.find((c) => c.key === 'attendance_weekly')!.period).toBe('week');
    expect(CATALOG.find((c) => c.key === 'attendance_monthly')!.period).toBe('month');
  });
  it('schedules: daily every evening, weekly on Monday, the rest monthly', () => {
    expect(scheduleFrequency('attendance_daily')).toBe('daily');
    expect(scheduleFrequency('attendance_weekly')).toBe('weekly');
    expect(scheduleFrequency('collections')).toBe('monthly');
  });
});
