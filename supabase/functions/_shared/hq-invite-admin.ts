import { hqInviteAdminInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';
import { isRefusal, requireHq } from './hq-auth.ts';

// HQ console → Admin users → Invite (§2.7). Super admin only. The invitee sets a password, then must set up the
// two-step check on first sign-in.
export const handleHqInviteAdmin: Handler = async (body, ctx, deps) => {
  const who = await requireHq(ctx, deps, 'admins');
  if (isRefusal(who)) return who;
  const parsed = hqInviteAdminInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const a = parsed.data;
  let user: { id: string };
  try {
    user = await deps.admin.inviteUserByEmail(a.email, deps.consoleUrl('/hq/reset/'));
  } catch (e) {
    return (e as { code?: string })?.code === 'email_exists' ? fail(409, 'email_exists') : fail(500, 'server');
  }
  try {
    await deps.rpc('hq_add_admin', { p_actor: who.user, p_user: user.id, p_name: a.name, p_email: a.email, p_role: a.role });
    return ok({ user_id: user.id });
  } catch (e) {
    await deps.admin.deleteUser(user.id).catch(() => undefined);
    return (e as { code?: string })?.code === '42501' ? fail(403, 'forbidden') : fail(500, 'server');
  }
};
