import { describe, expect, it } from 'vitest';
import { monthGrid, monthName, shiftMonth, muscleLevel } from '@/lib/member/progress';

describe('member progress helpers', () => {
  it('shifts months across a year boundary', () => {
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01');
  });
  it('names a month', () => {
    expect(monthName('2026-12-01')).toBe('December 2026');
  });
  it('lays a month out in Monday-first weeks', () => {
    const days = Array.from({ length: 31 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}` }));
    const weeks = monthGrid(days);
    expect(weeks[0]!.slice(0, 2)).toEqual([null, { day: '2026-12-01' }]); // 1 Dec 2026 is a Tuesday
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
  it('grades muscles by sets in the last 7 days', () => {
    expect(muscleLevel(0)).toBe('none');
    expect(muscleLevel(5)).toBe('some');
    expect(muscleLevel(6)).toBe('lot');
  });
});
