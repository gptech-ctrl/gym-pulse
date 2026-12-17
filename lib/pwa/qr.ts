// What a scanned QR may do: only our own links on this gym's site, and only the kind the screen expects.
export type QrResult = { ok: true; token: string } | { ok: false; why: 'foreign' | 'wrong-kind' };

// `site` is this site's address: an origin, plus its path when the host serves it under one (/gym-pulse).
function read(text: string, site: string, path: string, param: string): QrResult {
  let u: URL;
  let s: URL;
  try {
    u = new URL(text.trim());
    s = new URL(site);
  } catch {
    return { ok: false, why: 'foreign' };
  }
  if (u.origin !== s.origin) return { ok: false, why: 'foreign' };
  const base = s.pathname.replace(/\/+$/, '');
  if (base && !u.pathname.startsWith(`${base}/`)) return { ok: false, why: 'wrong-kind' };
  const inSite = u.pathname.slice(base.length);
  const p = inSite.endsWith('/') ? inSite : `${inSite}/`;
  const token = u.searchParams.get(param);
  if (p !== path || !token) return { ok: false, why: 'wrong-kind' };
  return { ok: true, token };
}

/** Branch check-in QR (Attendance → Print check-in QR): /m/checkin/?t=<token>. */
export const parseCheckinQr = (text: string, site: string) => read(text, site, '/m/checkin/', 't');
/** Checklist sticker (Daily checklists → Print stickers): /t/checklist/?qr=<token>. */
export const parseStickerQr = (text: string, site: string) => read(text, site, '/t/checklist/', 'qr');
