import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { GENERIC_GYM, getGymPublic } from '@/lib/gym-public';
import { appColor } from '@/lib/pwa/manifest';
import type { AppKind } from '@/lib/types';
import { initials } from '@/lib/ui-helpers';

const APPS: Record<string, AppKind | 'hq'> = { m: 'member', t: 'trainer', admin: 'admin', hq: 'hq' };
// Addressed as files (/icons/m/192.png) so a static host serves them as images.
const SIZES: Record<string, { px: number; maskable: boolean }> = {
  '180.png': { px: 180, maskable: false }, // apple-touch-icon
  '192.png': { px: 192, maskable: false },
  '512.png': { px: 512, maskable: false },
  '512-maskable.png': { px: 512, maskable: true },
};

/** Every icon, for the static (GitHub Pages) build. */
export function generateStaticParams() {
  return Object.keys(APPS).flatMap((app) => Object.keys(SIZES).map((size) => ({ app, size })));
}

/** PWA icon drawn from the gym's initials on its app colour (logo support arrives with Storage in Phase 1). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ app: string; size: string }> }) {
  const { app, size } = await ctx.params;
  const kind = APPS[app];
  const spec = SIZES[size];
  // The static build has no request headers: one generic icon set serves every gym there.
  // The HQ console's icon is GymPulse's own; the gym apps draw the gym's.
  const slug = env.staticSite || kind === 'hq' ? null : req.headers.get('x-gym-slug');
  const gym = env.staticSite || kind === 'hq' ? (kind === 'hq' ? { ...GENERIC_GYM, name: 'GymPulse HQ', shortName: 'HQ' } : GENERIC_GYM) : slug ? await getGymPublic(slug) : null;
  if (!kind || !spec || !gym) return new Response('Not found', { status: 404 });

  const bg = kind === 'hq' ? '#101114' : appColor(kind, gym);
  const { px, maskable } = spec;
  const text = initials(gym.shortName || gym.name);
  return new ImageResponse(
    (
      <div style={{ width: px, height: px, display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg, borderRadius: maskable ? 0 : px * 0.22 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: px * (maskable ? 0.6 : 0.8), height: px * (maskable ? 0.6 : 0.8), borderRadius: px, border: `${Math.round(px * 0.035)}px solid #D4FF3A` }}>
          <span style={{ color: '#FFFFFF', fontSize: px * (maskable ? 0.26 : 0.34), fontWeight: 800, letterSpacing: -px * 0.01 }}>{text}</span>
        </div>
      </div>
    ),
    { width: px, height: px, headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=604800', Vary: 'Host, Cookie' } },
  );
}
