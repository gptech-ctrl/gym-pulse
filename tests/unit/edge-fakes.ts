import type { AuthDeps, Session } from '@/supabase/functions/_shared/deps.ts';

type RpcImpl = (args: Record<string, unknown>) => unknown;

/** Answers for checks most tests don't care about: the gym is open. */
const DEFAULTS: Record<string, RpcImpl> = { auth_gym_access: () => 'ok', auth_staff_access: () => null };

/** Fake Supabase boundary: scripted RPC answers, an in-memory user list, and a call log. */
export function fakeDeps(rpcs: Record<string, RpcImpl>, opts: { caller?: string | null; aal?: string; passwords?: Record<string, string> } = {}) {
  const calls: { name: string; args: unknown }[] = [];
  const users = new Map<string, string>(); // email → id
  let n = 0;
  const deps: AuthDeps = {
    async rpc<T>(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      const impl = rpcs[name] ?? DEFAULTS[name];
      if (!impl) throw new Error(`unexpected rpc ${name}`);
      return impl(args) as T;
    },
    admin: {
      async createUser(email, password) {
        calls.push({ name: 'admin.createUser', args: { email, password } });
        if (users.has(email)) return null;
        const id = `user-${++n}`;
        users.set(email, id);
        return { id };
      },
      async findUserIdByEmail(email) {
        return users.get(email) ?? null;
      },
      async generateMagicLink(email) {
        calls.push({ name: 'admin.generateMagicLink', args: { email } });
        return { token_hash: `hash-for-${email}` };
      },
      async signInWithPassword(email, password): Promise<Session | null> {
        calls.push({ name: 'admin.signInWithPassword', args: { email } });
        return opts.passwords?.[email] === password ? { access_token: 'at', refresh_token: 'rt', user_id: 'staff-user' } : null;
      },
      async inviteUserByEmail(email, redirectTo) {
        calls.push({ name: 'admin.inviteUserByEmail', args: { email, redirectTo } });
        return { id: 'invited-user' };
      },
      async updateUserPassword(userId, password) {
        calls.push({ name: 'admin.updateUserPassword', args: { userId, password } });
      },
      async deleteUser(id) {
        calls.push({ name: 'admin.deleteUser', args: { id } });
        for (const [e, v] of users) if (v === id) users.delete(e);
      },
      async resetPasswordForEmail(email, redirectTo) {
        calls.push({ name: 'admin.resetPasswordForEmail', args: { email, redirectTo } });
      },
    },
    async callerId() {
      return opts.caller ?? null;
    },
    async callerClaims() {
      return opts.caller ? { sub: opts.caller, aal: opts.aal ?? 'aal1', session_id: 'session-1' } : null;
    },
    appUrl: (slug, path) => `https://${slug}.gympulse.app${path}`,
    consoleUrl: (path) => `https://gympulse.app${path}`,
  };
  return { deps, calls, users, called: (name: string) => calls.filter((c) => c.name === name) };
}
