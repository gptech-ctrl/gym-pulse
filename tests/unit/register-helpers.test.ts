import { describe, expect, it } from 'vitest';
import { portalUrl, slugify } from '@/lib/site/register';

describe('slugify', () => {
  it('makes a web address from the gym name', () => {
    expect(slugify('Flex Zone Fitness')).toBe('flexzonefitness');
    expect(slugify("  Iron-Temple's Gym ")).toBe('iron-templesgym');
    expect(slugify('A')).toBe('');
    expect(slugify('x'.repeat(40))).toHaveLength(30);
    expect(slugify('--ab--')).toBe('ab');
  });
});

describe('portalUrl', () => {
  it('uses the subdomain on the real domain', () => {
    expect(portalUrl('flexzone', 'gympulse.app', 'gympulse.app')).toBe('https://flexzone.gympulse.app/admin/signin/');
    expect(portalUrl('flexzone', 'www.gympulse.app', 'gympulse.app')).toBe('https://flexzone.gympulse.app/admin/signin/');
  });
  it('uses ?gym= anywhere else (localhost, previews)', () => {
    expect(portalUrl('flexzone', 'localhost', 'gympulse.app')).toBe('/admin/signin/?gym=flexzone');
  });
  it('one shared static site (GitHub Pages) has no gym subdomains: ?gym= even on its own host', () => {
    expect(portalUrl('flexzone', 'gptech-ctrl.github.io', 'gptech-ctrl.github.io', true)).toBe('/admin/signin/?gym=flexzone');
  });
});

describe('gymAddress (what the register page shows as the gym\'s address)', () => {
  it('a subdomain on a real domain', async () => {
    const { gymAddress } = await import('@/lib/site/register');
    expect(gymAddress('newgym', { staticSite: false, rootDomain: 'gympulse.app', basePath: '' })).toBe('newgym.gympulse.app');
  });
  it('one shared GitHub Pages site: the site address, its path and ?gym=', async () => {
    const { gymAddress } = await import('@/lib/site/register');
    expect(gymAddress('newgym', { staticSite: true, rootDomain: 'gptech-ctrl.github.io', basePath: '/gym-pulse' })).toBe('gptech-ctrl.github.io/gym-pulse/m/?gym=newgym');
    expect(gymAddress('newgym', { staticSite: true, rootDomain: 'gptech-ctrl.github.io', basePath: '' })).toBe('gptech-ctrl.github.io/m/?gym=newgym');
  });
});

describe('passwordStrength (the bar under the password)', () => {
  it('0 empty, 1 short, 2 six+, 3 eight+ and not only numbers, 4 twelve+ and not only numbers', async () => {
    const { passwordStrength } = await import('@/lib/site/register');
    expect(['', 'ab', 'abcdef', 'abcdefg1', 'abcdefghijk1'].map(passwordStrength)).toEqual([0, 1, 2, 3, 4]);
    expect(passwordStrength('12345678901234')).toBe(2); // only numbers is never strong
  });
});
