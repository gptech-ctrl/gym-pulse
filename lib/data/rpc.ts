'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { AppKind } from '@/lib/types';
import { previewAnswer, previewState } from '@/lib/states/preview';
import { cacheKey, markSaved, rpcError, rpcOutcome, savedAt } from './rpc-core';
import { forgetReads, sharedRead } from './read-cache';

/** Fired when the server says the session is over; the app shell keeps what was typed and goes to sign-in. */
export const SESSION_EXPIRED_EVENT = 'gp-session-expired';

type Args = Record<string, unknown>;
// Portal RPCs are added per phase; the generated types lag behind, so calls go through this loose signature.
type LooseRpc = (fn: string, args?: Args) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
const rpcOf = (app: AppKind) => {
  const sb = supabaseBrowser(app);
  return sb.rpc.bind(sb) as unknown as LooseRpc;
};

async function hasSession(app: AppKind): Promise<boolean> {
  try {
    return !!(await supabaseBrowser(app).auth.getSession()).data.session;
  } catch {
    return true;
  }
}

export type RpcResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** One RPC call (writes). Errors come back as rpcError codes; see lib/data/copy.ts. */
export async function callRpc<T = unknown>(app: AppKind, fn: string, args: Args = {}, opts: { read?: boolean; fresh?: boolean } = {}): Promise<RpcResult<T>> {
  const real = opts.read
    ? () => sharedRead(cacheKey(app, fn, args), () => sendRpc<T>(app, fn, args), opts.fresh)
    : async () => { const w = await sendRpc<T>(app, fn, args); if (w.ok) forgetReads(); return w; };
  const preview = previewState();
  const r = (preview ? ((await previewAnswer(preview, fn, !!opts.read, real, args)) as RpcResult<T> | null) : null) ?? (await real());
  if (!r.ok && r.error === 'signed_out' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { app } }));
  }
  return r;
}

async function sendRpc<T>(app: AppKind, fn: string, args: Args): Promise<RpcResult<T>> {
  try {
    const { data, error } = await rpcOf(app)(fn, args);
    if (error) {
      const code = rpcError(error, navigator.onLine);
      // A session that couldn't be renewed is dropped by the client, so the call went out without one and was
      // refused: that's an expired session, not a missing permission.
      if (code === 'forbidden' && !(await hasSession(app))) return { ok: false, error: 'signed_out' };
      return { ok: false, error: code };
    }
    return rpcOutcome<T>(data);
  } catch (e) {
    if ((e as { name?: string } | null)?.name === 'TimeoutError') return { ok: false, error: 'timeout' };
    return { ok: false, error: navigator.onLine ? 'server' : 'offline' };
  }
}

export type RpcState<T> = {
  data?: T; error?: string; loading: boolean; offline: boolean; savedAt?: number; reload: () => void;
  /** Names the current request (a new one restarts the "slow connection" seconds). */
  requestKey?: string;
  /** The copy saved on this device from an earlier visit, if any (the lighter option on a slow connection). */
  saved?: () => { data: T; savedAt?: number } | undefined;
};

/**
 * Read hook for a page. Keeps the last good answer per (fn, args) in localStorage so an installed portal
 * opened offline still shows what it last loaded, flagged `offline`.
 */
export function useRpc<T>(app: AppKind, fn: string | null, args: Args = {}): RpcState<T> {
  const argsKey = JSON.stringify(args);
  const [tick, setTick] = useState(0);
  const want = `${fn}|${argsKey}|${tick}`;
  // Each answer is tagged with the request it belongs to; "loading" means the latest request hasn't answered yet.
  const [got, setGot] = useState<{ key: string; data?: T; error?: string; offline: boolean; savedAt?: number } | null>(null);

  useEffect(() => {
    if (!fn) return;
    let alive = true;
    const a = JSON.parse(argsKey) as Args;
    const ck = cacheKey(app, fn, a);
    callRpc<T>(app, fn, a, { read: true, fresh: tick > 0 }).then((r) => {
      if (!alive) return;
      if (r.ok) {
        try { localStorage.setItem(ck, JSON.stringify(r.data)); markSaved(app, ck); } catch { /* storage full: skip caching */ }
        setGot({ key: want, data: r.data, offline: false });
        return;
      }
      const cached = localStorage.getItem(ck);
      if (r.error === 'offline' && cached) setGot({ key: want, data: JSON.parse(cached) as T, offline: true, savedAt: savedAt(app, ck) });
      else setGot({ key: want, error: r.error, offline: r.error === 'offline' });
    });
    return () => {
      alive = false;
    };
  }, [app, fn, argsKey, want, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const saved = useCallback(() => {
    if (!fn) return undefined;
    const ck = cacheKey(app, fn, JSON.parse(argsKey) as Args);
    const c = localStorage.getItem(ck);
    return c ? { data: JSON.parse(c) as T, savedAt: savedAt(app, ck) } : undefined;
  }, [app, fn, argsKey]);
  const fresh = got?.key === want;
  // While reloading (e.g. after a branch change) the previous answer stays visible; `loading` says it's stale.
  return { data: got?.data, error: fresh ? got.error : undefined, loading: !fresh, offline: got?.offline ?? false, savedAt: got?.savedAt, reload, requestKey: want, saved };
}
