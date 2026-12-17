// No imports: shared by the Edge Functions (Deno) and the unit tests (Node).

/**
 * Where links in emails (staff invites, password resets, "your gym is ready") point.
 * With a domain, each gym is https://<gym>.<root>/<path>. With one shared site and no domain (GitHub Pages), set
 * the SITE_URL secret to that site's https address: links go to SITE_URL/<path>?gym=<gym> and the page picks the
 * gym from the link.
 */
export function makeAppUrl(rootDomain: string, siteUrl?: string): (slug: string, path: string) => string {
  const fixed = siteUrl && /^https:\/\/[^\s?#]+$/.test(siteUrl) ? siteUrl.replace(/\/+$/, '') : null;
  return (slug, path) => {
    const p = path.startsWith('/') ? path : `/${path}`;
    return fixed ? `${fixed}${p}?gym=${encodeURIComponent(slug)}` : `https://${slug}.${rootDomain}${p}`;
  };
}

/** The HQ console lives on the root domain (or the shared SITE_URL): no gym in the link. */
export function makeConsoleUrl(rootDomain: string, siteUrl?: string): (path: string) => string {
  const fixed = siteUrl && /^https:\/\/[^\s?#]+$/.test(siteUrl) ? siteUrl.replace(/\/+$/, '') : null;
  return (path) => `${fixed ?? `https://${rootDomain}`}${path.startsWith('/') ? path : `/${path}`}`;
}
