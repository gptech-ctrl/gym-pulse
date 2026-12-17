import { isStrongPassword, staffResetInput } from './schemas.ts';
import { type Handler, fail, ok, pgError } from './deps.ts';
import { appForRole } from './staff-invite.ts';

type Account = { staff_id: string; user_id: string | null; email: string | null; role: string; slug: string; synthetic: boolean };

export const handleStaffReset: Handler = async (body, ctx, deps) => {
  const caller = await deps.callerId(ctx.authorization);
  if (!caller) return fail(401, 'forbidden');
  const parsed = staffResetInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const i = parsed.data;

  let a: Account;
  try {
    a = await deps.rpc<Account>('auth_staff_account', { p_actor: caller, p_gym: i.gym_id, p_staff: i.staff_id });
  } catch (e) {
    return pgError(e);
  }
  if (!a.user_id) return fail(400, 'invalid');

  if (i.action === 'email') {
    if (a.synthetic || !a.email) return fail(400, 'no_email');
    await deps.admin.resetPasswordForEmail(a.email, deps.appUrl(a.slug, `/${appForRole(a.role)}/reset/`));
  } else if (i.action === 'temp_password') {
    if (!i.temp_password || !isStrongPassword(i.temp_password)) return fail(400, 'weak_password');
    await deps.admin.updateUserPassword(a.user_id, i.temp_password);
    await deps.rpc('auth_mark_must_change', { p_staff: a.staff_id, p_value: true });
    await deps.rpc('auth_revoke_sessions', { p_user: a.user_id });
  } else {
    await deps.rpc('auth_revoke_sessions', { p_user: a.user_id });
  }
  return ok({ ok: true });
};
