import { describe, expect, it } from 'vitest';
import { collectTotal, offerApplies } from '@/lib/portal/collect';

describe('collectTotal (mirrors collect_payment)', () => {
  it('plan + add-ons, no offer', () =>
    expect(collectTotal({ planPaise: 150000, addonPaise: [30000, 20000], offer: null })).toEqual({ discount: 0, total: 200000, needsPin: false, freeDays: 0 }));
  it('percent off the plan price only, rounded', () =>
    expect(collectTotal({ planPaise: 150000, addonPaise: [30000], offer: { kind: 'percent', value: 10 } })).toEqual({ discount: 15000, total: 165000, needsPin: false, freeDays: 0 }));
  it('over 10% needs the owner PIN', () => expect(collectTotal({ planPaise: 150000, addonPaise: [], offer: { kind: 'percent', value: 15 } }).needsPin).toBe(true));
  it('flat never goes below zero', () => expect(collectTotal({ planPaise: 50000, addonPaise: [], offer: { kind: 'flat', value: 90000 } }).total).toBe(0));
  it('free days: no discount', () =>
    expect(collectTotal({ planPaise: 150000, addonPaise: [], offer: { kind: 'free_days', value: 7 } })).toEqual({ discount: 0, total: 150000, needsPin: false, freeDays: 7 }));
});

describe('offerApplies', () => {
  it('null applies_to = every plan', () => expect(offerApplies({ applies_to: null }, 'p1')).toBe(true));
  it('listed plans only', () => {
    expect(offerApplies({ applies_to: ['p1'] }, 'p1')).toBe(true);
    expect(offerApplies({ applies_to: ['p1'] }, 'p2')).toBe(false);
  });
});
