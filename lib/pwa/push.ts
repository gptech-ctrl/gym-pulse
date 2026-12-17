'use client';

import { withBase } from '@/lib/base-path';
import { callRpc } from '@/lib/data/rpc';
import { env } from '@/lib/env';
import { APP_PATH, type AppKind } from '@/lib/types';
import { detectPlatform, isStandalone } from './install';
import { pushAvailability, type PushAvailability } from './push-core';

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function pushSupport(): PushAvailability {
  if (typeof window === 'undefined') return 'unsupported';
  return pushAvailability({
    hasPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    hasKey: !!env.vapidPublicKey,
    permission: 'Notification' in window ? Notification.permission : 'default',
    platform: detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
    standalone: isStandalone(),
  });
}

async function registration(app: AppKind): Promise<ServiceWorkerRegistration | null> {
  const p = APP_PATH[app];
  return (await navigator.serviceWorker.getRegistration(withBase(`/${p}/`))) ?? (await navigator.serviceWorker.register(withBase(`/${p}/sw.js`), { scope: withBase(`/${p}/`) }));
}

/** Is this device subscribed for this app (and still allowed)? */
export async function pushIsOn(app: AppKind): Promise<boolean> {
  if (pushSupport() !== 'ask' || Notification.permission !== 'granted') return false;
  const reg = await registration(app);
  return !!(await reg?.pushManager.getSubscription());
}

export type PushOutcome = 'on' | 'denied' | 'failed';

/** Ask the browser (only ever from a tap), subscribe, and save the subscription for the signed-in user. */
export async function turnPushOn(app: AppKind): Promise<PushOutcome> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'denied';
    const reg = await registration(app);
    if (!reg) return 'failed';
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(env.vapidPublicKey!) }));
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    const res = await callRpc(app, 'save_push_subscription', { p_app: app, p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
    return res.ok ? 'on' : 'failed';
  } catch {
    return 'failed';
  }
}

export async function turnPushOff(app: AppKind): Promise<void> {
  const reg = await registration(app).catch(() => null);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await callRpc(app, 'delete_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => {});
}
