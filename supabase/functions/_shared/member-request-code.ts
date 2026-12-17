import { requestCodeInput } from './schemas.ts';
import { type Handler, fail, ok } from './deps.ts';

import { REQUEST_SENT } from './messages.ts';
export { REQUEST_SENT };

// Same answer whether or not the phone belongs to a member (no account probing).
export const handleRequestCode: Handler = async (body, ctx, deps) => {
  const parsed = requestCodeInput.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid');
  const access = await deps.rpc<string | null>('auth_gym_access', { p_slug: parsed.data.slug });
  if (access === 'paused' || access === 'pending') return fail(403, access === 'paused' ? 'paused' : 'not_open');
  const r = await deps.rpc<{ ok?: true; error?: string }>('auth_request_code', {
    p_slug: parsed.data.slug, p_phone: parsed.data.phone, p_name: parsed.data.name ?? null, p_ip: ctx.ip,
  });
  if (r.error === 'rate_limited') return fail(429, 'rate_limited');
  if (r.error) return fail(r.error === 'no_gym' ? 404 : 400, r.error);
  return ok({ ok: true, message: REQUEST_SENT });
};
