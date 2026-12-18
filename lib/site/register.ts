/** Suggested web address from a gym name: lowercase letters, digits and inner hyphens, at most 30 long ('' if under 2). */
export function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[\s']+/g, '').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').slice(0, 30).replace(/^-+|-+$/g, '');
  return s.length >= 2 ? s : '';
}

/**
 * Where the new owner signs in: their subdomain on the real domain, ?gym= on localhost and previews, and always
 * ?gym= on one shared static site (GitHub Pages has no per-gym subdomains).
 */
export function portalUrl(slug: string, hostname: string, rootDomain: string, sharedSite = false): string {
  const onRoot = !sharedSite && (hostname === rootDomain || hostname.endsWith(`.${rootDomain}`));
  return onRoot ? `https://${slug}.${rootDomain}/admin/signin/` : `/admin/signin/?gym=${slug}`;
}

/** The gym's address as people type it: its subdomain, or on one shared static site (GitHub Pages) the ?gym= link. */
export function gymAddress(slug: string, o: { staticSite: boolean; rootDomain: string; basePath: string }): string {
  return o.staticSite ? `${o.rootDomain}${o.basePath}/m/?gym=${slug}` : `${slug}.${o.rootDomain}`;
}

/** 0–4 for the strength bar. Only digits never passes 2, matching the server's rule (8+ characters, not only numbers). */
export function passwordStrength(p: string): 0 | 1 | 2 | 3 | 4 {
  if (!p) return 0;
  if (p.length < 6) return 1;
  if (p.length < 8 || /^\d+$/.test(p)) return 2;
  return p.length < 12 ? 3 : 4;
}
