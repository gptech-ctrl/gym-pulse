import { describe, expect, it } from 'vitest';
import { deviceLabel } from '@/lib/auth/device';
import { authErrorCopy } from '@/lib/auth/copy';

describe('deviceLabel', () => {
  it('names Android Chrome and iPhone Safari', () => {
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Windows · Edge');
    expect(deviceLabel('')).toBe('Browser');
  });
});

describe('authErrorCopy', () => {
  it('uses the spec copy', () => {
    expect(authErrorCopy('wrong_code')).toBe("That code doesn't match. Check with the front desk.");
    expect(authErrorCopy('expired', { ends_on: '2026-12-04' })).toBe('Your plan ended on 4 Dec. Renew at the desk to use the app again.');
    expect(authErrorCopy('device_limit', { limit: 2 })).toBe("This code is already used on 2 phones. We've told the gym.");
    expect(authErrorCopy('rate_limited')).toMatch(/Too many tries/);
    expect(authErrorCopy('something_new')).toBe('The server turned this down (something_new). Try again, or ask at the front desk.'); // never a bare "Something went wrong"
  });
});
