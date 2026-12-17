// The real Edge Function handlers, with AuthDeps backed by local Postgres and GoTrue-lite.
import type { Pool } from 'pg';
import type { AuthDeps, Handler } from '../../supabase/functions/_shared/deps.ts';
import { serveHandler } from '../../supabase/functions/_shared/http.ts';
import { handleMemberSignin } from '../../supabase/functions/_shared/member-signin.ts';
import { handleRequestCode } from '../../supabase/functions/_shared/member-request-code.ts';
import { handleStaffSignin } from '../../supabase/functions/_shared/staff-signin.ts';
import { handleStaffInvite } from '../../supabase/functions/_shared/staff-invite.ts';
import { handleStaffReset } from '../../supabase/functions/_shared/staff-reset.ts';
import { handleRegisterGym } from '../../supabase/functions/_shared/register-gym.ts';
import { handleHqCreateGym } from '../../supabase/functions/_shared/hq-create-gym.ts';
import { handleHqInviteAdmin } from '../../supabase/functions/_shared/hq-invite-admin.ts';
import { handleSendPush, type PushDeps } from '../../supabase/functions/_shared/send-push.ts';
import { SERVICE_KEY, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY } from './keys.ts';
import { issueSession, liveClaims, newOtp, passwordSignIn, sendMail, setPassword } from './auth.ts';
import { callRpc } from './rest.ts';

const HANDLERS: Record<string, Handler> = {
  'member-signin': handleMemberSignin,
  'member-request-code': handleRequestCode,
  'staff-signin': handleStaffSignin,
  'staff-invite': handleStaffInvite,
  'staff-reset': handleStaffReset,
  'register-gym': handleRegisterGym,
  'hq-create-gym': handleHqCreateGym,
  'hq-invite-admin': handleHqInviteAdmin,
};

export function standinDeps(pool: Pool, base: string, siteUrl: string): AuthDeps {
  const createUser = async (email: string, password?: string) => {
    const r = await pool.query(
      `insert into auth.users (instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data)
       values ('00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', lower($1),
               case when $2::text is null then null else extensions.crypt($2, extensions.gen_salt('bf')) end, now(),
               '{"provider":"email","providers":["email"]}')
       on conflict (email) do nothing returning id`, [email, password ?? null]);
    return r.rows[0] ? { id: r.rows[0].id as string } : null;
  };
  return {
    rpc: (name, args) => callRpc(pool, { role: 'service_role', exp: 4102444800 }, name, args) as never,
    admin: {
      createUser,
      async findUserIdByEmail(email) {
        return (await pool.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0]?.id ?? null;
      },
      async generateMagicLink(email) {
        const id = (await pool.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0]?.id;
        if (!id) throw new Error('user not found');
        return { token_hash: newOtp(id, 'magiclink') };
      },
      async signInWithPassword(email, password) {
        const r = await passwordSignIn(pool, email, password);
        if ('error' in r) return null;
        const s = await issueSession(pool, r.userId);
        return { access_token: s.access_token, refresh_token: s.refresh_token, user_id: r.userId };
      },
      async inviteUserByEmail(email, redirectTo) {
        const u = await createUser(email);
        if (!u) throw Object.assign(new Error('A user with this email address has already been registered'), { code: 'email_exists' });
        sendMail(base, email, "You've been invited", newOtp(u.id, 'invite'), 'invite', redirectTo);
        return u;
      },
      updateUserPassword: (userId, password) => setPassword(pool, userId, password),
      async deleteUser(id) {
        await pool.query('delete from auth.users where id = $1', [id]);
      },
      async resetPasswordForEmail(email, redirectTo) {
        const id = (await pool.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0]?.id;
        if (id) sendMail(base, email, 'Reset your password', newOtp(id, 'recovery'), 'recovery', redirectTo);
      },
    },
    callerId: async (authorization) => (await liveClaims(pool, authorization))?.sub ?? null,
    async callerClaims(authorization) {
      const c = await liveClaims(pool, authorization);
      return c?.sub ? { sub: c.sub, aal: (c.aal as string) ?? null, session_id: c.session_id ?? null } : null;
    },
    appUrl: (_slug, path) => `${siteUrl}${path}`,
    consoleUrl: (path) => `${siteUrl}${path}`,
  };
}

export async function handleFunction(pool: Pool, base: string, siteUrl: string, name: string, req: Request): Promise<Response> {
  if (name === 'send-push') return serveHandler(handleSendPush, () => standinPushDeps(pool))(req);
  const h = HANDLERS[name];
  if (!h) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
  return serveHandler(h, () => standinDeps(pool, base, siteUrl))(req);
}

export function standinPushDeps(pool: Pool): PushDeps {
  return {
    rpc: (name, args) => callRpc(pool, { role: 'service_role', exp: 4102444800 }, name, args) as never,
    isServiceCaller: (authorization) => authorization === `Bearer ${SERVICE_KEY}`,
    vapid: { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: 'mailto:dev@localhost' },
    allowHttp: true,
    fetch: (input, init) => fetch(input, init),
  };
}
