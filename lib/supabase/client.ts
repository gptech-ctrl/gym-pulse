'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import type { AppKind } from '@/lib/types';
import type { Database } from './types';
import { fetchWithTimeout } from './timeout';

type ClientKey = AppKind | 'hq';
const clients: Partial<Record<ClientKey, SupabaseClient<Database>>> = {};

const SUPPORT_KEY = 'gp-support-view';
/** GymPulse support viewing a gym's portal: the portal then talks to the database as the signed-in HQ admin. */
export const isSupportView = () => typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SUPPORT_KEY) === '1';
export function setSupportView(on: boolean) {
  if (on) sessionStorage.setItem(SUPPORT_KEY, '1');
  else sessionStorage.removeItem(SUPPORT_KEY);
}

function client(key: ClientKey): SupabaseClient<Database> {
  return (clients[key] ??= createBrowserClient<Database>(env.supabaseUrl!, env.supabaseKey!, { cookieOptions: { name: `sb-gp-${key}` }, global: { fetch: (i, init) => fetchWithTimeout(i, init) } }));
}

/**
 * One client per app; each keeps its session in its own cookie (sb-gp-{app}) so member and staff sessions coexist.
 * In a support view (opened from the HQ console in this tab) the portal uses the HQ session: the database lets an
 * HQ admin with a live support session read that gym, and refuses every write.
 */
export function supabaseBrowser(app: AppKind): SupabaseClient<Database> {
  return client(app === 'admin' && isSupportView() ? 'hq' : app);
}

/** The HQ console's client (cookie sb-gp-hq). */
export function supabaseHq(): SupabaseClient<Database> {
  return client('hq');
}
