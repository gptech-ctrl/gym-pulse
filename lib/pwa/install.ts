import type { AppKind } from '@/lib/types';

export type Platform = 'android' | 'ios' | 'ios-other-browser' | 'in-app' | 'desktop';
export const SNOOZE_DAYS = 7;

type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** Which install instructions to show. maxTouchPoints distinguishes iPadOS (desktop UA) from a Mac. */
export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|; wv\)/i.test(ua)) return 'in-app';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? 'ios-other-browser' : 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

const key = (app: AppKind) => `gp-install-snooze-${app}`;

export function snooze(app: AppKind, now: number, store: KV = localStorage): void {
  store.setItem(key(app), String(now + SNOOZE_DAYS * 864e5));
}

export function isSnoozed(app: AppKind, now: number, store: KV = localStorage): boolean {
  const until = Number(store.getItem(key(app)));
  return Number.isFinite(until) && until > now;
}

/** Already running as an installed app? */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: minimal-ui)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const installedKey = (app: AppKind) => `gp-installed-${app}`;

/** Remember that this app was installed from this browser, so the tab stops offering it. */
export function markInstalled(app: AppKind, store: KV = localStorage): void {
  store.setItem(installedKey(app), '1');
}

export function wasInstalled(app: AppKind, store: KV = localStorage): boolean {
  return store.getItem(installedKey(app)) === '1';
}
