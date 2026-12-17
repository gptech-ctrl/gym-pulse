// Where the site lives on its host. Empty on a normal server; "/gym-pulse" when GitHub Pages serves the
// repository under /<repo>/ (scripts/build-pages.mjs sets NEXT_PUBLIC_BASE_PATH).
// Next adds it by itself to <Link>, router.push/replace and its own files. Everything that talks to the
// browser directly (location.*, a plain <a href>, service worker register, manifests, links sent to other
// people) goes through withBase(); paths read from location.pathname go through stripBase().

export function normalizeBase(v: string | undefined): string {
  const s = (v ?? '').trim().replace(/\/+$/, '');
  if (!s) return '';
  return s.startsWith('/') ? s : `/${s}`;
}

/** The base in front of a site path ("/m/" → "/gym-pulse/m/"). Other sites, "//…" and relative links are left alone. */
export function prefixWith(base: string, path: string): string {
  if (!base || !path.startsWith('/') || path.startsWith('//')) return path;
  if (path === base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}

/** The address bar path without the base ("/gym-pulse/m/" → "/m/"). */
export function stripFrom(base: string, pathname: string): string {
  if (!base) return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}

export const BASE_PATH = normalizeBase(process.env.NEXT_PUBLIC_BASE_PATH);
export const withBase = (path: string) => prefixWith(BASE_PATH, path);
export const stripBase = (pathname: string) => stripFrom(BASE_PATH, pathname);
/** location.pathname as the app's routes see it. */
export const appPathname = () => stripBase(location.pathname);
/** This site's address for links shown to or sent to people (QR codes, WhatsApp): origin plus the base. */
export const siteOrigin = () => `${location.origin}${BASE_PATH}`;
