// GoTrue-lite: the Supabase Auth endpoints supabase-js calls here, on the shim's auth.users / auth.sessions.
import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import QRCode from 'qrcode';
import { sign, verify, type Claims } from './jwt.ts';
import { JWT_SECRET } from './keys.ts';
import { base32Encode, verifyTotp } from './totp.ts';

const TTL = 3600;
type User = { id: string; email: string; created_at: string; updated_at: string; raw_user_meta_data: Record<string, unknown> };
export type Mail = { to: string; subject: string; link: string; at: string };

/** Mail that real Supabase would send (reset, invite). Read at GET /standin/mail. */
export const outbox: Mail[] = [];
/** One-time e-mail tokens (magic link, recovery, invite) → user. */
const otps = new Map<string, { userId: string; type: string }>();

type Factor = { id: string; friendly_name: string | null; factor_type: string; status: string; created_at: string; updated_at: string };

export function userJson(u: User, factors: Factor[] = []) {
  return {
    factors,
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, phone: '',
    email_confirmed_at: u.created_at, confirmed_at: u.created_at, last_sign_in_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: u.raw_user_meta_data ?? {},
    identities: [], created_at: u.created_at, updated_at: u.updated_at,
  };
}

async function userById(pool: Pool, id: string): Promise<User | null> {
  return (await pool.query('select id, email, created_at, updated_at, raw_user_meta_data from auth.users where id = $1', [id])).rows[0] ?? null;
}

async function factorsOf(pool: Pool, userId: string): Promise<Factor[]> {
  return (await pool.query(
    `select id, friendly_name, factor_type, status, created_at, updated_at from auth.mfa_factors where user_id = $1 order by created_at`, [userId])).rows;
}

/**
 * New session, or (sid given) a fresh token for an existing one: a refresh keeps the session id, and passing the
 * two-step check raises the session to aal2, as Supabase Auth does.
 */
export async function issueSession(pool: Pool, userId: string, opts: { sid?: string; aal?: 'aal1' | 'aal2' } = {}) {
  const u = await userById(pool, userId);
  if (!u) throw new Error('no user');
  const sid = opts.sid ?? randomUUID();
  const refresh = randomBytes(24).toString('base64url');
  if (opts.sid) {
    if (opts.aal) await pool.query('update auth.sessions set aal = $2 where id = $1', [sid, opts.aal]);
  } else {
    await pool.query('update auth.users set last_sign_in_at = now() where id = $1', [userId]);
    await pool.query('insert into auth.sessions (id, user_id, aal) values ($1, $2, $3)', [sid, userId, opts.aal ?? 'aal1']);
  }
  const aal = (await pool.query('select aal from auth.sessions where id = $1', [sid])).rows[0]?.aal ?? 'aal1';
  await pool.query('insert into auth.refresh_tokens (token, user_id, session_id) values ($1, $2, $3)', [refresh, userId, sid]);
  const now = Math.floor(Date.now() / 1000);
  const amr = [{ method: 'password', timestamp: now }, ...(aal === 'aal2' ? [{ method: 'totp', timestamp: now }] : [])];
  const access = sign({ sub: userId, role: 'authenticated', aud: 'authenticated', email: u.email, iat: now, exp: now + TTL, session_id: sid, aal, amr }, JWT_SECRET);
  return { access_token: access, token_type: 'bearer', expires_in: TTL, expires_at: now + TTL, refresh_token: refresh, user: userJson(u, await factorsOf(pool, userId)) };
}

/** Password check the way GoTrue does it, including the password-verification hook. */
export async function passwordSignIn(pool: Pool, email: string, password: string): Promise<{ userId: string } | { error: string }> {
  const r = await pool.query(
    `select id, encrypted_password is not null and encrypted_password = extensions.crypt($2, encrypted_password) as valid
       from auth.users where lower(email) = lower($1)`, [email, password]);
  const row = r.rows[0];
  if (!row) return { error: 'Invalid login credentials' };
  const hook = (await pool.query('select public.hook_password_verification_attempt($1) as d', [{ user_id: row.id, valid: row.valid }])).rows[0].d;
  if (hook?.decision === 'reject') return { error: hook.message ?? 'Invalid login credentials' };
  return row.valid ? { userId: row.id } : { error: 'Invalid login credentials' };
}

/** Claims of a live access token: signature, expiry, and the session must not have been revoked. */
export async function liveClaims(pool: Pool, authorization: string | null | undefined): Promise<Claims | null> {
  const token = authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const c = verify(token, JWT_SECRET);
  if (!c) return null;
  if (c.session_id && !(await pool.query('select 1 from auth.sessions where id = $1', [c.session_id])).rowCount) return null;
  return c;
}

export function newOtp(userId: string, type: string): string {
  const t = randomBytes(20).toString('hex');
  otps.set(t, { userId, type });
  return t;
}

export function sendMail(base: string, to: string, subject: string, token: string, type: string, redirectTo: string) {
  const link = `${base}/auth/v1/verify?token=${token}&type=${type}&redirect_to=${encodeURIComponent(redirectTo)}`;
  outbox.push({ to: to.toLowerCase(), subject, link, at: new Date().toISOString() });
}

export async function setPassword(pool: Pool, userId: string, password: string) {
  await pool.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')), updated_at = now() where id = $1`, [userId, password]);
}

type Res = { status: number; body?: unknown; redirect?: string };
const authError = (status: number, code: string, msg: string): Res => ({ status, body: { code, error: code, error_code: code, error_description: msg, msg } });

