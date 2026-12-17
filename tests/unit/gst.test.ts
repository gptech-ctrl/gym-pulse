import { describe, expect, it } from 'vitest';
import { gstinValid, gstOnTop, gstSplit } from '@/lib/gst';

describe('gstinValid', () => {
  it('accepts a real GSTIN and rejects a wrong check character or lowercase', () => {
    expect(gstinValid('27AAPFU0939F1ZV')).toBe(true);
    expect(gstinValid('27AAPFU0939F1ZW')).toBe(false);
    expect(gstinValid('27aapfu0939f1zv')).toBe(false);
    expect(gstinValid('')).toBe(false);
  });
});

describe('gstSplit (price includes GST)', () => {
  it('splits ₹1,800 at 18%', () => {
    expect(gstSplit(180000, 1800)).toEqual({ taxable: 152542, cgst: 13729, sgst: 13729 });
  });
  it('always adds back up to the amount paid', () => {
    const ok = (a: number, r: number) => { const s = gstSplit(a, r); return s.taxable + s.cgst + s.sgst === a && s.cgst <= s.sgst && s.sgst - s.cgst <= 1; };
    expect(ok(100001, 1800)).toBe(true);
    for (const r of [500, 1200, 1800, 2800]) for (let a = 1; a <= 5000; a++) if (!ok(a, r)) throw new Error(`${a} @ ${r}`);
  });
  it('is all taxable at 0%', () => {
    expect(gstSplit(1234, 0)).toEqual({ taxable: 1234, cgst: 0, sgst: 0 });
  });
});

describe('gstOnTop', () => {
  it('adds 18% to ₹1,800', () => {
    expect(gstOnTop(180000, 1800)).toBe(32400);
  });
});
