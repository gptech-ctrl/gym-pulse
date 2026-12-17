import { describe, expect, it } from 'vitest';
import { periodRange, weekStart, monthOf } from '@/lib/reports/period';

describe('periodRange (gym-local today)', () => {
  const today = '2026-12-17'; // a Thursday
  it('today', () => expect(periodRange('today', today)).toEqual({ from: '2026-12-17', to: '2026-12-17' }));
  it('this week runs Monday to today', () => expect(periodRange('this_week', today)).toEqual({ from: '2026-12-14', to: '2026-12-17' }));
  it('this month runs from the 1st to today', () => expect(periodRange('this_month', today)).toEqual({ from: '2026-12-01', to: '2026-12-17' }));
  it('last month is the whole previous month', () => expect(periodRange('last_month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' }));
  it('this year runs from 1 Jan to today', () => expect(periodRange('this_year', today)).toEqual({ from: '2026-01-01', to: '2026-12-17' }));
  it('last month across a year boundary', () => expect(periodRange('last_month', '2027-01-03')).toEqual({ from: '2026-12-01', to: '2026-12-31' }));
  it('last month in March after a leap February', () => expect(periodRange('last_month', '2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' }));
  it('this week across a year boundary', () => expect(periodRange('this_week', '2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-01' }));
  it('on a Monday, this week is just today', () => expect(periodRange('this_week', '2026-12-14')).toEqual({ from: '2026-12-14', to: '2026-12-14' }));
  it('on a Sunday, this week started six days ago', () => expect(periodRange('this_week', '2026-12-20')).toEqual({ from: '2026-12-14', to: '2026-12-20' }));
  it('custom keeps the dates, swapped if backwards', () => {
    expect(periodRange('custom', today, { from: '2026-10-01', to: '2026-10-15' })).toEqual({ from: '2026-10-01', to: '2026-10-15' });
    expect(periodRange('custom', today, { from: '2026-10-15', to: '2026-10-01' })).toEqual({ from: '2026-10-01', to: '2026-10-15' });
  });
  it('custom without dates falls back to today', () => expect(periodRange('custom', today)).toEqual({ from: today, to: today }));
});

describe('weekStart and monthOf', () => {
  it('this, last and two weeks ago start on Mondays', () => {
    expect(weekStart('this', '2026-12-17')).toBe('2026-12-14');
    expect(weekStart('last', '2026-12-17')).toBe('2026-12-07');
    expect(weekStart('two_ago', '2026-12-17')).toBe('2026-11-30');
    expect(weekStart('last', '2027-01-02')).toBe('2026-12-21');
  });
  it('monthOf gives the first of the month', () => {
    expect(monthOf('2026-12')).toBe('2026-12-01');
    expect(monthOf('2026-12-17')).toBe('2026-12-01');
  });
});
