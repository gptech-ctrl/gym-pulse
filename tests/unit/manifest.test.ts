import { describe, expect, it } from 'vitest';
import { buildManifest } from '@/lib/pwa/manifest';
import { DEMO_GYMS } from '@/lib/demo/gyms';

const gym = DEMO_GYMS[0]!;

describe('buildManifest', () => {
  it('member app: own id, scope, start_url, name and gym colour', () => {
    const m = buildManifest('member', gym);
    expect(m.id).toBe('/m/?gym=irontemple');
    expect(m.scope).toBe('/m/');
    expect(m.start_url).toBe('/m/?source=pwa');
    expect(m.name).toBe('Iron Temple Fitness');
    expect(m.short_name).toBe('Iron Temple');
    expect(m.display).toBe('standalone');
    expect(m.display_override).toEqual(['standalone', 'minimal-ui']);
    expect(m.orientation).toBe('portrait');
    expect(m.theme_color).toBe('#16181D');
    expect(m.shortcuts?.map((s) => s.url)).toEqual(['/m/?action=checkin', '/m/workout/']);
  });
  it('trainer app: "Coach" name, trainer colour, portrait, its shortcuts', () => {
    const m = buildManifest('trainer', gym);
    expect(m.id).toBe('/t/?gym=irontemple');
    expect(m.scope).toBe('/t/');
    expect(m.name).toBe('Iron Temple Coach');
    expect(m.theme_color).toBe('#7C5CFF');
    expect(m.orientation).toBe('portrait');
    expect(m.shortcuts?.map((s) => s.name)).toEqual(['Today', 'Add member', 'Collect fee']);
  });
  it('owner portal: "Admin" name, any orientation, its shortcuts', () => {
    const m = buildManifest('admin', gym);
    expect(m.id).toBe('/admin/?gym=irontemple');
    expect(m.scope).toBe('/admin/');
    expect(m.name).toBe('Iron Temple Admin');
    expect(m.orientation).toBe('any');
    expect(m.shortcuts?.map((s) => s.name)).toEqual(['Collect fee', 'Members', 'Dashboard']);
  });
  it('has 192, 512 and a maskable 512 icon under the app path', () => {
    const icons = buildManifest('member', gym).icons!;
    expect(icons).toEqual([
      { src: '/icons/m/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/m/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/m/512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
  });
  it('gives each gym a distinct id so a trainer at two gyms can install both', () => {
    expect(buildManifest('trainer', { ...gym, slug: 'powerhouse' }).id).toBe('/t/?gym=powerhouse');
  });
  it('every app has a phone and a wide screenshot for the richer install dialog', () => {
    for (const [app, p] of [['member', 'm'], ['trainer', 't'], ['admin', 'admin']] as const) {
      const shots = buildManifest(app, gym).screenshots ?? [];
      expect(shots.map((x) => x.form_factor)).toEqual(['narrow', 'wide']);
      expect(shots[0]).toMatchObject({ src: `/screenshots/${p}-narrow.png`, sizes: '786x1704', type: 'image/png' });
      expect(shots[1]).toMatchObject({ src: `/screenshots/${p}-wide.png`, sizes: '1280x800', type: 'image/png' });
      expect(shots.every((x) => !!x.label)).toBe(true);
    }
  });
});
