import type { MetadataRoute } from 'next';
import { withBase } from '@/lib/base-path';
import { APP_PATH, type AppKind, type GymPublic } from '@/lib/types';

type Manifest = MetadataRoute.Manifest & { id: string; display_override?: string[] };

const META: Record<AppKind, { suffix: string; description: string; orientation: 'portrait' | 'any'; shortcuts: [string, string][]; shots: [string, string] }> = {
  member: {
    suffix: 'Fitness',
    description: 'Workouts, diet, check-in and membership',
    orientation: 'portrait',
    shortcuts: [['Check in', '/m/?action=checkin'], ["Today's workout", '/m/workout/']],
    shots: ['Home: streak, today’s workout and check-in', 'Home on a tablet or computer'],
  },
  trainer: {
    suffix: 'Coach',
    description: 'Members, plans, check-ins and daily tasks',
    orientation: 'portrait',
    shortcuts: [['Today', '/t/'], ['Add member', '/t/add-member/'], ['Collect fee', '/t/collect-fee/']],
    shots: ['Today: members to call, sessions and tasks', 'Today on a tablet or computer'],
  },
  admin: {
    suffix: 'Admin',
    description: 'Dashboard, members, fees and reports',
    orientation: 'any',
    shortcuts: [['Collect fee', '/admin/collect-fee/'], ['Members', '/admin/members/'], ['Dashboard', '/admin/']],
    shots: ['Dashboard on a phone', 'Dashboard: collections, check-ins and dues'],
  },
};

/** "Iron Temple Fitness" → base "Iron Temple"; the app name is base + suffix. */
function baseName(gym: GymPublic): string {
  return gym.shortName || gym.name;
}

export function appColor(app: AppKind, gym: GymPublic): string {
  return app === 'trainer' ? gym.trainerColor : app === 'member' ? gym.memberColor : '#16181D';
}

export function buildManifest(app: AppKind, gym: GymPublic): Manifest {
  const p = APP_PATH[app];
  const meta = META[app];
  const color = appColor(app, gym);
  const name = app === 'member' ? gym.name : `${baseName(gym)} ${meta.suffix}`;
  return {
    id: withBase(`/${p}/?gym=${gym.slug}`),
    name,
    short_name: baseName(gym),
    description: meta.description,
    start_url: withBase(`/${p}/?source=pwa`),
    scope: withBase(`/${p}/`),
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: meta.orientation,
    theme_color: color,
    background_color: color,
    icons: [
      { src: withBase(`/icons/${p}/192.png`), sizes: '192x192', type: 'image/png' },
      { src: withBase(`/icons/${p}/512.png`), sizes: '512x512', type: 'image/png' },
      { src: withBase(`/icons/${p}/512-maskable.png`), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: meta.shortcuts.map(([n, url]) => ({ name: n, url: withBase(url) })),
    // Generic demo-gym screens (public/screenshots, made by tests/e2e/zz-screenshots.spec.ts).
    screenshots: [
      { src: withBase(`/screenshots/${p}-narrow.png`), sizes: '786x1704', type: 'image/png', form_factor: 'narrow', label: meta.shots[0] },
      { src: withBase(`/screenshots/${p}-wide.png`), sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: meta.shots[1] },
    ],
  };
}
