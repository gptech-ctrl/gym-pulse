// Static host (GitHub Pages): one site serves every gym, so the page works out its gym in the browser.
// Order: ?gym= in the link → the gym this phone used last → the build default (NEXT_PUBLIC_GYM_SLUG, optional).
import { env } from '@/lib/env';
import { gymFromRow, type GymRow } from '@/lib/gym-public';
import type { GymPublic } from '@/lib/types';

const SLUG = /^[a-z0-9-]{2,40}$/;
const KEY = 'gp-gym';
const DATA = 'gp-gym-data:';

function clean(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().toLowerCase();
  return SLUG.test(s) ? s : null;
}

export function resolveStaticSlug(search: string, stored: string | null, fallback: string | null): string | null {
  let fromLink: string | null = null;
  try {
    fromLink = new URLSearchParams(search).get('gym');
  } catch {
    fromLink = null;
  }
  return clean(fromLink) ?? clean(stored) ?? clean(fallback);
}

export function storedSlug(): string | null {
  try {
    return clean(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function rememberSlug(slug: string): void {
  const s = clean(slug);
  if (!s) return;
  try {
    localStorage.setItem(KEY, s);
  } catch {
    /* private mode: the link keeps working, it just isn't remembered */
  }
}

/** The gym last loaded on this phone, so pages open offline and without a flash. */
export function cachedGym(slug: string): GymPublic | null {
  try {
    const raw = localStorage.getItem(DATA + slug);
    return raw ? (JSON.parse(raw) as GymPublic) : null;
  } catch {
    return null;
  }
}

function cacheGym(g: GymPublic | null, slug: string): void {
  try {
    if (g) localStorage.setItem(DATA + slug, JSON.stringify(g));
    else localStorage.removeItem(DATA + slug);
  } catch {
    /* ignore */
  }
}

/** Fetches public branding with the publishable key. null = no such gym; throws when the network fails. */
export async function fetchGymPublic(slug: string): Promise<GymPublic | null> {
  const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/get_gym_public`, {
    method: 'POST',
    headers: { apikey: env.supabaseKey!, authorization: `Bearer ${env.supabaseKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_slug: slug }),
  });
  if (!res.ok) throw new Error(`gym ${res.status}`);
  const row = (await res.json()) as GymRow | null;
  const g = row ? gymFromRow(row, env.supabaseUrl!) : null;
  cacheGym(g, slug);
  return g;
}

export function currentStaticSlug(): string | null {
  return resolveStaticSlug(typeof location === 'undefined' ? '' : location.search, storedSlug(), env.defaultGymSlug);
}
