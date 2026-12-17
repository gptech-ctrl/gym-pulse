import { APP_PATH, type AppKind } from '@/lib/types';
import { saveDraft, snapshotFields } from './drafts';
import { appPathname, withBase } from '@/lib/base-path';

/** Where to go after signing in: the `next` page if it's a page of this app (never another site or an auth page). */
export function safeNext(app: AppKind, next: string | null | undefined): string {
  const base = `/${APP_PATH[app]}/`;
  if (!next || !next.startsWith(base) || next.startsWith('//') || next.includes('\\') || /[\r\n]/.test(next)) return base;
  const rest = next.slice(base.length);
  if (/^(signin|reset|forgot|offline|choose)(\/|\?|$)/.test(rest)) return base;
  return next;
}

/** `?next=<page>` to come back to, or nothing when that page is just the app's home. */
export const nextParam = (base: string, page: string) => (page === base ? '' : `?next=${encodeURIComponent(page)}`);

/** The page after sign-in, from the `?next=` in the address bar. */
export function nextFromLocation(app: AppKind): string {
  if (typeof window === 'undefined') return `/${APP_PATH[app]}/`;
  return safeNext(app, new URLSearchParams(location.search).get('next'));
}

function cachedUserId(app: AppKind): string | null {
  try { return (JSON.parse(localStorage.getItem(`gp-session-${app}`) ?? 'null') as { userId?: string } | null)?.userId ?? null; } catch { return null; }
}

let expiring = false;

/**
 * The server said the session is over. Keep what was typed on this page (and anything waiting in the offline
 * outbox, which signing out leaves alone), sign out on this device, and go to sign-in with a way back here.
 */
export async function expireSession(app: AppKind, signOut: (app: AppKind) => Promise<void>) {
  if (expiring) return;
  expiring = true;
  const path = `${appPathname()}${location.search}`;
  try {
    const root = document.querySelector('main') ?? document.body;
    saveDraft(localStorage, { path, userId: cachedUserId(app), at: Date.now(), fields: snapshotFields(root) });
  } catch { /* storage full or blocked: still sign out */ }
  await signOut(app).catch(() => undefined);
  const base = `/${APP_PATH[app]}/`;
  location.replace(withBase(`${base}signin/?expired=1${nextParam(base, path).replace('?', '&')}`));
}
