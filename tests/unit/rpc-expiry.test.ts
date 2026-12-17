// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

const state = { session: null as object | null, error: { code: '42501', message: 'forbidden' } as { code: string; message: string } | null };
vi.mock('@/lib/supabase/client', () => ({
  supabaseBrowser: () => ({
    rpc: async () => ({ data: null, error: state.error }),
    auth: { getSession: async () => ({ data: { session: state.session }, error: null }) },
  }),
}));

describe('an expired session on a call', () => {
  it('is reported as signed_out (and the shell is told) when the client has no session left', async () => {
    const { callRpc, SESSION_EXPIRED_EVENT } = await import('@/lib/data/rpc');
    const seen: unknown[] = [];
    window.addEventListener(SESSION_EXPIRED_EVENT, (e) => seen.push((e as CustomEvent).detail));
    state.session = null;
    expect(await callRpc('admin', 'members_list')).toEqual({ ok: false, error: 'signed_out' });
    expect(seen).toEqual([{ app: 'admin' }]);
  });

  it('stays forbidden for a signed-in account without the permission', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    state.session = { access_token: 'x' };
    expect(await callRpc('admin', 'members_list')).toEqual({ ok: false, error: 'forbidden' });
  });

  it('a revoked token (PGRST301) is signed_out even with a session object', async () => {
    const { callRpc } = await import('@/lib/data/rpc');
    state.session = { access_token: 'x' };
    state.error = { code: 'PGRST301', message: 'JWT expired' };
    expect(await callRpc('admin', 'members_list')).toEqual({ ok: false, error: 'signed_out' });
  });
});
