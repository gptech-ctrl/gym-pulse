'use client';

import { useEffect } from 'react';
import { createOutbox, retryLater, type FlushResult, type OutboxItem } from '@/lib/data/outbox';
import { useToast } from '@/components/ui/Toast';
import { FLUSH_MESSAGE, requestBackgroundSync } from '@/lib/pwa/bgsync';
import { memberCall } from './data';

export const OUTBOX_EVENT = 'gp-member-outbox';
// One queue per signed-in account, so a write made offline is never sent as someone else who signs in on the same phone.
let owner: string | null = null;
const boxes = new Map<string, ReturnType<typeof createOutbox>>();
const outbox = () => {
  if (!owner) return null;
  let b = boxes.get(owner);
  if (!b) boxes.set(owner, (b = createOutbox(localStorage, `gp-outbox-member:${owner}`)));
  return b;
};
export const setOutboxOwner = (userId: string | null) => { owner = userId; };

export const pendingWrites = (): OutboxItem[] => (typeof window === 'undefined' ? [] : outbox()?.pending() ?? []);

/** Send now; if offline, keep it on the phone and report `queued`. Other errors come back as they are. */
export async function sendOrQueue<T = unknown>(key: string, fn: string, args: Record<string, unknown>) {
  const r = await memberCall<T>(fn, args);
  const box = outbox();
  if (!r.ok && retryLater(r.error) && box) {
    box.enqueue({ key, fn, args });
    window.dispatchEvent(new CustomEvent(OUTBOX_EVENT));
    void requestBackgroundSync('member');
    return { ok: true as const, queued: true as const };
  }
  return r.ok ? { ok: true as const, queued: false as const, data: r.data } : r;
}

export async function flushWrites(): Promise<FlushResult> {
  const box = outbox();
  if (!box) return { sent: 0, results: new Map(), failed: [] };
  const r = await box.flush((fn, args) => memberCall(fn, args));
  if (r.sent || r.failed.length) window.dispatchEvent(new CustomEvent<FlushResult>(OUTBOX_EVENT, { detail: r }));
  return r;
}

/**
 * In the member shell: send what's waiting on load, when the phone comes back online, and every 30 s while
 * something is still waiting (a connection that is up but not working yet). Tells the member if the gym refused any.
 */
export function useOutboxSync(userId: string | null) {
  const toast = useToast();
  setOutboxOwner(userId);
  useEffect(() => {
    if (!userId) return;
    const go = async () => {
      if (!navigator.onLine || !pendingWrites().length) return;
      const r = await flushWrites();
      if (r.failed.length) toast({ text: "Some changes made offline couldn't be saved. Check today's workout and diet." });
    };
    // Background Sync: the worker relays its `sync` event (connection back) as a message.
    const onSync = (e: MessageEvent) => { if ((e.data as { type?: string } | null)?.type === FLUSH_MESSAGE) void go(); };
    void go();
    window.addEventListener('online', go);
    navigator.serviceWorker?.addEventListener('message', onSync);
    const t = setInterval(go, 30_000);
    return () => { window.removeEventListener('online', go); navigator.serviceWorker?.removeEventListener('message', onSync); clearInterval(t); };
  }, [userId, toast]);
}
