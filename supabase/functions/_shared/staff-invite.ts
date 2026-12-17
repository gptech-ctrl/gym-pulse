import { isStrongPassword, staffEmail, staffInviteInput } from './schemas.ts';
import { type Handler, fail, ok, pgError } from './deps.ts';

export const appForRole = (role: string) => (role === 'trainer' || role === 'housekeeping' ? 't' : 'admin');

// Owner or staff with `staff`. Email → Supabase invite (they set a password). Phone only → temporary password
// chosen by the owner, shown once, changed at first sign-in.
export const handleStaffInvite: Handler = async (body, ctx, deps) => {
  const caller = await deps.callerId(ctx.authorization);
  if (!caller) return fail(401, 'forbidden');
  const parsed = staffInviteInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const i = parsed.data;
  if (!(await deps.rpc<boolean>('auth_can_manage_staff', { p_actor: caller, p_gym: i.gym_id }))) return fail(403, 'forbidden');
  if (!i.email && !(i.temp_password && isStrongPassword(i.temp_password))) return fail(400, 'weak_password');

  let staffId: string;
  try {
    staffId = await deps.rpc<string>('auth_create_staff', {
      p_actor: caller, p_gym: i.gym_id, p_user: null,
      p: { name: i.name, phone: i.phone, email: i.email ?? null, role: i.role, permissions: i.permissions, branch_ids: i.branch_ids, home_branch_id: i.home_branch_id ?? null, must_change_password: !i.email },
    });
  } catch (e) {
    return pgError(e);
  }

  // The staff row exists now; if creating the account fails, remove it so the phone isn't blocked for a retry.
  try {
    let userId: string | null;
    if (i.email) {
      const slug = await deps.rpc<string>('auth_gym_slug', { p_gym: i.gym_id });
      userId = (await deps.admin.inviteUserByEmail(i.email, deps.appUrl(slug, `/${appForRole(i.role)}/reset/`))).id;
    } else {
      userId = (await deps.admin.createUser(staffEmail(staffId), i.temp_password))?.id ?? null;
    }
    if (!userId) throw new Error('no user');
    await deps.rpc('auth_link_staff_user', { p_staff: staffId, p_user: userId });
    return ok({ staff_id: staffId });
  } catch (e) {
    await deps.rpc('auth_delete_staff_row', { p_staff: staffId });
    return (e as { code?: string })?.code === 'email_exists' ? fail(409, 'email_exists') : fail(500, 'server');
  }
};
