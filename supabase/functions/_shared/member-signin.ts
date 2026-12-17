import { memberEmail, memberSigninInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';

type Decision =
  | { ok: true; member_id: string; user_id: string | null; first_time: boolean; also_staff: boolean }
  | { error: string; [k: string]: unknown };

const STATUS: Record<string, number> = { wrong_code: 401, expired: 403, device_limit: 403, rate_limited: 429, no_gym: 404 };

export const handleMemberSignin: Handler = async (body, ctx, deps) => {
  const parsed = memberSigninInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const i = parsed.data;
  const access = await deps.rpc<string | null>('auth_gym_access', { p_slug: i.slug });
  if (access === 'paused' || access === 'pending') return fail(403, access === 'paused' ? 'paused' : 'not_open');

  const d = await deps.rpc<Decision>('auth_member_signin', {
    p_slug: i.slug, p_phone: i.phone, p_code: i.code, p_device_id: i.device_id, p_device_label: i.device_label, p_ip: ctx.ip,
  });
  if ('error' in d) {
    const { error, ...extra } = d;
    return fail(STATUS[error] ?? 400, error, extra);
  }

  const email = memberEmail(d.member_id);
  let userId = d.user_id;
  if (!userId) {
    userId = (await deps.admin.createUser(email))?.id ?? (await deps.admin.findUserIdByEmail(email));
    if (!userId) return fail(500, 'server');
    await deps.rpc('auth_link_member_user', { p_member: d.member_id, p_user: userId });
  }
  const { token_hash } = await deps.admin.generateMagicLink(email);
  return ok({ token_hash, first_time: d.first_time, also_staff: d.also_staff, member_id: d.member_id });
};
