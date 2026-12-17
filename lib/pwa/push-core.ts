// Pure push helpers, shared by the apps and the service worker bundle (no DOM or Next imports).
import type { Platform } from './install';

/** Where a notification opens: its link if it is a path inside this app's scope, else the app home. */
export function deepLinkFor(scope: string, link: string | null | undefined): string {
  if (!link || !link.startsWith(scope) || link.startsWith('//')) return scope;
  try {
    const u = new URL(link, 'https://x.invalid');
    if (u.origin !== 'https://x.invalid' || !u.pathname.startsWith(scope)) return scope;
    return u.pathname + u.search + u.hash;
  } catch {
    return scope;
  }
}

export type PushAvailability = 'ask' | 'ios-install' | 'denied' | 'unsupported';

/** iPhone gets Web Push only once the app is on the Home Screen (iOS 16.4+), so Safari tabs see no PushManager. */
export function pushAvailability(x: { hasPush: boolean; hasKey: boolean; permission: NotificationPermission; platform: Platform; standalone: boolean }): PushAvailability {
  if ((x.platform === 'ios' || x.platform === 'ios-other-browser') && !x.standalone) return 'ios-install';
  if (!x.hasPush || !x.hasKey) return 'unsupported';
  if (x.permission === 'denied') return 'denied';
  return 'ask';
}
