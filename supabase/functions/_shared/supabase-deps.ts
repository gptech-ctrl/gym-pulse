// Real AuthDeps for Deno Edge Functions. The secret key never leaves this process.
import { createClient } from '@supabase/supabase-js';
import type { AuthDeps } from './deps.ts';
import type { PushDeps } from './send-push.ts';
import type { ReportDeps } from './send-reports.ts';
import { makeAppUrl, makeConsoleUrl } from './site-url.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

export function supabaseDeps(): AuthDeps {
  const url = env('SUPABASE_URL');
  const secret = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
  const publishable = env('SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY');
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, secret, opts);
  const publicClient = () => createClient(url, publishable, opts);
  const rootDomain = env('ROOT_DOMAIN') || 'gympulse.app';

  const must = <T>(r: { data: T; error: unknown }): T => {
    if (r.error) throw r.error;
    return r.data;
  };

  return {
    async rpc<T>(name: string, args: Record<string, unknown>) {
      return must(await admin.rpc(name, args)) as T;
    },
    admin: {
      async createUser(email, password) {
        const r = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (r.error) {
          if ((r.error as { code?: string }).code === 'email_exists') return null;
          throw r.error;
        }
        return { id: r.data.user.id };
      },
      async findUserIdByEmail(email) {
        return must(await admin.rpc('auth_user_id_by_email', { p_email: email })) as string | null;
      },
      async generateMagicLink(email) {
        const r = await admin.auth.admin.generateLink({ type: 'magiclink', email });
        if (r.error) throw r.error;
        return { token_hash: r.data.properties.hashed_token };
      },
      async signInWithPassword(email, password) {
        const r = await publicClient().auth.signInWithPassword({ email, password });
        if (r.error || !r.data.session) return null;
        return { access_token: r.data.session.access_token, refresh_token: r.data.session.refresh_token, user_id: r.data.user.id };
      },
      async inviteUserByEmail(email, redirectTo) {
        const r = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
        if (r.error) throw r.error;
        return { id: r.data.user.id };
      },
      async deleteUser(id) {
        const r = await admin.auth.admin.deleteUser(id);
        if (r.error) throw r.error;
      },
      async updateUserPassword(userId, password) {
        const r = await admin.auth.admin.updateUserById(userId, { password });
        if (r.error) throw r.error;
      },
      async resetPasswordForEmail(email, redirectTo) {
        must(await publicClient().auth.resetPasswordForEmail(email, { redirectTo }));
      },
    },
    async callerId(authorization) {
      const jwt = authorization?.replace(/^Bearer\s+/i, '');
      if (!jwt) return null;
      const r = await admin.auth.getUser(jwt);
      return r.error ? null : r.data.user.id;
    },
    async callerClaims(authorization) {
      const jwt = authorization?.replace(/^Bearer\s+/i, '');
      if (!jwt) return null;
      const r = await admin.auth.getUser(jwt); // checks the token with Auth (signature, expiry, session)
      if (r.error) return null;
      try {
        const c = JSON.parse(atob(jwt.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
        return { sub: r.data.user.id, aal: c.aal ?? null, session_id: c.session_id ?? null };
      } catch {
        return null;
      }
    },
    appUrl: makeAppUrl(rootDomain, env('SITE_URL')),
    consoleUrl: makeConsoleUrl(rootDomain, env('SITE_URL')),
  };
}

/** Constant-time string compare (for the service key on send-push). */
function same(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function pushDeps(): PushDeps {
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const keys = [env('SUPABASE_SECRET_KEY'), env('SUPABASE_SERVICE_ROLE_KEY'), env('SEND_PUSH_KEY')].filter(Boolean);
  return {
    async rpc<T>(name: string, args: Record<string, unknown>) {
      const r = await admin.rpc(name, args);
      if (r.error) throw r.error;
      return r.data as T;
    },
    isServiceCaller: (authorization) => {
      const t = authorization?.replace(/^Bearer\s+/i, '') ?? '';
      return keys.some((k) => same(t, k));
    },
    vapid: { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') || 'mailto:support@gympulse.app' },
    fetch: (input, init) => fetch(input, init),
  };
}

export function reportDeps(): ReportDeps & { isServiceCaller(a: string | null): boolean } {
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const keys = [env('SUPABASE_SECRET_KEY'), env('SUPABASE_SERVICE_ROLE_KEY')].filter(Boolean);
  return {
    async rpc<T>(name: string, args: Record<string, unknown>) {
      const r = await admin.rpc(name, args);
      if (r.error) throw r.error;
      return r.data as T;
    },
    resendKey: env('RESEND_API_KEY') || null,
    from: env('REPORTS_FROM') || 'GymPulse <reports@gympulse.app>',
    fetch: (input, init) => fetch(input, init),
    isServiceCaller: (authorization) => {
      const t = authorization?.replace(/^Bearer\s+/i, '') ?? '';
      return keys.some((k) => same(t, k));
    },
  };
}
