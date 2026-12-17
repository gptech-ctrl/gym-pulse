// What a scanned QR may do: only our own links on this gym's site, and only the kind the screen expects.
export type QrResult = { ok: true; token: string } | { ok: false; why: 'foreign' | 'wrong-kind' };

function read(text: string, origin: string, path: string, param: string): QrResult {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return { ok: false, why: 'foreign' };
  }
  if (u.origin !== origin) return { ok: false, why: 'foreign' };
  const p = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
  const token = u.searchParams.get(param);
  if (p !== path || !token) return { ok: false, why: 'wrong-kind' };
  return { ok: true, token };
}

/** Branch check-in QR (Attendance → Print check-in QR): /m/checkin/?t=<token>. */
export const parseCheckinQr = (text: string, origin: string) => read(text, origin, '/m/checkin/', 't');
/** Checklist sticker (Daily checklists → Print stickers): /t/checklist/?qr=<token>. */
export const parseStickerQr = (text: string, origin: string) => read(text, origin, '/t/checklist/', 'qr');
