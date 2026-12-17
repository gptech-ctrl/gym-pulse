import { type AuthDeps, type Ctx, type HandlerResult, fail } from './deps.ts';

/**
 * The caller must be an active HQ admin, past the two-step check (aal2), in a live console session, with the
 * permission. Returns the caller's ids, or the refusal to send back.
 */
export async function requireHq(ctx: Ctx, deps: AuthDeps, perm: string): Promise<{ user: string; session: string } | HandlerResult> {
  const c = await deps.callerClaims(ctx.authorization);
  if (!c) return fail(401, 'forbidden');
  if (c.aal !== 'aal2' || !c.session_id) return fail(403, 'mfa_required');
  if (!(await deps.rpc<boolean>('hq_caller_can', { p_user: c.sub, p_session: c.session_id, p_perm: perm }))) return fail(403, 'forbidden');
  return { user: c.sub, session: c.session_id };
}

export const isRefusal = (r: unknown): r is HandlerResult => typeof r === 'object' && r !== null && 'status' in r;
