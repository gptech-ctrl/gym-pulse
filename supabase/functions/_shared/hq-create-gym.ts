import { hqCreateGymInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';
import { isRefusal, requireHq } from './hq-auth.ts';

// HQ console → Gyms → Add gym (SUPER-ADMIN-AND-REPORTS §2.3). Invites the gym admin by email (they set their own
// password), then creates gym, first branch, subscription, gym admin and the audit entry in one transaction.
// If the rows can't be made, the invited account is removed so the email can be used again.
export const handleHqCreateGym: Handler = async (body, ctx, deps) => {
  const who = await requireHq(ctx, deps, 'gyms.add');
  if (isRefusal(who)) return who;
  const parsed = hqCreateGymInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const g = parsed.data;
  if (!(await deps.rpc<boolean>('slug_available', { p_slug: g.slug }))) return fail(409, 'slug_taken');

  let user: { id: string };
  try {
    user = await deps.admin.inviteUserByEmail(g.owner.email, deps.appUrl(g.slug, '/admin/reset/'));
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'email_exists') return fail(409, 'email_exists');
    if (code === 'email_address_invalid') return fail(400, 'invalid', { reason: 'email' });
    return fail(500, 'server');
  }
  try {
    const r = await deps.rpc<{ gym_id: string; slug: string; gym_code: string }>('hq_create_gym_rows', {
      p_actor: who.user, p_session: who.session, p_user: user.id, p: g,
    });
    return ok({ slug: r.slug, gym_code: r.gym_code, gym_id: r.gym_id });
  } catch (e) {
    await deps.admin.deleteUser(user.id).catch(() => undefined);
    const err = e as { message?: string; code?: string };
    if (err?.message?.includes('slug_taken')) return fail(409, 'slug_taken');
    if (err?.message?.includes('phone_exists')) return fail(409, 'phone_exists');
    if (err?.code === '42501') return fail(403, 'forbidden');
    if (err?.code === '22023') return fail(400, 'invalid', { reason: err.message });
    return fail(500, 'server');
  }
};
