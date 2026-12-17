'use client';

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { FLUSH_MESSAGE, requestBackgroundSync } from '@/lib/pwa/bgsync';
import { createOutbox, type FlushResult, type OutboxItem, retryLater } from '@/lib/data/outbox';
import { supabaseBrowser } from '@/lib/supabase/client';
import { tickSender } from '@/lib/trainer/ticks';
import { dataUrlToBlob } from '@/lib/trainer/photo';
import { useToast } from '@/components/ui/Toast';
import { trainerCall } from './data';

export const CHECKLIST_EVENT = 'gp-trainer-outbox';
// One queue per signed-in account (a shared front-desk phone never sends one person's ticks as another).
let owner: string | null = null;
const boxes = new Map<string, ReturnType<typeof createOutbox>>();
const outbox = () => {
  if (!owner) return null;
  let b = boxes.get(owner);
  if (!b) boxes.set(owner, (b = createOutbox(localStorage, `gp-outbox-trainer:${owner}`)));
  return b;
};
export const setTickOwner = (userId: string | null) => { owner = userId; };

async function upload(path: string, dataUrl: string) {
  try {
    const blob = dataUrlToBlob(dataUrl);
    // Raw bytes with their type (a Blob would be sent as multipart form data).
    const { error } = await supabaseBrowser('trainer').storage.from('checklists').upload(path, await blob.arrayBuffer(), { upsert: true, contentType: blob.type || 'image/jpeg' });
    if (!error) return { ok: true as const };
    const status = Number((error as { statusCode?: string | number }).statusCode ?? 0);
    if (!navigator.onLine) return { ok: false as const, error: 'offline' };
    if (status === 403) return { ok: false as const, error: 'forbidden' };
    if (status === 413) return { ok: false as const, error: 'photo_too_big' };
    return { ok: false as const, error: 'server' };
  } catch {
    return { ok: false as const, error: navigator.onLine ? 'server' : 'offline' };
  }
}

const send = tickSender({ upload, rpc: (fn, args) => trainerCall(fn, args) });

const subscribe = (cb: () => void) => {
  window.addEventListener(CHECKLIST_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(CHECKLIST_EVENT, cb); window.removeEventListener('storage', cb); };
};

/**
 * Ticks waiting on this phone, kept up to date as they are queued and sent. `onSent` runs after a flush sends or
 * drops any (so the page reloads the checklist from the gym).
 */
export function usePendingTicks(onSent?: () => void): OutboxItem[] {
  const raw = useSyncExternalStore(subscribe, () => (owner ? localStorage.getItem(`gp-outbox-trainer:${owner}`) ?? '' : ''), () => '');
  const items = useMemo(() => { try { return raw ? (JSON.parse(raw) as OutboxItem[]) : []; } catch { return []; } }, [raw]);
  const cb = useRef(onSent);
  useEffect(() => { cb.current = onSent; });
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent<FlushResult | undefined>).detail; if (d && (d.sent || d.failed.length)) cb.current?.(); };
    window.addEventListener(CHECKLIST_EVENT, h);
    return () => window.removeEventListener(CHECKLIST_EVENT, h);
  }, []);
  return items;
}

/** The queued tick for a task on a day, if any: `done` is what it will set. */
export function waitingTick(items: OutboxItem[], taskId: string, day: string): { done: boolean } | null {
  const it = items.find((i) => { const p = i.args.p as { task_id?: string; day?: string } | undefined; return p?.task_id === taskId && p.day === day; });
  return it ? { done: (it.args.p as { done?: boolean }).done !== false } : null;
}

export const pendingTicks = (): OutboxItem[] => (typeof window === 'undefined' ? [] : outbox()?.pending() ?? []);

/** Tick (or untick) now; with no connection, keep it (and its photo) on the phone and report `queued`. */
export async function tickOrQueue(key: string, p: Record<string, unknown>, photo?: string) {
  const args: Record<string, unknown> = photo ? { p, photo } : { p };
  const box = outbox();
  // An earlier change to the same task is still waiting: replace it so the latest one wins, then try to send.
  if (box?.pending().some((i) => i.key === key)) {
    box.enqueue({ key, fn: 'tick_task', args });
    window.dispatchEvent(new CustomEvent(CHECKLIST_EVENT));
    void requestBackgroundSync('trainer');
    void flushTicks();
    return { ok: true as const, queued: true as const };
  }
  const r = await send('tick_task', args);
  if (!r.ok && retryLater(r.error) && box) {
    box.enqueue({ key, fn: 'tick_task', args });
    window.dispatchEvent(new CustomEvent(CHECKLIST_EVENT));
    void requestBackgroundSync('trainer');
    return { ok: true as const, queued: true as const };
  }
  return r.ok ? { ok: true as const, queued: false as const, data: r.data } : r;
}

export async function flushTicks(): Promise<FlushResult> {
  const box = outbox();
  if (!box) return { sent: 0, results: new Map(), failed: [] };
  const r = await box.flush(send);
  if (r.sent || r.failed.length) window.dispatchEvent(new CustomEvent<FlushResult>(CHECKLIST_EVENT, { detail: r }));
  return r;
}

/** In the trainer shell: send waiting ticks on load, when back online, and every 30 s while any wait. */
export function useChecklistSync(userId: string | null) {
  const toast = useToast();
  setTickOwner(userId);
  useEffect(() => {
    if (!userId) return;
    const go = async () => {
      if (!navigator.onLine || !pendingTicks().length) return;
      const r = await flushTicks();
      if (r.failed.length) toast({ text: "Some checklist ticks made offline couldn't be saved. Check the checklist." });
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
