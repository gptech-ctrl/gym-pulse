import { describe, expect, it } from 'vitest';
import { cacheKey, rpcError, rpcOutcome } from '@/lib/data/rpc-core';
import { errorCopy } from '@/lib/data/copy';

describe('rpcError', () => {
  it('maps database errors to app codes', () => {
    expect(rpcError({ code: '42501', message: 'forbidden' }, true)).toBe('forbidden');
    expect(rpcError({ code: 'P0001', message: 'pin_not_set' }, true)).toBe('pin_not_set');
    expect(rpcError({ code: '28P01', message: 'wrong pin' }, true)).toBe('wrong_pin');
    expect(rpcError({ code: '22023', message: 'days must be 7–30' }, true)).toBe('invalid');
    expect(rpcError({ code: '23505', message: 'dup' }, true)).toBe('duplicate');
    expect(rpcError({ message: 'Failed to fetch' }, false)).toBe('offline');
    expect(rpcError({ message: 'Failed to fetch' }, true)).toBe('server');
  });
});

describe('cacheKey', () => {
  it('is stable for the same args regardless of key order', () => {
    expect(cacheKey('admin', 'portal_members', { b: 1, a: 2 })).toBe(cacheKey('admin', 'portal_members', { a: 2, b: 1 }));
    expect(cacheKey('admin', 'x', {})).toMatch(/^gp-cache:admin:x:/);
  });
});

describe('business codes', () => {
  it('passes a snake_case input code through, anything else stays invalid', () => {
    expect(rpcError({ code: '22023', message: 'already_frozen' }, true)).toBe('already_frozen');
    expect(rpcError({ code: '22023', message: 'days must be 7–30' }, true)).toBe('invalid');
  });
  it('an {error} answer is a failure (owner PIN answers instead of aborting)', () => {
    expect(rpcOutcome({ error: 'wrong_pin' })).toEqual({ ok: false, error: 'wrong_pin' });
    expect(rpcOutcome({ receipt_no: 'IT/26-27/000001' })).toEqual({ ok: true, data: { receipt_no: 'IT/26-27/000001' } });
    expect(rpcOutcome(null)).toEqual({ ok: true, data: null });
  });
  it('has copy for the new codes', () => {
    expect(errorCopy('pin_locked')).toMatch(/15 minutes/);
    expect(errorCopy('already_frozen')).toMatch(/already frozen/i);
    expect(errorCopy('balance_due')).toMatch(/balance/i);
    expect(errorCopy('branch_has_members')).toMatch(/members/i);
  });
});
