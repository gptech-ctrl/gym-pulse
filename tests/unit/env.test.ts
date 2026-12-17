import { describe, expect, it } from 'vitest';
import { parsePublicEnv } from '@/lib/env';

describe('parsePublicEnv', () => {
  it('applies defaults; with no Supabase the app is not connected', () => {
    const env = parsePublicEnv({});
    expect(env.rootDomain).toBe('gympulse.app');
    expect(env.devGymSlug).toBe('irontemple');
    expect(env.configured).toBe(false);
    expect(env.devPages).toBe(false);
  });
  it('is connected when a Supabase URL and key are set', () => {
    const env = parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'k' });
    expect(env.configured).toBe(true);
    expect(env.supabaseUrl).toBe('https://x.supabase.co');
  });
  it('a URL without a key is not connected', () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co' }).configured).toBe(false);
  });
  it('dev pages only when asked for', () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_DEV_PAGES: '1' }).devPages).toBe(true);
  });
  it('rejects a malformed Supabase URL', () => {
    expect(() => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: 'not a url' })).toThrow();
  });
});
