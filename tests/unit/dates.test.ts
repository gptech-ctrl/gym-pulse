import { describe, expect, it } from 'vitest';
import { formatDay, todayInTz, dayLabel, isStaleDay, timeLabel, dayOf, whenLabel, gymInstant } from '@/lib/dates';

describe('formatDay', () => {
  it('formats like "Wed 9 Dec" in the gym timezone', () => {
    expect(formatDay(new Date('2026-12-09T05:00:00Z'), 'Asia/Kolkata')).toBe('Wed 9 Dec');
  });
  it('rolls over at gym midnight, not UTC midnight', () => {
    expect(formatDay(new Date('2026-12-09T19:00:00Z'), 'Asia/Kolkata')).toBe('Thu 10 Dec');
  });
});

describe('todayInTz', () => {
  it('returns the calendar date in the gym timezone', () => {
    expect(todayInTz('Asia/Kolkata', new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
    expect(todayInTz('Asia/Kolkata', new Date('2026-12-09T10:00:00Z'))).toBe('2026-12-09');
  });
});

describe('dayLabel', () => {
  it('formats a gym date without shifting it', () => {
    expect(dayLabel('2026-12-09')).toBe('Wed 9 Dec');
    expect(dayLabel('2027-01-12', { year: true, weekday: false })).toBe('12 Jan 2027');
  });
});

describe('isStaleDay', () => {
  it('a cached answer from yesterday (gym time) is stale', () => {
    expect(isStaleDay('2026-12-09', 'Asia/Kolkata', new Date('2026-12-10T03:00:00+05:30'))).toBe(true);
  });
  it("today's answer is not stale, even late at night UTC", () => {
    expect(isStaleDay('2026-12-10', 'Asia/Kolkata', new Date('2026-12-09T20:00:00Z'))).toBe(false); // 01:30 IST on the 10th
  });
});

describe('PT slot times', () => {
  const at = '2026-12-15T00:30:00Z'; // 06:00 IST on Tue 15 Dec
  it('labels an instant in gym time whatever the device zone', () => {
    expect(timeLabel(at, 'Asia/Kolkata')).toBe('6:00 am');
    expect(dayOf(at, 'Asia/Kolkata')).toBe('2026-12-15');
    expect(whenLabel(at, 'Asia/Kolkata')).toBe('Tue 15 Dec, 6:00 am');
  });
  it('turns a gym date and time into the instant', () => {
    expect(gymInstant('2026-12-15', '06:00', 'Asia/Kolkata')).toBe('2026-12-15T00:30:00.000Z');
    expect(gymInstant('2026-12-11', '17:00', 'Asia/Kolkata')).toBe('2026-12-11T11:30:00.000Z');
  });
});
