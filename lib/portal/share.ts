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
