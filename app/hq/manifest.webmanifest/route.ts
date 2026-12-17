import { withBase } from '@/lib/base-path';

export const dynamic = 'force-static';

/** The HQ console's install file (scope /hq/). */
export function GET() {
  return new Response(JSON.stringify({
    id: withBase('/hq/'), name: 'GymPulse HQ', short_name: 'GymPulse HQ', description: 'GymPulse super admin console',
    start_url: withBase('/hq/?source=pwa'), scope: withBase('/hq/'), display: 'standalone', orientation: 'any',
    theme_color: '#101114', background_color: '#101114',
    icons: [
      { src: withBase('/icons/hq/192.png'), sizes: '192x192', type: 'image/png' },
      { src: withBase('/icons/hq/512.png'), sizes: '512x512', type: 'image/png' },
      { src: withBase('/icons/hq/512-maskable.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300' } });
}
