import { isStrongPassword, registerGymInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';

// Public. "Register your gym": owner account first (email + password, confirmed), then the gym in one
// transaction. If the gym can't be made, the account is removed so the email can be used again.
export const handleRegisterGym: Handler = async (body, ctx, deps) => {
  const parsed = registerGymInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const { password, ...gym } = parsed.data;
  if (!isStrongPassword(password)) return fail(400, 'weak_password');
  if (!(await deps.rpc<boolean>('auth_register_attempt', { p_ip: ctx.ip }))) return fail(429, 'rate_limited');

  let user: { id: string } | null;
  try {
    user = await deps.admin.createUser(gym.email, password);
  } catch (e) {
    // The auth service's own checks (stricter password policy, email it won't accept): answer them, don't report them.
    const code = (e as { code?: string })?.code;
    if (code === 'weak_password') return fail(400, 'weak_password');
    if (code === 'email_address_invalid' || code === 'email_address_not_authorized') return fail(400, 'invalid', { reason: 'email' });
    throw e;
  }
  if (!user) return fail(409, 'email_exists');
  try {
    const r = await deps.rpc<{ slug: string }>('auth_register_gym', { p: gym, p_user: user.id });
    return ok({ slug: r.slug, admin_url: deps.appUrl(r.slug, '/admin/') });
  } catch (e) {
    await deps.admin.deleteUser(user.id).catch(() => undefined);
    const err = e as { message?: string; code?: string };
    if (err?.message?.includes('slug_taken')) return fail(409, 'slug_taken');
    if (err?.message?.includes('signups_closed')) return fail(403, 'signups_closed');
    if (err?.code === '22023') return fail(400, 'invalid', { reason: err.message });
    return fail(500, 'server');
  }
};
