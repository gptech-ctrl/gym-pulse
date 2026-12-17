/** WhatsApp click-to-chat link. A bare 10-digit number is taken as Indian (+91). */
export function waLink(phone: string, text?: string): string {
  let d = phone.replace(/\D/g, '');
  if (d.length === 10) d = `91${d}`;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** The message staff send with a new app code. */
export function codeMessage({ gym, name, code, url }: { gym: string; name: string; code: string; url: string }): string {
  return `Hi ${name.split(' ')[0]}, your ${gym} app code is ${code}. Open ${url} on your phone, sign in with your mobile number and this code, then tap "Add to Home Screen".`;
}

/** The link the printed branch QR holds: the member app's check-in screen with that branch's token. */
export const checkinUrl = (origin: string, token: string) => `${origin}/m/checkin/?t=${encodeURIComponent(token)}`;

/** Member app link for this gym (the `gym` query is remembered in a cookie by proxy.ts). */
export const gymLink = (origin: string, slug: string) => `${origin}/m/?gym=${encodeURIComponent(slug)}`;

export type GymAppLink = { key: 'member' | 'trainer' | 'admin'; label: string; url: string };

/**
 * The gym's three app links, as GymPulse HQ hands them out. One shared static site (GitHub Pages): this site's
 * address (`site`, with its path) and ?gym=. A real domain: the gym's own subdomain.
 */
export function gymAppLinks(slug: string, o: { staticSite: boolean; rootDomain: string; site: string }): GymAppLink[] {
  const apps: [GymAppLink['key'], string, string][] = [['member', 'Member app', 'm'], ['trainer', 'Trainer & front desk app', 't'], ['admin', 'Gym admin portal', 'admin']];
  const s = encodeURIComponent(slug);
  return apps.map(([key, label, p]) => ({
    key, label, url: o.staticSite ? `${o.site.replace(/\/+$/, '')}/${p}/?gym=${s}` : `https://${s}.${o.rootDomain}/${p}/`,
  }));
}
