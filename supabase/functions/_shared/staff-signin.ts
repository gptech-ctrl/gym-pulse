import { staffSigninInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';

type Lookup = { ok: true; staff_id: string; user_id: string; email: string | null; disabled?: boolean } | { error: string };

// Unknown identifiers still pay for a password check, so response time doesn't reveal who has an account.
const NOBODY = 'nobody@staff.gympulse.invalid';
type Context = { slug: string; must_change_password?: boolean };

export const handleStaffSignin: Handler = async (body, ctx, deps) => {
  const parsed = staffSigninInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const { slug, identifier, password } = parsed.data;

  const l = await deps.rpc<Lookup>('auth_staff_lookup', { p_slug: slug, p_identifier: identifier, p_ip: ctx.ip });
  if ('error' in l) {
    if (l.error === 'rate_limited') return fail(429, 'rate_limited');
    if (l.error === 'no_gym') return fail(404, 'no_gym');
    await deps.admin.signInWithPassword(NOBODY, password);
    return fail(401, 'wrong_password'); // unknown identifier looks like a wrong password
  }

  const session = await deps.admin.signInWithPassword(l.email ?? NOBODY, password);
  if (session && l.disabled) return fail(403, 'disabled'); // only after the password is proven
  if (session) { // owners still get in: billing when paused, setting up when pending
    const access = await deps.rpc<string | null>('auth_staff_access', { p_staff: l.staff_id });
    if (access) return fail(403, access === 'paused' ? 'paused' : 'not_open');
  }
  if (!session) {
    await deps.rpc('auth_record_attempt', { p_slug: slug, p_identifier: identifier, p_ip: ctx.ip, p_ok: false, p_reason: 'wrong_password' });
    return fail(401, 'wrong_password');
  }
  const contexts = await deps.rpc<Context[]>('auth_staff_contexts', { p_user: session.user_id });
  const here = contexts.find((c) => c.slug === slug);
  if (!here) return fail(401, 'wrong_password');
  await deps.rpc('auth_record_attempt', { p_slug: slug, p_identifier: identifier, p_ip: ctx.ip, p_ok: true, p_reason: 'staff' });
  return ok({
    session: { access_token: session.access_token, refresh_token: session.refresh_token },
    contexts,
    must_change_password: here.must_change_password === true,
  });
};
