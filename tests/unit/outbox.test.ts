import { describe, expect, it } from 'vitest';
import { createOutbox } from '@/lib/data/outbox';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
type R = { ok: true; data: unknown } | { ok: false; error: string };

describe('outbox', () => {
  it('keeps only the latest change per key, in first-queued order', () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'set:a', fn: 'save_sets', args: { done: true } });
    o.enqueue({ key: 'set:b', fn: 'save_sets', args: { done: true } });
    o.enqueue({ key: 'set:a', fn: 'save_sets', args: { done: false } });
    expect(o.pending().map((i) => [i.key, i.args.done])).toEqual([['set:a', false], ['set:b', true]]);
  });

  it('sends each item once and empties the queue', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'x', fn: 'f', args: {} });
    const calls: string[] = [];
    const call = async (fn: string): Promise<R> => { calls.push(fn); return { ok: true, data: { log_id: 'L1' } }; };
    const r = await o.flush(call);
    await o.flush(call);
    expect(calls).toEqual(['f']);
    expect(r.sent).toBe(1);
    expect(r.results.get('x')).toEqual({ log_id: 'L1' });
    expect(o.pending()).toEqual([]);
  });

  it('stops and keeps the rest while still offline', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'a', fn: 'f', args: {} });
    o.enqueue({ key: 'b', fn: 'f', args: {} });
    const r = await o.flush(async () => ({ ok: false, error: 'offline' }));
    expect(r.sent).toBe(0);
    expect(o.pending()).toHaveLength(2);
  });

  it('keeps items when the network is up but the request fails (server error)', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'a', fn: 'f', args: {} });
    const r = await o.flush(async () => ({ ok: false, error: 'server' }));
    expect(r.failed).toEqual([]);
    expect(o.pending()).toHaveLength(1);
  });

  it('keeps items when the request timed out (slow connection)', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'a', fn: 'f', args: {} });
    const r = await o.flush(async () => ({ ok: false, error: 'timeout' }));
    expect(r.sent).toBe(0);
    expect(r.failed).toEqual([]);
    expect(o.pending()).toHaveLength(1);
  });

  it('drops an item the server refuses, and reports it', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'a', fn: 'f', args: {} });
    const r = await o.flush(async () => ({ ok: false, error: 'forbidden' }));
    expect(r.failed).toEqual([{ key: 'a', error: 'forbidden' }]);
    expect(o.pending()).toEqual([]);
  });

  it('does not run two flushes at once', async () => {
    const o = createOutbox(mem(), 'k');
    o.enqueue({ key: 'a', fn: 'f', args: {} });
    let n = 0;
    const call = async (): Promise<R> => { n++; await new Promise((r) => setTimeout(r, 10)); return { ok: true, data: null }; };
    await Promise.all([o.flush(call), o.flush(call)]);
    expect(n).toBe(1);
  });
});
