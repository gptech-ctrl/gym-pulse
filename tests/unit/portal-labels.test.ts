import { describe, expect, it } from 'vitest';
import { approvalLabel, hourLabel, methodLabel, timeAgo } from '@/lib/portal/labels';

describe('portal labels', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  it('timeAgo', () => {
    expect(timeAgo('2026-12-09T09:59:40Z', now)).toBe('Just now');
    expect(timeAgo('2026-12-09T09:45:00Z', now)).toBe('15 min ago');
    expect(timeAgo('2026-12-09T07:00:00Z', now)).toBe('3 h ago');
    expect(timeAgo('2026-12-07T10:00:00Z', now)).toBe('2 days ago');
  });
  it('hourLabel', () => {
    expect(hourLabel(0)).toBe('12a');
    expect(hourLabel(6)).toBe('6a');
    expect(hourLabel(12)).toBe('12p');
    expect(hourLabel(19)).toBe('7p');
  });
  it('kind and method labels', () => {
    expect(approvalLabel('renew')).toBe('Renewal');
    expect(approvalLabel('device')).toBe('New phone');
    expect(methodLabel('upi')).toBe('UPI');
    expect(methodLabel('bank')).toBe('Bank transfer');
  });
});

import { activityLabel } from '@/lib/portal/labels';
describe('activityLabel', () => {
  it('known actions read as a phrase', () => {
    expect(activityLabel('payment.collected')).toBe('collected a payment');
    expect(activityLabel('code.issued')).toBe('gave a new app code');
    expect(activityLabel('approval.approved')).toBe('approved a request');
  });
  it('unknown actions fall back to words', () => expect(activityLabel('plan.archived_old')).toBe('plan archived old'));
});
