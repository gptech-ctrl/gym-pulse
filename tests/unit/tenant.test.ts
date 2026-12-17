import { describe, expect, it } from 'vitest';
import { isValidSlug, resolveSlug } from '@/lib/tenant';

const base = { rootDomain: 'gympulse.app', devSlug: 'irontemple' };

describe('isValidSlug', () => {
  it('accepts lowercase letters, digits and dashes, 3–30 chars', () => {
    expect(isValidSlug('irontemple')).toBe(true);
    expect(isValidSlug('power-house-2')).toBe(true);
  });
  it('rejects uppercase, underscores, too short or too long', () => {
    expect(isValidSlug('Bad_Slug')).toBe(false);
    expect(isValidSlug('ab')).toBe(false);
    expect(isValidSlug('a'.repeat(31))).toBe(false);
  });
});

describe('resolveSlug', () => {
  it('reads the gym from the subdomain', () => {
    expect(resolveSlug({ ...base, host: 'irontemple.gympulse.app' })).toBe('irontemple');
  });
  it('ignores the port on the host', () => {
    expect(resolveSlug({ ...base, host: 'irontemple.gympulse.app:443' })).toBe('irontemple');
  });
  it('returns null on the bare root domain and on www (public site)', () => {
    expect(resolveSlug({ ...base, host: 'gympulse.app' })).toBeNull();
    expect(resolveSlug({ ...base, host: 'www.gympulse.app' })).toBeNull();
  });
  it('uses the dev slug on localhost', () => {
    expect(resolveSlug({ ...base, host: 'localhost:3000' })).toBe('irontemple');
  });
  it('lets ?gym= override the cookie on localhost', () => {
    expect(resolveSlug({ ...base, host: 'localhost:3000', searchGym: 'powerhouse', cookieGym: 'other' })).toBe('powerhouse');
  });
  it('falls back to the cookie when ?gym= is invalid', () => {
    expect(resolveSlug({ ...base, host: 'localhost:3000', searchGym: 'Bad_Slug', cookieGym: 'powerhouse' })).toBe('powerhouse');
  });
  it('never lets ?gym= override a real subdomain', () => {
    expect(resolveSlug({ ...base, host: 'irontemple.gympulse.app', searchGym: 'powerhouse' })).toBe('irontemple');
  });
  it('rejects an invalid subdomain', () => {
    expect(resolveSlug({ ...base, host: 'x.gympulse.app' })).toBeNull();
  });
});

import { appFromPath } from '@/lib/tenant';
describe('appFromPath', () => {
  it('maps scopes to apps and everything else to the site', () => {
    expect(appFromPath('/m')).toBe('member');
    expect(appFromPath('/m/workout')).toBe('member');
    expect(appFromPath('/t/members/1')).toBe('trainer');
    expect(appFromPath('/admin')).toBe('admin');
    expect(appFromPath('/hq/gyms/')).toBe('hq');
    expect(appFromPath('/hqx')).toBe('site');
    expect(appFromPath('/administrator')).toBe('site');
    expect(appFromPath('/mango')).toBe('site');
    expect(appFromPath('/')).toBe('site');
  });
});

describe('the HQ console', () => {
  it('hq.<root> is never a gym', () => {
    expect(resolveSlug({ host: 'hq.gympulse.app', rootDomain: 'gympulse.app', devSlug: '' })).toBeNull();
  });
});
