import 'server-only';
import type { Metadata } from 'next';
import { withBase } from '@/lib/base-path';
import { env } from '@/lib/env';
import { GENERIC_GYM } from '@/lib/gym-public';
import { getRequestGym } from '@/lib/request-gym';
import { appColor, buildManifest } from '@/lib/pwa/manifest';
import { APP_PATH, type AppKind } from '@/lib/types';

/** <head> tags for an installable app: manifest link, iOS web-app tags, icons. */
export async function appMetadata(app: AppKind): Promise<Metadata> {
  const gym = env.staticSite ? GENERIC_GYM : await getRequestGym();
  if (!gym) return { title: 'GymPulse' };
  const p = APP_PATH[app];
  const m = buildManifest(app, gym);
  return {
    title: { default: m.name!, template: `%s · ${m.name}` },
    description: m.description,
    manifest: withBase(`/${p}/manifest.webmanifest`),
    applicationName: m.name,
    appleWebApp: { capable: true, title: m.short_name, statusBarStyle: app === 'member' && gym.memberTheme === 'light' ? 'default' : 'black-translucent' },
    icons: { icon: [{ url: withBase(`/icons/${p}/192.png`), sizes: '192x192', type: 'image/png' }], apple: [{ url: withBase(`/icons/${p}/180.png`), sizes: '180x180' }] },
    other: { 'mobile-web-app-capable': 'yes', 'msapplication-TileColor': appColor(app, gym) },
  };
}
