'use client';

import { APP_PATH, type AppKind } from '@/lib/types';

export const SYNC_TAG = 'outbox';
export const FLUSH_MESSAGE = 'FLUSH_OUTBOX';

type SyncReg = ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } };

/**
 * Ask the browser to wake this app's worker when the connection is back (Background Sync, Chrome/Edge/Android).
 * The worker cannot send the writes itself (no session there), so it tells the open app to flush;
 * with no app open, the next start flushes as before.
 */
export async function requestBackgroundSync(app: AppKind): Promise<void> {
  try {
    const reg = (await navigator.serviceWorker?.getRegistration(`/${APP_PATH[app]}/`)) as SyncReg | undefined;
    await reg?.sync?.register(SYNC_TAG);
  } catch { /* unsupported or not allowed: the online / 30 s retries still run */ }
}
