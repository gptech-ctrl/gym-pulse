import { describe, expect, it } from 'vitest';
import { buildStatusRequest } from '@/scripts/gym-status-lib';

describe('gym:status', () => {
  it('calls set_gym_status with the service key', () => {
    const r = buildStatusRequest('https://x.supabase.co/', 'k', 'FlexZone', 'active');
    expect(r.url).toBe('https://x.supabase.co/rest/v1/rpc/set_gym_status');
    expect(r.init.method).toBe('POST');
    expect(JSON.parse(r.init.body as string)).toEqual({ p_slug: 'flexzone', p_status: 'active' });
    expect(r.init.headers).toMatchObject({ apikey: 'k', authorization: 'Bearer k', 'content-type': 'application/json' });
  });
  it('refuses anything but pending, active or paused', () => {
    expect(() => buildStatusRequest('https://x.supabase.co', 'k', 'flexzone', 'trial')).toThrow(/pending, active or paused/);
    expect(() => buildStatusRequest('https://x.supabase.co', 'k', '', 'active')).toThrow(/gym/);
  });
});
