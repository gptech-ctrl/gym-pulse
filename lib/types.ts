export type AppKind = 'member' | 'trainer' | 'admin';
export type ThemePref = 'light' | 'dark' | 'auto';

/** What get_gym_public(slug) returns: branding only, safe for anonymous callers. */
export type GymPublic = {
  slug: string;
  name: string;
  shortName: string;
  tagline: string | null;
  logoUrl: string | null;
  memberColor: string;
  trainerColor: string;
  memberTheme: ThemePref;
  trainerTheme: ThemePref;
  weeklyOff: number[];
  devicesPerCode: number;
  timezone: string;
  status: 'pending' | 'active' | 'paused';
  /** 'paused': paused by GymPulse (BUILD-SPEC §4); 'pending': signed up, waiting for GymPulse to activate it. */
  access: 'ok' | 'paused' | 'pending';
  phone: string | null;
  whatsapp: string | null;
};

export const APP_PATH: Record<AppKind, 'm' | 't' | 'admin'> = { member: 'm', trainer: 't', admin: 'admin' };
