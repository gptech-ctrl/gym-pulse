import type { AppKind } from '@/lib/types';

/** Postgres/PostgREST error → a short code the UI has copy for (lib/data/copy.ts). */
export function rpcError(e: { code?: string; message?: string } | null | undefined, online: boolean): string {
  const code = e?.code;
  if (!code && /TimeoutError|timed out/i.test(e?.message ?? '')) return 'timeout';
  if (!code) return online ? 'server' : 'offline';
  // PostgREST: the access token expired or was revoked and couldn't be renewed.
  if (code === 'PGRST301' || code === 'PGRST303' || /jwt expired/i.test(e?.message ?? '')) return 'signed_out';
  if (code === '42501') return 'forbidden';
  if (code === '28P01') return 'wrong_pin';
  if (code === 'P0001') return (e?.message ?? 'server').trim();
  if (code.startsWith('22')) return /^[a-z_]+(:[a-z0-9_]+)*$/.test(e?.message ?? '') ? e!.message! : 'invalid';
  if (code === '23505') return 'duplicate';
  return 'server';
}

/** Some RPCs answer {"error": code} instead of raising, so what they record (a wrong PIN try) is kept. */
export function rpcOutcome<T>(data: unknown): { ok: true; data: T } | { ok: false; error: string } {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const o = data as Record<string, unknown>;
    if (Object.keys(o).length === 1 && typeof o.error === 'string') return { ok: false, error: o.error };
  }
  return { ok: true, data: data as T };
}

const sorted = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().reduce<Record<string, unknown>>((a, k) => ((a[k] = o[k]), a), {}));

export const CACHE_PREFIX = 'gp-cache:';
export const cacheKey = (app: AppKind, fn: string, args: Record<string, unknown>) => `${CACHE_PREFIX}${app}:${fn}:${sorted(args)}`;

// When each cached answer was loaded, in one map per app (so key scans by RPC name see only data).
const savedKey = (app: AppKind) => `${CACHE_PREFIX}${app}:@saved`;
export function markSaved(app: AppKind, ck: string, now = Date.now()) {
  let m: Record<string, number> = {};
  try { m = JSON.parse(localStorage.getItem(savedKey(app)) ?? '{}') as Record<string, number>; } catch { /* reset */ }
  m[ck] = now;
  localStorage.setItem(savedKey(app), JSON.stringify(m));
}
export function savedAt(app: AppKind, ck: string): number | undefined {
  try { return (JSON.parse(localStorage.getItem(savedKey(app)) ?? '{}') as Record<string, number>)[ck]; } catch { return undefined; }
}

/** Remove cached page data (on sign-out). */
export function clearDataCache(app?: AppKind) {
  const prefix = app ? `${CACHE_PREFIX}${app}:` : CACHE_PREFIX;
  for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k);
}

/** A read whose previous answer is hidden while a new request loads, for screens where the answer must match its labels (reports). */
export function freshOnly<Q extends { data?: unknown; loading: boolean }>(q: Q): Q {
  return q.loading ? { ...q, data: undefined } : q;
}
