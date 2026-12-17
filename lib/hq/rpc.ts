'use client';

import { useCallback, useEffect, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { rpcError, rpcOutcome } from '@/lib/data/rpc-core';
import { supabaseHq } from '@/lib/supabase/client';

export type HqResult<T> = { ok: true; data: T } | { ok: false; error: string };
export const HQ_EXPIRED_EVENT = 'gp-hq-expired';

/** One HQ RPC. The console never caches answers: every page reads live from the database. */
export async function hqRpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<HqResult<T>> {
  try {
    const { data, error } = await (supabaseHq().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>)(fn, args);
    if (error) {
      const code = error.message === 'hq_denied' || error.message === 'mfa_required' ? error.message : rpcError(error, navigator.onLine);
      if (code === 'signed_out' || error.message === 'mfa_required') window.dispatchEvent(new CustomEvent(HQ_EXPIRED_EVENT));
      return { ok: false, error: code };
    }
    return rpcOutcome<T>(data);
  } catch {
    return { ok: false, error: navigator.onLine ? 'server' : 'offline' };
  }
}

/** An HQ Edge Function (hq-create-gym, hq-invite-admin). */
export async function hqFn<T extends object>(fn: string, body: object): Promise<HqResult<T>> {
  const { data, error } = await supabaseHq().functions.invoke(fn, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const j = (await error.context.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: String(j.error ?? 'server') };
    }
    return { ok: false, error: navigator.onLine ? 'server' : 'offline' };
  }
  return { ok: true, data: data as T };
}

export type HqState<T> = { data?: T; error?: string; loading: boolean; reload: () => void };

/** Read hook for a console page (null fn: don't load). */
export function useHqRpc<T>(fn: string | null, args: Record<string, unknown> = {}): HqState<T> {
  const key = JSON.stringify(args);
  const [tick, setTick] = useState(0);
  const want = `${fn}|${key}|${tick}`;
  const [got, setGot] = useState<{ key: string; data?: T; error?: string } | null>(null);
  useEffect(() => {
    if (!fn) return;
    let alive = true;
    void hqRpc<T>(fn, JSON.parse(key) as Record<string, unknown>).then((r) => {
      if (alive) setGot(r.ok ? { key: want, data: r.data } : { key: want, error: r.error });
    });
    return () => { alive = false; };
  }, [fn, key, want]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = got?.key === want;
  return { data: got?.data, error: fresh ? got?.error : undefined, loading: !fresh, reload };
}
