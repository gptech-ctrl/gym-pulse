// HS256 JWTs for the local stand-in (same shape Supabase issues).
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export type Claims = { sub?: string; role: string; email?: string; exp: number; session_id?: string; aud?: string; [k: string]: unknown };

export function sign(claims: Claims, secret: string): string {
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify(claims));
  const sig = b64(createHmac('sha256', secret).update(`${head}.${body}`).digest());
  return `${head}.${body}.${sig}`;
}

/** Returns the claims, or null when the token is malformed, tampered with or expired. */
export function verify(token: string, secret: string, now = Date.now() / 1000): Claims | null {
  const [head, body, sig] = token.split('.');
  if (!head || !body || !sig) return null;
  const want = createHmac('sha256', secret).update(`${head}.${body}`).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, 'base64url').toString()) as Claims;
    return typeof c.exp === 'number' && c.exp > now ? c : null;
  } catch {
    return null;
  }
}
