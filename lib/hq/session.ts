/** HQ console session limits (SUPER-ADMIN-AND-REPORTS §2.1): 12 hours absolute, 30 minutes idle. */
export const HQ_IDLE_MS = 30 * 60_000;
export const HQ_ABSOLUTE_MS = 12 * 3600_000;
export const HQ_WARN_MS = 2 * 60_000;

export type HqClock = { startedAt: number; lastActive: number };

/** live → warn (last 2 idle minutes) → idle; expired once 12 hours have passed since sign-in. */
export function hqSessionState(c: HqClock, now: number): 'live' | 'warn' | 'idle' | 'expired' {
  if (now - c.startedAt > HQ_ABSOLUTE_MS) return 'expired';
  const quiet = now - c.lastActive;
  if (quiet > HQ_IDLE_MS) return 'idle';
  if (quiet > HQ_IDLE_MS - HQ_WARN_MS) return 'warn';
  return 'live';
}
