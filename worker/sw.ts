/// <reference lib="webworker" />
// One worker source, bundled three times (scripts/build-sw.mjs) into /m/sw.js, /t/sw.js, /admin/sw.js.
// Each copy only controls its own scope.
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate } from 'serwist';
import { deepLinkFor } from '../lib/pwa/push-core';

declare const __APP_PATH__: 'm' | 't' | 'admin' | 'hq';
declare const __BUILD_ID__: string;
declare const __BASE_PATH__: string; // '' or the site's path on its host, e.g. '/gym-pulse' (lib/base-path.ts)
declare const self: ServiceWorkerGlobalScope;

const B = __BASE_PATH__;
const OFFLINE_URL = `${B}/${__APP_PATH__}/offline/`;
// App paths (as notification links are stored: /m/inbox/) are inside SCOPE; the browser sees them under B.
const SCOPE = `/${__APP_PATH__}/`;
const URL_SCOPE = `${B}${SCOPE}`;
const ICON = `${B}/icons/${__APP_PATH__}/192.png`;
const PAGES_CACHE = `pages-${__APP_PATH__}`;

const isSupabase = (url: URL) => url.hostname.endsWith('.supabase.co') || url.pathname.startsWith('/rest/v1') || url.pathname.startsWith('/auth/v1') || url.pathname.startsWith('/functions/v1');

const serwist = new Serwist({
  precacheEntries: [
    { url: OFFLINE_URL, revision: __BUILD_ID__ },
    { url: ICON, revision: __BUILD_ID__ },
  ],
  // New worker waits; the page shows "New version ready · Reload" and posts SKIP_WAITING.
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Authenticated data is never cached by the worker (offline data lives in the per-user query cache).
    { matcher: ({ url }) => isSupabase(url), handler: new NetworkOnly() },
    { matcher: ({ url, request }) => url.pathname.startsWith('/api/') || request.method !== 'GET', handler: new NetworkOnly() },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith(`${B}/_next/static/`),
      handler: new CacheFirst({ cacheName: `static-${__APP_PATH__}`, plugins: [new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 })] }),
    },
    {
      matcher: ({ request }) => request.destination === 'font',
      handler: new CacheFirst({ cacheName: `fonts-${__APP_PATH__}`, plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 })] }),
    },
    {
      matcher: ({ request, url }) => request.destination === 'image' || url.pathname.startsWith(`${B}/icons/`),
      handler: new StaleWhileRevalidate({ cacheName: `images-${__APP_PATH__}`, plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 })] }),
    },
    {
      matcher: ({ url }) => url.pathname.endsWith('/manifest.webmanifest'),
      handler: new StaleWhileRevalidate({ cacheName: `manifest-${__APP_PATH__}` }),
    },
    // App shell pages inside this scope: network first; the cached copy is used only when the network fails.
    // Rule (docs/DECISIONS.md): app pages server-render branding only, never one user's data — that lives in
    // the per-user query cache. Sign-out still clears these caches (CLEAR_USER_CACHES) as a second guard.
    {
      matcher: ({ request, url }) => request.mode === 'navigate' && url.pathname.startsWith(URL_SCOPE),
      handler: new NetworkFirst({
        cacheName: PAGES_CACHE,
        matchOptions: { ignoreSearch: true }, // start_url ?source=pwa and shortcut ?action=… hit the cached page
        plugins: [new ExpirationPlugin({ maxEntries: 50 })],
      }),
    },
  ],
  fallbacks: {
    entries: [{ url: OFFLINE_URL, matcher: ({ request }) => request.destination === 'document' }],
  },
});

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') void self.skipWaiting();
  if (type === 'CLEAR_USER_CACHES') {
    // Sent on sign-out: drop cached pages so the next person on this device never sees them.
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pages-')).map((k) => caches.delete(k))))
        .then(() => event.ports[0]?.postMessage({ ok: true })),
    );
  }
});

// ---- Web Push (§10.7): show the notification; a tap opens its screen inside this installed app.
type PushPayload = { title?: string; body?: string | null; link?: string | null; tag?: string | null; unread?: number };
type BadgeNavigator = WorkerNavigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

self.addEventListener('push', (event) => {
  let p: PushPayload = {};
  try { p = event.data?.json() ?? {}; } catch { p = { title: event.data?.text() }; }
  const nav = self.navigator as BadgeNavigator;
  const badge = typeof p.unread === 'number' && nav.setAppBadge ? (p.unread > 0 ? nav.setAppBadge(p.unread) : nav.clearAppBadge?.()) : undefined;
  event.waitUntil(Promise.all([
    self.registration.showNotification(p.title || 'New message', {
      body: p.body ?? undefined,
      icon: ICON,
      badge: ICON,
      tag: p.tag ?? undefined,
      data: { url: deepLinkFor(SCOPE, p.link) },
    }),
    badge?.catch(() => {}),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = B + deepLinkFor(SCOPE, (event.notification.data as { url?: string } | null)?.url);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).pathname.startsWith(URL_SCOPE));
    if (win) {
      await win.focus();
      await win.navigate(url).catch(() => win.postMessage({ type: 'OPEN', url }));
      return;
    }
    await self.clients.openWindow(url);
  })());
});

// ---- Background Sync (§10.5): the connection is back. Writes need the signed-in session, which lives in the
// page, so tell this app's open windows to send their outbox. No window open → the next start sends it.
type SyncEvent = ExtendableEvent & { tag: string };
self.addEventListener('sync', ((event: SyncEvent) => {
  if (event.tag !== 'outbox') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) if (new URL(w.url).pathname.startsWith(URL_SCOPE)) w.postMessage({ type: 'FLUSH_OUTBOX' });
    }),
  );
}) as EventListener);

serwist.addEventListeners();
