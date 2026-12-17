// What the handlers need from the outside world. Real implementation: supabase-deps.ts (Deno only).
export interface Session {
  access_token: string;
  refresh_token: string;
  user_id: string;
}

export interface AdminApi {
  /** Creates a confirmed user (email_confirm: true). Returns null if the email is already registered. */
  createUser(email: string, password?: string): Promise<{ id: string } | null>;
  findUserIdByEmail(email: string): Promise<string | null>;
  /** Magic-link token hash for supabase.auth.verifyOtp({type:'magiclink'}); nothing is emailed. */
  generateMagicLink(email: string): Promise<{ token_hash: string }>;
  signInWithPassword(email: string, password: string): Promise<Session | null>;
  inviteUserByEmail(email: string, redirectTo: string): Promise<{ id: string }>;
  updateUserPassword(userId: string, password: string): Promise<void>;
  resetPasswordForEmail(email: string, redirectTo: string): Promise<void>;
  deleteUser(id: string): Promise<void>;
}

export interface CallerClaims {
  sub: string;
  aal: string | null;
  session_id: string | null;
}

export interface AuthDeps {
  rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T>;
  admin: AdminApi;
  /** User id from the request's Authorization bearer token, or null. */
  callerId(authorization: string | null): Promise<string | null>;
  /** The verified caller's id, assurance level (aal2 = passed the two-step check) and session, or null. */
  callerClaims(authorization: string | null): Promise<CallerClaims | null>;
  /** Link into a gym's app for emails (see site-url.ts). */
  appUrl(slug: string, path: string): string;
  /** Link into the HQ console (/hq/...) for emails. */
  consoleUrl(path: string): string;
}

export interface Ctx {
  ip: string | null;
  authorization: string | null;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

export type Handler = (body: unknown, ctx: Ctx, deps: AuthDeps) => Promise<HandlerResult>;

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}): HandlerResult => ({
  status,
  body: { error, ...extra },
});
export const ok = (body: Record<string, unknown>): HandlerResult => ({ status: 200, body });

/** Postgres raises 42501 (forbidden), P0001 'phone_exists', 22023 bad input. Map to a friendly code. */
export function pgError(e: unknown): HandlerResult {
  const err = e as { code?: string; message?: string };
  if (err?.code === '42501') return fail(403, 'forbidden');
  if (err?.message?.includes('phone_exists')) return fail(409, 'phone_exists');
  // Update 1.1 refusals the app has copy for (plan limits, switched-off features, gym status) keep their code.
  if (err?.code === '22023' && /^(plan_limit:[a-z]+:\d+|feature_off:[a-z_]+|gym_read_only|gym_disabled|support_read_only)$/.test(err.message ?? '')) return fail(400, err.message!);
  if (err?.code === '22023') return fail(400, 'invalid', { reason: err.message });
  return fail(500, 'server');
}
