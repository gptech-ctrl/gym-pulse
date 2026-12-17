'use client';

import { withBase } from '@/lib/base-path';
import { APP_PATH, type AppKind } from '@/lib/types';

/**
 * Register this app's worker for its own scope. Calls onUpdate(applyUpdate) when a new
 * version is waiting; applyUpdate() activates it and reloads once.
 */
export async function registerServiceWorker(app: AppKind, onUpdate: (apply: () => void) => void): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const p = APP_PATH[app];
  const reg = await navigator.serviceWorker.register(withBase(`/${p}/sw.js`), { scope: withBase(`/${p}/`) });

  const apply = () => {
    const waiting = reg.waiting;
    if (!waiting) return;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      location.reload();
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  };

  const watch = (w: ServiceWorker | null) => {
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) onUpdate(apply);
    });
  };
  if (reg.waiting && navigator.serviceWorker.controller) onUpdate(apply);
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
  // Check for a new version when the app comes back to the foreground.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => {}));
  return reg;
}

/** Called on sign-out: every worker on this origin drops its cached pages. */
export async function clearUserCaches(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    regs.map(
      (r) =>
        new Promise<void>((resolve) => {
          if (!r.active) return resolve();
          const ch = new MessageChannel();
          ch.port1.onmessage = () => resolve();
          r.active.postMessage({ type: 'CLEAR_USER_CACHES' }, [ch.port2]);
          setTimeout(resolve, 2000);
        }),
    ),
  );
}
