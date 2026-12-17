import { describe, expect, it, vi } from 'vitest';
import { isLive } from '@/lib/auth/live';

vi.mock('@/lib/supabase/client', () => ({
  supabaseBrowser: () => ({
    auth: { getSession: async () => ({ data: { session: null }, error: Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError' }) }) },
  }),
}));

describe('supabase getSession offline', () => {
  it('throws on an auth error so the cached session is used instead of signing the user out', async () => {
    const { supabaseBackend } = await import('@/lib/auth/supabase-backend');
    await expect(supabaseBackend.getSession('member', 'irontemple')).rejects.toThrow();
  });
});

describe('stay-signed-in marker', () => {
  it('is a browser-session cookie shared by every tab', () => {
    expect(isLive('a=1; gp-live-admin=1; b=2', 'admin')).toBe(true);
    expect(isLive('gp-live-trainer=1', 'admin')).toBe(false);
    expect(isLive('', 'admin')).toBe(false);
  });
});
