'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { appPathname, withBase } from '@/lib/base-path';
import { setSupportView } from '@/lib/supabase/client';
import { PORTAL_ROLES, type Session } from '@/lib/auth/backend';
import { isSigningOut, signOut, useSession } from '@/lib/auth/session';
import { SESSION_EXPIRED_EVENT } from '@/lib/data/rpc';
import { expireSession, nextParam } from '@/lib/states/expiry';
import { DraftRestorer } from '@/components/shell/DraftRestorer';
import { PreviewBadge } from '@/components/shell/PreviewBadge';
import { APP_PATH, type AppKind } from '@/lib/types';
import { buttonClass } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { GymPaused, type GymContact } from '@/components/shell/GymPaused';
import { AccountPaused } from '@/components/portal/status/AccountPaused';

type Auth = { app: AppKind; slug: string; session: Session | null; refresh: () => void };
const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const a = useContext(AuthContext);
  if (!a) throw new Error('useAuth outside AuthGate');
  return a;
}

const noop = () => {};

/** Sign-in, forgot, reset and offline pages: gym context only, never gated (the offline fallback must always render). */
export function AuthPublic({ app, slug, children }: { app: AppKind; slug: string; children: React.ReactNode }) {
  return <AuthContext.Provider value={{ app, slug, session: null, refresh: noop }}>{children}<PreviewBadge /></AuthContext.Provider>;
}

/**
 * Client-side route guard for app pages (they never render per-user data on the server). Lives in the (app)
 * route group, so it mounts fresh after sign-in and never sees a stale "signed out" state.
 */
export function AuthGate({ app, slug, gym, children }: { app: AppKind; slug: string; gym: GymContact; children: React.ReactNode }) {
  // Opened from the HQ console's "View as support": this tab's portal reads with the HQ session (before the first read).
  useState(() => {
    if (app === 'admin' && typeof window !== 'undefined' && new URLSearchParams(location.search).get('support') === '1') setSupportView(true);
    return 0;
  });
  const s = useSession(app, slug);
  const base = `/${APP_PATH[app]}/`;
  const session = s.status === 'ready' ? s.session : null;
  const mustReset = !!session?.mustChangePassword;

  // Full navigation, not router.replace: offline, a client-side transition can't fetch the next page's data,
  // while a document request is answered by the service worker (cached sign-in page or the offline page).
  useEffect(() => {
    if (s.status === 'none') location.replace(withBase(`${base}signin/${isSigningOut() ? '' : nextParam(base, appPathname() + location.search)}`));
    else if (mustReset) location.replace(withBase(`${base}reset/?first=1`));
  }, [s.status, mustReset, base]);

  // The server said the session is over (token revoked or expired): keep what was typed, sign in again, come back.
  useEffect(() => {
    const onExpired = (e: Event) => {
      if ((e as CustomEvent<{ app: AppKind }>).detail?.app === app) void expireSession(app, signOut);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [app]);

  let body: React.ReactNode = children;
  if (s.status !== 'ready' || mustReset) body = <GateLoading />;
  else if (session!.paused) body = app === 'admin' && session!.role === 'owner' ? <AccountPaused slug={slug} gymName={gym.name} supportPhone={session!.supportPhone ?? null} /> : <GymPaused gym={gym} />;
  else if (app === 'admin' && !PORTAL_ROLES.includes(session!.role!)) body = <NoPortalAccess />;
  return (
    <AuthContext.Provider value={{ app, slug, session, refresh: s.refresh }}>
      {body}
      {session && <DraftRestorer userId={session.userId} />}
      <PreviewBadge />
    </AuthContext.Provider>
  );
}

function GateLoading() {
  return (
    <div className="mx-auto max-w-[520px] space-y-3 px-4 pt-16" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
  );
}

function NoPortalAccess() {
  return (
    <main className="mx-auto flex max-w-[440px] flex-col gap-4 px-6 pt-24 text-center">
      <h1 className="bc text-[34px]">This account doesn&apos;t have portal access</h1>
      <p className="text-mut">The Gym admin portal is for gym admins, managers and the front desk. Your work is in the trainer app.</p>
      <a className={buttonClass('primary', undefined, true)} href={withBase('/t/')}>Open the trainer app</a>
    </main>
  );
}
