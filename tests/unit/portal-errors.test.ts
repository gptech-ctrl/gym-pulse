import { describe, expect, it } from 'vitest';
import { errorCopy } from '@/lib/data/copy';
import { rpcError } from '@/lib/data/rpc-core';
import { parsePlanLimit, featureLabel } from '@/lib/portal/errors';

describe('Update 1.1 error codes', () => {
  it('plan limits say the limit, with the right word', () => {
    expect(errorCopy('plan_limit:members:300')).toBe("You've reached your plan's limit of 300 members.");
    expect(errorCopy('plan_limit:branches:1')).toBe("You've reached your plan's limit of 1 branch.");
    expect(errorCopy('plan_limit:staff:20')).toBe("You've reached your plan's limit of 20 staff.");
    expect(errorCopy('plan_limit:members:1500')).toBe("You've reached your plan's limit of 1,500 members.");
  });
  it('parses a limit code', () => {
    expect(parsePlanLimit('plan_limit:members:300')).toEqual({ kind: 'members', max: 300 });
    expect(parsePlanLimit('gym_read_only')).toBeNull();
  });
  it('a switched-off feature names the feature', () => {
    expect(featureLabel('events')).toBe('Events');
    expect(errorCopy('feature_off:events')).toBe("Events aren't in your plan. Upgrade your plan to use them.");
    expect(errorCopy('feature_off:scheduled_reports')).toBe("Scheduled reports aren't in your plan. Upgrade your plan to use them.");
  });
  it('status refusals keep what was typed', () => {
    expect(errorCopy('gym_read_only')).toMatch(/read-only/);
    expect(errorCopy('gym_read_only')).toMatch(/what you typed is kept/);
    expect(errorCopy('gym_disabled')).toMatch(/paused/);
    expect(errorCopy('support_read_only')).toMatch(/Support view is read-only/);
  });
  it('rpcError keeps codes with parts', () => {
    expect(rpcError({ code: '22023', message: 'plan_limit:members:300' }, true)).toBe('plan_limit:members:300');
    expect(rpcError({ code: '22023', message: 'feature_off:events' }, true)).toBe('feature_off:events');
    expect(rpcError({ code: '22023', message: 'invalid input syntax for type uuid: "x"' }, true)).toBe('invalid');
  });
  it('no copy says Owner', () => {
    expect(errorCopy('forbidden')).not.toMatch(/owner/i);
    expect(errorCopy('pin_not_set')).not.toMatch(/owner/i);
  });
});
