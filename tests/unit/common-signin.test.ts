import { describe, expect, it } from 'vitest';
import { gymCodeFrom, signinTarget } from '@/lib/site/signin';
import { parsePublicEnv } from '@/lib/env';

describe('gymCodeFrom (what someone types or pastes as their gym)', () => {
  it('a plain code, any case and spacing', () => {
    expect(gymCodeFrom('  NewGym ')).toBe('newgym');
  });
  it('a pasted gym link with ?gym=', () => {
    expect(gymCodeFrom('https://gptech-ctrl.github.io/gym-pulse/m/?gym=FlexZone')).toBe('flexzone');
    expect(gymCodeFrom('gptech-ctrl.github.io/gym-pulse/m/?gym=flexzone')).toBe('flexzone');
  });
  it('a pasted gym subdomain on the real domain', () => {
    expect(gymCodeFrom('flexzone.gympulse.app', 'gympulse.app')).toBe('flexzone');
    expect(gymCodeFrom('https://flexzone.gympulse.app/m/', 'gympulse.app')).toBe('flexzone');
  });
  it('nothing usable: null', () => {
    expect(gymCodeFrom('')).toBeNull();
    expect(gymCodeFrom('a')).toBeNull();
    expect(gymCodeFrom('iron temple!')).toBeNull();
  });
});

describe('signinTarget (where the common sign-in sends you)', () => {
  it('shared static site: that app\'s sign-in under the site path, with ?gym=', () => {
    const o = { staticSite: true, hostname: 'gptech-ctrl.github.io', rootDomain: 'gptech-ctrl.github.io', basePath: '/gym-pulse' };
    expect(signinTarget('m', 'newgym', o)).toBe('/gym-pulse/m/signin/?gym=newgym');
    expect(signinTarget('t', 'newgym', o)).toBe('/gym-pulse/t/signin/?gym=newgym');
    expect(signinTarget('admin', 'newgym', { ...o, basePath: '' })).toBe('/admin/signin/?gym=newgym');
  });
  it('real domain: the gym\'s own subdomain', () => {
    expect(signinTarget('m', 'newgym', { staticSite: false, hostname: 'gympulse.app', rootDomain: 'gympulse.app', basePath: '' }))
      .toBe('https://newgym.gympulse.app/m/signin/');
  });
  it('localhost or a preview: ?gym= on this host', () => {
    expect(signinTarget('admin', 'newgym', { staticSite: false, hostname: 'localhost', rootDomain: 'gympulse.app', basePath: '' }))
      .toBe('/admin/signin/?gym=newgym');
  });
});

describe('contact details on the home page', () => {
  it('come from the build settings; the email falls back to the one the legal pages use, the phone is absent', () => {
    expect(parsePublicEnv({}).contactEmail).toBe('support@gympulse.app');
    expect(parsePublicEnv({}).contactPhone).toBeNull();
    const e = parsePublicEnv({ NEXT_PUBLIC_CONTACT_EMAIL: ' hello@mygym.in ', NEXT_PUBLIC_CONTACT_PHONE: '+91 98765 43210' });
    expect(e.contactEmail).toBe('hello@mygym.in');
    expect(e.contactPhone).toBe('+919876543210');
    expect(parsePublicEnv({}).contactOffice).toBeNull();
    expect(parsePublicEnv({ NEXT_PUBLIC_CONTACT_OFFICE: ' Kochi, Kerala · Mon–Sat ' }).contactOffice).toBe('Kochi, Kerala · Mon–Sat');
  });
});
