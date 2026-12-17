'use client';

import { forgetReads } from '@/lib/data/read-cache';
import { withBase } from '@/lib/base-path';
import { useCallback, useEffect, useState } from 'react';
import { env } from '@/lib/env';
import { clearUserCaches } from '@/lib/pwa/register';
import { APP_PATH, type AppKind } from '@/lib/types';
import type { AuthBackend, Session } from './backend';
import { isLive, markLive } from './live';
import { clearDataCache } from '@/lib/data/rpc-core';
import { supabaseBackend } from './supabase-backend';

export function getAuthBackend(): AuthBackend {
  return supabaseBackend;
}

const cacheKey = (app: AppKind) => `gp-session-${app}`;
const stayKey = (app: AppKind) => `gp-stay-${app}`;

/** "Stay signed in for 30 days" unticked → the session ends when the browser is closed. */
export function rememberStay(app: AppKind, stay: boolean) {
  localStorage.setItem(stayKey(app), stay ? '1' : '0');
  markLive(app);
}

export function cacheSession(app: AppKind, s: Session | null) {
  if (s) localStorage.setItem(cacheKey(app), JSON.stringify(s));
  else localStorage.removeItem(cacheKey(app));
}

let signingOut = false;
/** True once this tab chose to sign out: the route guard then goes to plain sign-in, with no way back. */
export const isSigningOut = () => signingOut;

export async function signOut(app: AppKind) {
  signingOut = true;
  // While still signed in: remove this phone's push subscription so the next person on it gets nothing.
  // Best effort and time-limited, so sign-out never hangs offline.
  await Promise.race([
    import('@/lib/pwa/push').then((m) => m.turnPushOff(app)).catch(() => undefined),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  cacheSession(app, null);
  clearDataCache(app);
  forgetReads();
  localStorage.removeItem(stayKey(app));
  await getAuthBackend().signOut(app).catch(() => undefined);
  await clearUserCaches().catch(() => undefined);
}

/**
 * Sign out, then load the sign-in page once. One full navigation, not router.replace plus a session refresh:
 * the two raced (the route guard's own redirect could land after the sign-in page had loaded).
 */
export async function signOutAndLeave(app: AppKind) {
  await signOut(app);
  location.replace(withBase(`/${APP_PATH[app]}/signin/`));
}

export type SessionState = { status: 'loading' } | { status: 'none' } | { status: 'ready'; session: Session };

/**
 * The signed-in user for this app. Offline, falls back to the last known session so installed apps open
 * without a network (Supabase keeps its own tokens; this is only the display copy).
 */
export function useSession(app: AppKind, slug: string): SessionState & { refresh: () => void } {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (localStorage.getItem(stayKey(app)) === '0' && !isLive(document.cookie, app)) await signOut(app);
      let s: Session | null;
      try {
        s = await getAuthBackend().getSession(app, slug);
        cacheSession(app, s);
      } catch {
        const cached = localStorage.getItem(cacheKey(app));
        s = cached ? (JSON.parse(cached) as Session) : null;
      }
      if (alive) setState(s && s.gymSlug === slug ? { status: 'ready', session: s } : { status: 'none' });
    })();
    return () => {
      alive = false;
    };
  }, [app, slug, tick]);

  // Loading first, so a guard never sees the stale "signed out" state between sign-in and navigation.
  const refresh = useCallback(() => {
    setState({ status: 'loading' });
    setTick((t) => t + 1);
  }, []);
  return { ...state, refresh };
}
