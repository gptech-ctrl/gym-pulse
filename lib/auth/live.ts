import type { AppKind } from '@/lib/types';

// "Stay signed in" unticked: a cookie with no expiry lives until the browser closes and is shared by all tabs.
export const liveCookie = (app: AppKind) => `gp-live-${app}`;

export function isLive(cookie: string, app: AppKind): boolean {
  return cookie.split(';').some((c) => c.trim() === `${liveCookie(app)}=1`);
}

export function markLive(app: AppKind) {
  document.cookie = `${liveCookie(app)}=1; path=/; samesite=lax`;
}
