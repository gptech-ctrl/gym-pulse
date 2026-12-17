import { describe, expect, it } from 'vitest';
import { freshOnly } from '@/lib/data/rpc-core';

const base = { reload: () => {}, offline: false };

describe('freshOnly (reports must never show one period\'s numbers under another period\'s name)', () => {
  it('hides the previous answer while a new request is loading', () => {
    expect(freshOnly({ ...base, data: { n: 0 }, loading: true }).data).toBeUndefined();
  });
  it('keeps a fresh answer', () => {
    expect(freshOnly({ ...base, data: { n: 304 }, loading: false }).data).toEqual({ n: 304 });
  });
  it('keeps the saved copy when offline (shown with its time)', () => {
    expect(freshOnly({ ...base, data: { n: 1 }, loading: false, offline: true }).data).toEqual({ n: 1 });
  });
});
