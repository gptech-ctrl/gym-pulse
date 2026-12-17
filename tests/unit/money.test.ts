import { describe, expect, it } from 'vitest';
import { formatINR, rupeesToPaise, parseRupees } from '@/lib/money';

describe('formatINR', () => {
  it('uses Indian digit grouping without decimals by default', () => {
    expect(formatINR(12_500_000)).toBe('₹1,25,000');
  });
  it('shows paise when asked', () => {
    expect(formatINR(150_050, { paise: true })).toBe('₹1,500.50');
  });
  it('formats zero', () => {
    expect(formatINR(0)).toBe('₹0');
  });
  it('never rounds away paise: an amount with paise shows them', () => {
    expect(formatINR(471_882)).toBe('₹4,718.82');
    expect(formatINR(471_800)).toBe('₹4,718');
  });
});

describe('rupeesToPaise', () => {
  it('converts decimal rupee strings to integer paise without float drift', () => {
    expect(rupeesToPaise('3999.99')).toBe(399_999);
    expect(rupeesToPaise('0.1')).toBe(10);
  });
  it('rejects junk', () => {
    expect(() => rupeesToPaise('abc')).toThrow();
    expect(() => rupeesToPaise('-5')).toThrow();
  });
});

describe('parseRupees (typed into a form, never throws)', () => {
  it('accepts plain, grouped and ₹-prefixed amounts', () => {
    expect(parseRupees('1500')).toBe(150000);
    expect(parseRupees('1,500')).toBe(150000);
    expect(parseRupees('₹1,500.50')).toBe(150050);
    expect(parseRupees(' 1500. ')).toBe(150000);
  });
  it('returns NaN for anything else', () => {
    expect(parseRupees('abc')).toBeNaN();
    expect(parseRupees('1.234')).toBeNaN();
    expect(parseRupees('')).toBeNaN();
  });
});
