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
