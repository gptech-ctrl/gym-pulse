const SLUG_RE = /^[a-z0-9-]{3,30}$/;
const RESERVED = new Set(['www', 'app', 'api', 'admin', 'hq']);

export function isValidSlug(s: string | null | undefined): s is string {
  return !!s && SLUG_RE.test(s);
}

export type SlugInput = {
  host: string;
  rootDomain: string;
  devSlug: string;
  searchGym?: string | null;
  cookieGym?: string | null;
};

/**
 * Gym slug for a request. On the real domain only the subdomain counts.
 * Anywhere else (localhost, previews) use ?gym=, then the cookie, then the dev slug.
 * null = public site (gympulse.app) or an invalid subdomain.
 */
export function resolveSlug({ host, rootDomain, devSlug, searchGym, cookieGym }: SlugInput): string | null {
  const hostname = host.split(':')[0]!.toLowerCase();
  if (hostname === rootDomain) return null;
  if (hostname.endsWith(`.${rootDomain}`)) {
    const sub = hostname.slice(0, -rootDomain.length - 1);
    if (sub.includes('.') || RESERVED.has(sub) || !isValidSlug(sub)) return null;
    return sub;
  }
  if (isValidSlug(searchGym)) return searchGym;
  if (isValidSlug(cookieGym)) return cookieGym;
  return devSlug;
}

export type RouteApp = 'member' | 'trainer' | 'admin' | 'hq' | 'site';

export function appFromPath(pathname: string): RouteApp {
  const first = pathname.split('/')[1] ?? '';
  return first === 'm' ? 'member' : first === 't' ? 'trainer' : first === 'admin' ? 'admin' : first === 'hq' ? 'hq' : 'site';
}
