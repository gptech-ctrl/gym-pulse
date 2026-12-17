import { describe, expect, it } from 'vitest';
import { computeStatus, daysBetween } from '@/lib/status';
import { STATUS_CASES } from './status-cases';

describe('computeStatus (spec §7.4 order: frozen, inactive, in_grace, fee_due, expiring, active)', () => {
  for (const c of STATUS_CASES) {
    it(c.name, () => {
      expect(computeStatus(c)).toBe(c.want);
    });
  }
});

describe('daysBetween', () => {
  it('counts calendar days and ignores DST/timezones', () => {
    expect(daysBetween('2026-12-09', '2026-12-16')).toBe(7);
    expect(daysBetween('2026-12-16', '2026-12-09')).toBe(-7);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
  });
});
