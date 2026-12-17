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
