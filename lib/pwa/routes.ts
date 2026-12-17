import 'server-only';
import type { NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { GENERIC_GYM, getGymPublic } from '@/lib/gym-public';
import { buildManifest } from '@/lib/pwa/manifest';
import type { AppKind } from '@/lib/types';

/** GET handler body for /{app}/manifest.webmanifest. */
export async function manifestResponse(app: AppKind, req: NextRequest): Promise<Response> {
  // The static site serves every gym from one address, so its install files are GymPulse's own.
  const slug = env.staticSite ? null : req.headers.get('x-gym-slug');
  const gym = env.staticSite ? GENERIC_GYM : slug ? await getGymPublic(slug) : null;
  if (!gym) return new Response('Unknown gym', { status: 404 });
  return new Response(JSON.stringify(buildManifest(app, gym)), {
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400', Vary: 'Host, Cookie' },
  });
}
