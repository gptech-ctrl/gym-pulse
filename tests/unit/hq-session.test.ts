import { describe, expect, it } from 'vitest';
import { HQ_ABSOLUTE_MS, HQ_IDLE_MS, hqSessionState } from '@/lib/hq/session';

const t0 = Date.UTC(2026, 11, 17, 9, 0, 0);
describe('HQ session limits', () => {
  it('30 minutes idle and 12 hours absolute', () => {
    expect(HQ_IDLE_MS).toBe(30 * 60_000);
    expect(HQ_ABSOLUTE_MS).toBe(12 * 3600_000);
  });
  it('live while used', () => expect(hqSessionState({ startedAt: t0, lastActive: t0 + 29 * 60_000 }, t0 + 30 * 60_000)).toBe('live'));
  it('ends after 30 idle minutes', () => expect(hqSessionState({ startedAt: t0, lastActive: t0 }, t0 + 30 * 60_000 + 1)).toBe('idle'));
  it('ends at 12 hours even when busy', () => expect(hqSessionState({ startedAt: t0, lastActive: t0 + 12 * 3600_000 }, t0 + 12 * 3600_000 + 1)).toBe('expired'));
  it('warns in the last 2 idle minutes', () => expect(hqSessionState({ startedAt: t0, lastActive: t0 }, t0 + 28 * 60_000 + 1)).toBe('warn'));
});
