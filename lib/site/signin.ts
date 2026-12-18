/** The common sign-in page (/signin/): which gym, then that gym's own sign-in for the chosen app. */
export type AppKey = 'm' | 't' | 'admin';

const SLUG = /^[a-z0-9-]{2,40}$/;

/**
 * The gym code from what someone typed or pasted: a code, a link with ?gym=, or the gym's subdomain on the real
 * domain. null when nothing usable is in it.
 */
export function gymCodeFrom(input: string, rootDomain?: string): string | null {
  const s = input.trim().toLowerCase();
  const q = /[?&]gym=([^&#\s]+)/.exec(s);
  if (q) return q[1] && SLUG.test(q[1]) ? q[1] : null;
  if (rootDomain) {
    const host = s.replace(/^https?:\/\//, '').split(/[/?#]/)[0] ?? '';
    if (host.endsWith(`.${rootDomain}`)) {
      const sub = host.slice(0, -rootDomain.length - 1);
      return SLUG.test(sub) ? sub : null;
    }
  }
  return SLUG.test(s) ? s : null;
}

/** Where to send them: the gym's subdomain on the real domain, otherwise ?gym= on this site (under its path). */
export function signinTarget(app: AppKey, slug: string, o: { staticSite: boolean; hostname: string; rootDomain: string; basePath: string }): string {
  const onRoot = !o.staticSite && (o.hostname === o.rootDomain || o.hostname.endsWith(`.${o.rootDomain}`));
  return onRoot ? `https://${slug}.${o.rootDomain}/${app}/signin/` : `${o.basePath}/${app}/signin/?gym=${encodeURIComponent(slug)}`;
}
