import { beforeEach, describe, expect, it, vi } from 'vitest';

const answer = { error: 'offline' };
vi.mock('@/components/member/data', () => ({ memberCall: vi.fn(async () => ({ ok: false, error: answer.error })) }));

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  window: new EventTarget(),
});

const { pendingWrites, sendOrQueue, setOutboxOwner } = await import('@/components/member/outbox');

describe('member outbox', () => {
  beforeEach(() => { store.clear(); answer.error = 'offline'; });

  it('keeps a write that timed out on a slow connection, to send later', async () => {
    setOutboxOwner('user-a');
    answer.error = 'timeout';
    const r = await sendOrQueue('water:2026-12-09', 'set_water', { p_day: '2026-12-09', p_glasses: 3 });
    expect(r).toMatchObject({ ok: true, queued: true });
    expect(pendingWrites()).toHaveLength(1);
  });

  it("keeps each account's offline writes apart", async () => {
    setOutboxOwner('user-a');
    const r = await sendOrQueue('tick:2026-12-09:lunch', 'tick_meal', { p_day: '2026-12-09', p_meal: 'lunch', p_done: true });
    expect(r).toMatchObject({ ok: true, queued: true });
    expect(pendingWrites()).toHaveLength(1);
    setOutboxOwner('user-b');
    expect(pendingWrites()).toHaveLength(0);
    setOutboxOwner('user-a');
    expect(pendingWrites()).toHaveLength(1);
  });

  it('does not queue when nobody is signed in', async () => {
    setOutboxOwner(null);
    const r = await sendOrQueue('water:2026-12-09', 'set_water', { p_day: '2026-12-09', p_glasses: 2 });
    expect(r).toEqual({ ok: false, error: 'offline' });
    expect(store.size).toBe(0);
  });
});
