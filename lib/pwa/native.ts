'use client';

import { useEffect } from 'react';
import { waLink } from '@/lib/portal/share';

type ShareData = { title?: string; text: string; url?: string };
type ShareNav = { share?: (d: ShareData) => Promise<void> };

/**
 * Web Share where the browser has it (phones, Safari, Edge); otherwise WhatsApp click-to-chat with the
 * text and link, to `phone` when given (§10.6).
 */
export async function shareOrWhatsApp(data: ShareData, opts: { phone?: string; nav?: ShareNav; open?: (url: string) => void } = {}): Promise<'shared' | 'cancelled' | 'whatsapp'> {
  const nav = opts.nav ?? (navigator as ShareNav);
  if (nav.share) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  const open = opts.open ?? ((u: string) => window.open(u, '_blank', 'noopener'));
  open(waLink(opts.phone ?? '', data.url ? `${data.text}\n${data.url}` : data.text));
  return 'whatsapp';
}

type BadgeNav = { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/** Unread count on the installed app's icon, where supported (Android Chrome, desktop, iOS 16.4+ Home Screen). */
export async function applyBadge(n: number, nav: BadgeNav = navigator as BadgeNav): Promise<void> {
  try {
    if (n > 0) await nav.setAppBadge?.(n);
    else await nav.clearAppBadge?.();
  } catch { /* not allowed (e.g. not installed) */ }
}

export function useAppBadge(n: number | undefined) {
  useEffect(() => { if (n !== undefined) void applyBadge(n); }, [n]);
}

type WakeLockSentinel = { release: () => Promise<void>; released: boolean };
type WakeNav = { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinel> } };

/** Keeps the screen on while `active` (workout logging). Re-acquired when the app comes back to the front. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    const wl = (navigator as WakeNav).wakeLock;
    if (!active || !wl) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const get = async () => {
      if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      lock = await wl.request('screen').catch(() => null);
      if (gone) void lock?.release();
    };
    const onVis = () => void get();
    void get();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