export async function handleAuth(pool: Pool, base: string, method: string, path: string, query: URLSearchParams, body: Record<string, unknown>, authorization: string | null): Promise<Res> {
  if (path === '/token' && method === 'POST') {
    const grant = query.get('grant_type');
    if (grant === 'password') {
      const r = await passwordSignIn(pool, String(body.email ?? ''), String(body.password ?? ''));
      if ('error' in r) return authError(400, 'invalid_credentials', r.error);
      return { status: 200, body: await issueSession(pool, r.userId) };
    }
    if (grant === 'refresh_token') {
      const t = (await pool.query(
        `update auth.refresh_tokens rt set revoked = true where token = $1 and not revoked
           and exists (select 1 from auth.sessions s where s.id = rt.session_id) returning user_id, session_id`, [body.refresh_token])).rows[0];
      if (!t) return authError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      return { status: 200, body: await issueSession(pool, t.user_id, { sid: t.session_id }) };
    }
    return authError(400, 'unsupported_grant_type', 'unsupported grant');
  }
  if (path === '/verify') {
    const token = String((method === 'GET' ? query.get('token') : body.token_hash ?? body.token) ?? '');
    const o = otps.get(token);
    if (!o) {
      if (method === 'GET') return { status: 303, redirect: `${query.get('redirect_to') ?? base}#error=access_denied&error_code=otp_expired` };
      return authError(403, 'otp_expired', 'Email link is invalid or has expired');
    }
    otps.delete(token);
    const s = await issueSession(pool, o.userId);
    if (method === 'GET') {
      const frag = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: String(s.expires_in), expires_at: String(s.expires_at), token_type: 'bearer', type: o.type });
      return { status: 303, redirect: `${query.get('redirect_to') ?? base}#${frag}` };
    }
    return { status: 200, body: s };
  }
  if (path === '/recover' && method === 'POST') {
    const email = String(body.email ?? '');
    const u = (await pool.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0];
    if (u) sendMail(base, email, 'Reset your password', newOtp(u.id, 'recovery'), 'recovery', query.get('redirect_to') ?? base);
    return { status: 200, body: {} };
  }
  const c = await liveClaims(pool, authorization);
  if (path === '/user') {
    if (!c?.sub) return authError(401, 'bad_jwt', 'invalid JWT');
    if (method === 'PUT' && typeof body.password === 'string') await setPassword(pool, c.sub, body.password);
    const u = await userById(pool, c.sub);
    return u ? { status: 200, body: userJson(u, await factorsOf(pool, c.sub)) } : authError(404, 'user_not_found', 'User not found');
  }
  const fm = path.match(/^\/factors(?:\/([0-9a-f-]{36})(?:\/(challenge|verify))?)?$/);
  if (fm) {
    if (!c?.sub) return authError(401, 'bad_jwt', 'invalid JWT');
    const [, id, step] = fm;
    if (!id && method === 'POST') {
      // Enrol: a new unverified TOTP factor (an unverified one left over is replaced).
      await pool.query(`delete from auth.mfa_factors where user_id = $1 and status = 'unverified'`, [c.sub]);
      const secret = base32Encode(randomBytes(20));
      const name = String(body.friendly_name ?? '') || null;
      const f = (await pool.query(`insert into auth.mfa_factors (user_id, friendly_name, secret) values ($1, $2, $3) returning id`, [c.sub, name, secret])).rows[0];
      const issuer = String(body.issuer ?? 'GymPulse HQ');
      const uri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(c.email ?? '')}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
      const qr = await QRCode.toString(uri, { type: 'svg' });
      return { status: 200, body: { id: f.id, type: 'totp', friendly_name: name, totp: { secret, uri, qr_code: `data:image/svg+xml;utf-8,${qr}` } } };
    }
    const f = id ? (await pool.query('select * from auth.mfa_factors where id = $1 and user_id = $2', [id, c.sub])).rows[0] : null;
    if (!f) return authError(404, 'mfa_factor_not_found', 'Factor not found');
    if (!step && method === 'DELETE') {
      await pool.query('delete from auth.mfa_factors where id = $1', [id]);
      return { status: 200, body: { id } };
    }
    if (step === 'challenge' && method === 'POST') {
      const ch = (await pool.query('insert into auth.mfa_challenges (factor_id) values ($1) returning id, created_at', [id])).rows[0];
      return { status: 200, body: { id: ch.id, type: 'totp', expires_at: Math.floor(new Date(ch.created_at).getTime() / 1000) + 300 } };
    }
    if (step === 'verify' && method === 'POST') {
      const ch = (await pool.query(`select * from auth.mfa_challenges where id = $1 and factor_id = $2 and verified_at is null
                                      and created_at > now() - interval '5 minutes'`, [body.challenge_id, id])).rows[0];
      if (!ch) return authError(422, 'mfa_challenge_expired', 'Challenge expired');
      if (!verifyTotp(f.secret, String(body.code ?? ''))) return authError(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      await pool.query('update auth.mfa_challenges set verified_at = now() where id = $1', [ch.id]);
      await pool.query(`update auth.mfa_factors set status = 'verified', updated_at = now() where id = $1`, [id]);
      return { status: 200, body: await issueSession(pool, c.sub, { sid: c.session_id as string, aal: 'aal2' }) };
    }
  }
  if (path === '/logout' && method === 'POST') {
    if (c?.sub) {
      const scope = query.get('scope') ?? 'global';
      if (scope === 'local') await pool.query('delete from auth.sessions where id = $1', [c.session_id]);
      else if (scope === 'others') await pool.query('delete from auth.sessions where user_id = $1 and id <> $2', [c.sub, c.session_id]);
      else await pool.query('delete from auth.sessions where user_id = $1', [c.sub]);
    }
    return { status: 204 };
  }
  return authError(404, 'not_found', `no route ${method} ${path}`);
}
