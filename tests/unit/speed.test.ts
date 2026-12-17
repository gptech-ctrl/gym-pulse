// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
const state = { error: null as { code: string; message: string } | null, delay: 0, n: 0 };
vi.mock('@/lib/supabase/client', () => ({
  supabaseBrowser: () => ({
    rpc: async (fn: string) => {
      calls.push(fn);
      state.n += 1;
      if (state.delay) await new Promise((r) => setTimeout(r, state.delay));
      return { data: state.error ? null : { n: state.n }, error: state.error };
    },
    auth: { getSession: async () => ({ data: { session: { access_token: 'x' } }, error: null }) },
  }),
}));

beforeEach(async () => {
  calls.length = 0;
  state.error = null; state.delay = 0; state.n = 0;
  (await import('@/lib/data/read-cache')).forgetReads();
});

describe('reads: no duplicate requests, stable answers reused briefly', () => {
  it('two identical reads at the same time make one request', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    state.delay = 5;
    const [a, b] = await Promise.all([callRpc('admin', 'portal_plans', { p: 1 }, { read: true }), callRpc('admin', 'portal_plans', { p: 1 }, { read: true })]);
    expect(calls).toEqual(['portal_plans']);
    expect(a).toEqual(b);
  });

  it('a read repeated within 30 s is answered from memory', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    await callRpc('admin', 'portal_plans', {}, { read: true });
    await callRpc('admin', 'portal_plans', {}, { read: true });
    expect(calls).toHaveLength(1);
  });

  it('different arguments, apps or a "fresh" read (Retry, reload) go to the server', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    await callRpc('admin', 'portal_plans', { p_branch: 'a' }, { read: true });
    await callRpc('admin', 'portal_plans', { p_branch: 'b' }, { read: true });
    await callRpc('trainer', 'portal_plans', { p_branch: 'a' }, { read: true });
    await callRpc('admin', 'portal_plans', { p_branch: 'a' }, { read: true, fresh: true });
    expect(calls).toHaveLength(4);
  });

  it('a read older than 30 s is asked again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const { callRpc } = await import('@/lib/data/rpc');
      await callRpc('admin', 'portal_plans', {}, { read: true });
      vi.setSystemTime(Date.now() + 31_000);
      await callRpc('admin', 'portal_plans', {}, { read: true });
      expect(calls).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it('a successful write clears remembered reads; writes are never shared', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    await callRpc('admin', 'portal_plans', {}, { read: true });
    await Promise.all([callRpc('admin', 'save_plan', { a: 1 }), callRpc('admin', 'save_plan', { a: 1 })]);
    await callRpc('admin', 'portal_plans', {}, { read: true });
    expect(calls).toEqual(['portal_plans', 'save_plan', 'save_plan', 'portal_plans']);
  });

  it('a failed read is not remembered', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    state.error = { code: 'XX000', message: 'boom' };
    expect((await callRpc('admin', 'portal_plans', {}, { read: true })).ok).toBe(false);
    state.error = null;
    expect((await callRpc('admin', 'portal_plans', {}, { read: true })).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });
});

describe('timeouts', () => {
  it('a request that times out is reported as "timeout", not a server error', async () => {
    const { rpcError } = await import('@/lib/data/rpc-core');
    expect(rpcError({ code: '', message: 'TimeoutError: The operation timed out.' }, true)).toBe('timeout');
    expect(rpcError({ code: '', message: 'TypeError: Failed to fetch' }, true)).toBe('server');
  });

  it('server calls give up after 20 s, file uploads after 60 s', async () => {
    const { timeoutFor } = await import('@/lib/supabase/timeout');
    expect(timeoutFor('https://x.supabase.co/rest/v1/rpc/portal_plans')).toBe(20_000);
    expect(timeoutFor('https://x.supabase.co/functions/v1/staff-invite')).toBe(20_000);
    expect(timeoutFor('https://x.supabase.co/storage/v1/object/branding/a.webp')).toBe(60_000);
  });

  it('fetchWithTimeout aborts a stalled request with a TimeoutError', async () => {
    vi.useFakeTimers();
    try {
      const { fetchWithTimeout } = await import('@/lib/supabase/timeout');
      const stalled = vi.fn((_: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_r, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      }));
      const p = fetchWithTimeout('https://x.supabase.co/rest/v1/rpc/a', {}, stalled as unknown as typeof fetch);
      const done = expect(p).rejects.toMatchObject({ name: 'TimeoutError' });
      await vi.advanceTimersByTimeAsync(20_000);
      await done;
    } finally { vi.useRealTimers(); }
  });

  it('fetchWithTimeout still honours the caller aborting', async () => {
    const { fetchWithTimeout } = await import('@/lib/supabase/timeout');
    const ctl = new AbortController();
    const seen: AbortSignal[] = [];
    const f = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) => { seen.push(init!.signal!); return new Response('{}'); });
    await fetchWithTimeout('https://x/rest/v1/a', { signal: ctl.signal }, f as unknown as typeof fetch);
    ctl.abort();
    expect(seen[0]!.aborted).toBe(true);
  });
});

describe('search waits for typing to pause', () => {
  afterEach(() => vi.useRealTimers());
  it('useDebounced only passes the value on after 300 ms without changes', async () => {
    vi.useFakeTimers();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useDebounced } = await import('@/lib/states/debounce');
    const seen: string[] = [];
    function Probe({ v }: { v: string }) { seen.push(useDebounced(v, 300)); return null; }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { v: '' })));
    for (const v of ['a', 'ap', 'apa']) {
      await act(async () => root.render(createElement(Probe, { v })));
      await act(async () => { vi.advanceTimersByTime(100); });
    }
    expect(seen.at(-1)).toBe('');
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(seen.at(-1)).toBe('apa');
    expect(new Set(seen)).toEqual(new Set(['', 'apa']));
    await act(async () => root.unmount());
  });
});

describe('photos go up as WebP where the browser can make it', () => {
  it('uses the WebP encoding when the browser produced one, else JPEG', async () => {
    const { pickEncoding } = await import('@/lib/trainer/photo');
    expect(pickEncoding('data:image/webp;base64,AAA', () => 'data:image/jpeg;base64,BBB')).toBe('data:image/webp;base64,AAA');
    // Browsers that can't encode WebP silently return PNG.
    expect(pickEncoding('data:image/png;base64,AAA', () => 'data:image/jpeg;base64,BBB')).toBe('data:image/jpeg;base64,BBB');
  });
  it('the stored file is named after its real type', async () => {
    const { extFor } = await import('@/lib/trainer/photo');
    expect(extFor('image/webp')).toBe('webp');
    expect(extFor('image/jpeg')).toBe('jpg');
    expect(extFor('application/pdf')).toBe('pdf');
  });
});
