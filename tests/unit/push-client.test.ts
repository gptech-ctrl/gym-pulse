import { describe, expect, it } from 'vitest';
import { deepLinkFor, pushAvailability } from '@/lib/pwa/push-core';

describe('deepLinkFor', () => {
  it('keeps a link inside the app scope', () => {
    expect(deepLinkFor('/m/', '/m/membership/')).toBe('/m/membership/');
    expect(deepLinkFor('/admin/', '/admin/approvals/?id=1')).toBe('/admin/approvals/?id=1');
  });
  it('anything else opens the app home', () => {
    expect(deepLinkFor('/m/', '/admin/members/')).toBe('/m/');
    expect(deepLinkFor('/m/', 'https://evil.example/m/')).toBe('/m/');
    expect(deepLinkFor('/m/', '//evil.example/m/')).toBe('/m/');
    expect(deepLinkFor('/t/', null)).toBe('/t/');
    expect(deepLinkFor('/t/', '/t/../admin/')).toBe('/t/');
  });
});

describe('pushAvailability', () => {
  const base = { hasPush: true, hasKey: true, permission: 'default' as NotificationPermission, platform: 'android' as const, standalone: false };
  it('works in a normal browser', () => expect(pushAvailability(base)).toBe('ask'));
  it('iPhone needs the app on the Home Screen first', () => {
    expect(pushAvailability({ ...base, platform: 'ios', hasPush: false })).toBe('ios-install');
    expect(pushAvailability({ ...base, platform: 'ios', standalone: true })).toBe('ask');
  });
  it('blocked in the browser', () => expect(pushAvailability({ ...base, permission: 'denied' })).toBe('denied'));
  it('no server key or no Push API', () => {
    expect(pushAvailability({ ...base, hasKey: false })).toBe('unsupported');
    expect(pushAvailability({ ...base, hasPush: false })).toBe('unsupported');
  });
});
