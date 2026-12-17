import 'server-only';
import { headers } from 'next/headers';
import { env } from '@/lib/env';
import { getGymPublic } from '@/lib/gym-public';
import type { GymPublic } from '@/lib/types';

/** Slug resolved by proxy.ts for this request (null on the public site and on the static host). */
export async function getRequestSlug(): Promise<string | null> {
  if (env.staticSite) return null; // static host: the page picks the gym in the browser (lib/static-gym.ts)
  return (await headers()).get('x-gym-slug');
}

/** Gym branding for this request, or null when the slug is unknown. */
export async function getRequestGym(): Promise<GymPublic | null> {
  const slug = await getRequestSlug();
  return slug ? getGymPublic(slug) : null;
}

/** Which app this request belongs to (set by proxy.ts from the path). */
export async function getRequestApp(): Promise<'member' | 'trainer' | 'admin' | 'site'> {
  if (env.staticSite) return 'site'; // unknown at build time; the page works it out from its path
  const v = (await headers()).get('x-gp-app');
  return v === 'member' || v === 'trainer' || v === 'admin' ? v : 'site';
}
