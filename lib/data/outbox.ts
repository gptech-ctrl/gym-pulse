/**
 * Writes made while offline, kept on the phone and sent when the connection is back (spec §10: sets, meal ticks, water).
 * One entry per key — a later change to the same thing replaces the earlier one — so each is sent once.
 * The server side is idempotent too (save_sets upserts on client_id; ticks and water are set, not added).
 */
export type OutboxItem = { key: string; fn: string; args: Record<string, unknown> };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Result = { ok: true; data: unknown } | { ok: false; error: string };
export type FlushResult = { sent: number; results: Map<string, unknown>; failed: { key: string; error: string }[] };

/** Errors worth keeping a write for: no connection, a connection that isn't working yet (captive portal, 5xx), or too slow. */
export const retryLater = (code: string) => code === 'offline' || code === 'server' || code === 'timeout';

export function createOutbox(store: Store, storageKey: string) {
  let running: Promise<FlushResult> | null = null;
  const read = (): OutboxItem[] => {
    try { return JSON.parse(store.getItem(storageKey) ?? '[]') as OutboxItem[]; } catch { return []; }
  };
  const write = (items: OutboxItem[]) => (items.length ? store.setItem(storageKey, JSON.stringify(items)) : store.removeItem(storageKey));

  function enqueue(item: OutboxItem) {
    const items = read();
    const i = items.findIndex((x) => x.key === item.key);
    if (i >= 0) items[i] = item; else items.push(item);
    write(items);
  }

  async function run(call: (fn: string, args: Record<string, unknown>) => Promise<Result>): Promise<FlushResult> {
    const out: FlushResult = { sent: 0, results: new Map(), failed: [] };
    for (;;) {
      const next = read()[0];
      if (!next) break;
      const r = await call(next.fn, next.args);
      // No connection, one that isn't working yet, or too slow: keep it and try later.
      if (!r.ok && retryLater(r.error)) break;
      // Remove by key only if it wasn't changed while the request was in flight.
      write(read().filter((x) => !(x.key === next.key && JSON.stringify(x.args) === JSON.stringify(next.args))));
      if (r.ok) { out.sent++; out.results.set(next.key, r.data); } else out.failed.push({ key: next.key, error: r.error });
    }
    return out;
  }

  return {
    enqueue,
    pending: read,
    flush(call: (fn: string, args: Record<string, unknown>) => Promise<Result>): Promise<FlushResult> {
      running ??= run(call).finally(() => { running = null; });
      return running;
    },
  };
}
