import { describe, expect, it } from 'vitest';
import { detectPlatform, isSnoozed, snooze, SNOOZE_DAYS } from '@/lib/pwa/install';

const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  iosSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  whatsapp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.1',
  instaAndroid: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 Instagram 300.0',
  ipadDesktopUa: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
};

describe('detectPlatform', () => {
  it('recognises each install path', () => {
    expect(detectPlatform(UA.android)).toBe('android');
    expect(detectPlatform(UA.iosSafari)).toBe('ios');
    expect(detectPlatform(UA.iosChrome)).toBe('ios-other-browser');
    expect(detectPlatform(UA.whatsapp)).toBe('in-app');
    expect(detectPlatform(UA.instaAndroid)).toBe('in-app');
    expect(detectPlatform(UA.desktop)).toBe('desktop');
  });
  it('treats iPadOS (desktop-class UA with touch) as iOS', () => {
    expect(detectPlatform(UA.ipadDesktopUa, 5)).toBe('ios');
    expect(detectPlatform(UA.ipadDesktopUa, 0)).toBe('desktop');
  });
});

describe('install snooze', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it('hides for 7 days, per app', () => {
    const s = mem();
    const now = new Date('2026-12-09T10:00:00Z').getTime();
    expect(SNOOZE_DAYS).toBe(7);
    snooze('member', now, s);
    expect(isSnoozed('member', now + 6 * 864e5, s)).toBe(true);
    expect(isSnoozed('member', now + 7 * 864e5 + 1, s)).toBe(false);
    expect(isSnoozed('admin', now, s)).toBe(false);
  });
  it('ignores a corrupted stored value', () => {
    const s = mem();
    s.setItem('gp-install-snooze-member', 'banana');
    expect(isSnoozed('member', Date.now(), s)).toBe(false);
  });
});

import { markInstalled, wasInstalled } from '@/lib/pwa/install';
describe('installed flag', () => {
  it('remembers per app that the user installed, so the browser tab stops offering it', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(wasInstalled('member', s)).toBe(false);
    markInstalled('member', s);
    expect(wasInstalled('member', s)).toBe(true);
    expect(wasInstalled('trainer', s)).toBe(false);
  });
});
