import { DEMO_GYMS } from '@/lib/demo/gyms';
import { env } from '@/lib/env';
import type { GymPublic } from '@/lib/types';

export type GymRow = {
  slug: string; name: string; short_name: string | null; tagline: string | null; logo_path: string | null;
  member_color: string; trainer_color: string; member_theme: GymPublic['memberTheme']; trainer_theme: GymPublic['trainerTheme'];
  weekly_off: number[]; devices_per_code: number; timezone: string; status: GymPublic['status'];
  access?: GymPublic['access']; phone?: string | null; whatsapp?: string | null;
};

/** Name and colours used where no single gym applies: the shared static site's manifests and icons. */
export const GENERIC_GYM: GymPublic = {
  slug: 'gympulse', name: 'GymPulse', shortName: 'GymPulse', tagline: null, logoUrl: null,
  memberColor: '#16181D', trainerColor: '#7C5CFF', memberTheme: 'light', trainerTheme: 'dark',
  weeklyOff: [], devicesPerCode: 2, timezone: 'Asia/Kolkata', status: 'active', access: 'ok', phone: null, whatsapp: null,
};

export function gymFromRow(r: GymRow, supabaseUrl: string): GymPublic {
  return {
    slug: r.slug, name: r.name, shortName: r.short_name ?? r.name, tagline: r.tagline,
    logoUrl: r.logo_path ? `${supabaseUrl}/storage/v1/object/public/branding/${r.logo_path}` : null,
    memberColor: r.member_color, trainerColor: r.trainer_color, memberTheme: r.member_theme, trainerTheme: r.trainer_theme,
    weeklyOff: r.weekly_off ?? [], devicesPerCode: r.devices_per_code, timezone: r.timezone, status: r.status,
    access: r.access ?? 'ok', phone: r.phone ?? null, whatsapp: r.whatsapp ?? null,
  };
}

/**
 * Public branding for a gym (get_gym_public, cached for 5 minutes). Without a Supabase project the built-in
 * sample gym is used so the install and offline screens still render.
 */
export async function getGymPublic(slug: string): Promise<GymPublic | null> {
  if (!env.configured) return DEMO_GYMS.find((g) => g.slug === slug) ?? null;
  try {
    const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/get_gym_public`, {
      method: 'POST',
      headers: { apikey: env.supabaseKey!, authorization: `Bearer ${env.supabaseKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      next: { revalidate: 300, tags: [`gym:${slug}`] },
    });
    if (!res.ok) return null;
    const row = (await res.json()) as GymRow | null;
    return row ? gymFromRow(row, env.supabaseUrl!) : null;
  } catch {
    return null;
  }
}
