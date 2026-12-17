import { describe, expect, it } from 'vitest';
import { makeAppUrl } from '@/supabase/functions/_shared/site-url.ts';

describe('links in emails (invites, password resets) open the right gym', () => {
  it('with a domain: each gym has its own subdomain', () => {
    expect(makeAppUrl('gympulse.app')('irontemple', '/admin/')).toBe('https://irontemple.gympulse.app/admin/');
  });
  it('with one shared site (GitHub Pages, SITE_URL set): the gym travels in ?gym=', () => {
    expect(makeAppUrl('owner.github.io', 'https://owner.github.io/')('irontemple', '/t/reset/')).toBe('https://owner.github.io/t/reset/?gym=irontemple');
  });
  it('a project site under a path keeps the path', () => {
    expect(makeAppUrl('x', 'https://owner.github.io/gym-pulse')('irontemple', '/admin/')).toBe('https://owner.github.io/gym-pulse/admin/?gym=irontemple');
  });
  it('ignores a SITE_URL that is not an https address', () => {
    expect(makeAppUrl('gympulse.app', 'owner.github.io')('irontemple', '/m/')).toBe('https://irontemple.gympulse.app/m/');
  });
});
