// Checked by hand rather than with a schema library: this file is in every page's bundle, and a validator
// for seven settings isn't worth tens of kilobytes on a cheap phone.
type Key = 'NEXT_PUBLIC_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY' | 'NEXT_PUBLIC_ROOT_DOMAIN' | 'NEXT_PUBLIC_DEV_GYM_SLUG'
  | 'NEXT_PUBLIC_VAPID_PUBLIC_KEY' | 'NEXT_PUBLIC_DEV_PAGES' | 'NEXT_PUBLIC_SENTRY_DSN' | 'NEXT_PUBLIC_STATIC_SITE' | 'NEXT_PUBLIC_GYM_SLUG'
  | 'NEXT_PUBLIC_DEMO_GYM_SLUG' | 'NEXT_PUBLIC_CONTACT_EMAIL' | 'NEXT_PUBLIC_CONTACT_PHONE' | 'NEXT_PUBLIC_CONTACT_OFFICE';
type Raw = Partial<Record<Key, string | undefined>>;

function urlOrNone(name: string, v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  try {
    new URL(v);
  } catch {
    throw new Error(`${name} is not a valid URL: ${v}`);
  }
  return v;
}

export type PublicEnv = {
  supabaseUrl?: string;
  supabaseKey?: string;
  rootDomain: string;
  devGymSlug: string;
  vapidPublicKey?: string;
  /** A Supabase project (or the local stand-in) is set. Without one the apps show "not connected yet". */
  configured: boolean;
  /** /dev/ui and other developer pages in production builds (local and CI only). */
  devPages: boolean;
  /** Browser error reports go here when set (lib/monitoring.ts). */
  sentryDsn?: string;
  /**
   * Built as plain files for a static host (GitHub Pages): no server, so the page picks the gym in the browser
   * from ?gym= (lib/static-gym.ts) instead of from the address on each request.
   */
  staticSite: boolean;
  /** Static host only: the gym a page opens with when the link has no ?gym= and the phone has none saved. */
  defaultGymSlug: string | null;
  /** The gym the home page's "See the demo gym" opens. No button when unset (it would open "gym not found"). */
  demoGymSlug: string | null;
  /** The home page's "Contact us": email and phone/WhatsApp (digits with an optional +). The email falls back to the legal pages' one; no phone unless set. */
  contactEmail: string;
  contactPhone: string | null;
  /** Office address and hours for "Contact us"; hidden when unset. */
  contactOffice: string | null;
};

export function parsePublicEnv(raw: Raw): PublicEnv {
  const e = {
    ...raw,
    NEXT_PUBLIC_SUPABASE_URL: urlOrNone('NEXT_PUBLIC_SUPABASE_URL', raw.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_ROOT_DOMAIN: raw.NEXT_PUBLIC_ROOT_DOMAIN ?? 'gympulse.app',
    NEXT_PUBLIC_DEV_GYM_SLUG: raw.NEXT_PUBLIC_GYM_SLUG || raw.NEXT_PUBLIC_DEV_GYM_SLUG || 'irontemple',
  };
  return {
    supabaseUrl: e.NEXT_PUBLIC_SUPABASE_URL,
    supabaseKey: e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    rootDomain: e.NEXT_PUBLIC_ROOT_DOMAIN,
    devGymSlug: e.NEXT_PUBLIC_DEV_GYM_SLUG,
    vapidPublicKey: e.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    configured: !!e.NEXT_PUBLIC_SUPABASE_URL && !!e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    devPages: e.NEXT_PUBLIC_DEV_PAGES === '1',
    sentryDsn: e.NEXT_PUBLIC_SENTRY_DSN || undefined,
    staticSite: e.NEXT_PUBLIC_STATIC_SITE === '1',
    defaultGymSlug: raw.NEXT_PUBLIC_GYM_SLUG?.toLowerCase() || null,
    demoGymSlug: raw.NEXT_PUBLIC_DEMO_GYM_SLUG?.trim().toLowerCase() || null,
    contactEmail: raw.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || 'support@gympulse.app',
    contactPhone: raw.NEXT_PUBLIC_CONTACT_PHONE?.replace(/[^\d+]/g, '') || null,
    contactOffice: raw.NEXT_PUBLIC_CONTACT_OFFICE?.trim() || null,
  };
}

// Next inlines NEXT_PUBLIC_* only when referenced literally.
export const env = parsePublicEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_ROOT_DOMAIN: process.env.NEXT_PUBLIC_ROOT_DOMAIN || undefined,
  NEXT_PUBLIC_DEV_GYM_SLUG: process.env.NEXT_PUBLIC_DEV_GYM_SLUG || undefined,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  NEXT_PUBLIC_DEV_PAGES: process.env.NEXT_PUBLIC_DEV_PAGES,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_STATIC_SITE: process.env.NEXT_PUBLIC_STATIC_SITE,
  NEXT_PUBLIC_GYM_SLUG: process.env.NEXT_PUBLIC_GYM_SLUG || undefined,
  NEXT_PUBLIC_DEMO_GYM_SLUG: process.env.NEXT_PUBLIC_DEMO_GYM_SLUG || undefined,
  NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL || undefined,
  NEXT_PUBLIC_CONTACT_PHONE: process.env.NEXT_PUBLIC_CONTACT_PHONE || undefined,
  NEXT_PUBLIC_CONTACT_OFFICE: process.env.NEXT_PUBLIC_CONTACT_OFFICE || undefined,
});
