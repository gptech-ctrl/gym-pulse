import { describe, expect, it } from 'vitest';
import { handleMemberSignin } from '@/supabase/functions/_shared/member-signin.ts';
import { handleRequestCode } from '@/supabase/functions/_shared/member-request-code.ts';
import { fakeDeps } from './edge-fakes';

const ctx = { ip: '1.2.3.4', authorization: null };
const input = { slug: 'irontemple', phone: '9446022871', code: '418203', device_id: 'device-0001', device_label: 'Android · Chrome' };
const okRow = { ok: true, member_id: 'm1', user_id: null, gym_id: 'g1', name: 'Aparna R.', first_time: true, also_staff: false };

describe('member-signin', () => {
  it('rejects an invalid body', async () => {
    const f = fakeDeps({});
    const r = await handleMemberSignin({ ...input, code: '12' }, ctx, f.deps);
    expect(r).toEqual({ status: 400, body: { error: 'invalid' } });
    expect(f.calls).toHaveLength(0);
  });

  it('passes the decision through and creates no user on a wrong code', async () => {
    const f = fakeDeps({ auth_member_signin: () => ({ error: 'wrong_code' }) });
    const r = await handleMemberSignin(input, ctx, f.deps);
    expect(r).toEqual({ status: 401, body: { error: 'wrong_code' } });
    expect(f.called('admin.createUser')).toHaveLength(0);
    expect(f.called('auth_member_signin')[0]?.args).toMatchObject({ p_slug: 'irontemple', p_ip: '1.2.3.4', p_device_id: 'device-0001' });
  });

  it('maps expired, device_limit and rate_limited with their details', async () => {
    const exp = await handleMemberSignin(input, ctx, fakeDeps({ auth_member_signin: () => ({ error: 'expired', ends_on: '2026-12-04', gym_phone: '+91', whatsapp: null }) }).deps);
    expect(exp).toEqual({ status: 403, body: { error: 'expired', ends_on: '2026-12-04', gym_phone: '+91', whatsapp: null } });
    const dev = await handleMemberSignin(input, ctx, fakeDeps({ auth_member_signin: () => ({ error: 'device_limit', limit: 2 }) }).deps);
    expect(dev).toEqual({ status: 403, body: { error: 'device_limit', limit: 2 } });
    const rl = await handleMemberSignin(input, ctx, fakeDeps({ auth_member_signin: () => ({ error: 'rate_limited' }) }).deps);
    expect(rl.status).toBe(429);
  });

  it('first sign-in creates the synthetic user, links it and returns a magic-link hash', async () => {
    const f = fakeDeps({ auth_member_signin: () => okRow, auth_link_member_user: () => null });
    const r = await handleMemberSignin(input, ctx, f.deps);
    expect(f.called('admin.createUser')[0]?.args).toEqual({ email: 'm-m1@members.gympulse.invalid', password: undefined });
    expect(f.called('auth_link_member_user')[0]?.args).toEqual({ p_member: 'm1', p_user: 'user-1' });
    expect(r).toEqual({ status: 200, body: { token_hash: 'hash-for-m-m1@members.gympulse.invalid', first_time: true, also_staff: false, member_id: 'm1' } });
  });

  it('reuses the linked user on later sign-ins', async () => {
    const f = fakeDeps({ auth_member_signin: () => ({ ...okRow, user_id: 'u9', first_time: false }) });
    const r = await handleMemberSignin(input, ctx, f.deps);
    expect(f.called('admin.createUser')).toHaveLength(0);
    expect(r.body.first_time).toBe(false);
  });

  it('recovers when the auth user exists but was never linked', async () => {
    const f = fakeDeps({ auth_member_signin: () => okRow, auth_link_member_user: () => null });
    f.users.set('m-m1@members.gympulse.invalid', 'old-user');
    await handleMemberSignin(input, ctx, f.deps);
    expect(f.called('auth_link_member_user')[0]?.args).toEqual({ p_member: 'm1', p_user: 'old-user' });
  });
});

describe('member-request-code', () => {
  it('answers the same whether or not the phone is a member', async () => {
    const f = fakeDeps({ auth_request_code: () => ({ ok: true }) });
    const a = await handleRequestCode({ slug: 'irontemple', phone: '9446022871' }, ctx, f.deps);
    const b = await handleRequestCode({ slug: 'irontemple', phone: '9000000001', name: 'X' }, ctx, f.deps);
    expect(a).toEqual(b);
    expect(a).toEqual({ status: 200, body: { ok: true, message: 'Request sent — the gym will share your code' } });
  });

  it('rate limits', async () => {
    const r = await handleRequestCode({ slug: 'irontemple', phone: '9446022871' }, ctx, fakeDeps({ auth_request_code: () => ({ error: 'rate_limited' }) }).deps);
    expect(r.status).toBe(429);
  });
});

describe('gym not open yet (pending)', () => {
  it('member sign-in and code requests say not_open', async () => {
    const f = fakeDeps({ auth_gym_access: () => 'pending' });
    expect(await handleMemberSignin(input, ctx, f.deps)).toEqual({ status: 403, body: { error: 'not_open' } });
    expect(await handleRequestCode({ slug: 'irontemple', phone: '9446022871' }, ctx, f.deps)).toEqual({ status: 403, body: { error: 'not_open' } });
  });
});

describe('paused gym', () => {
  it('member sign-in says paused before checking the code', async () => {
    const f = fakeDeps({ auth_gym_access: () => 'paused' });
    expect(await handleMemberSignin(input, ctx, f.deps)).toEqual({ status: 403, body: { error: 'paused' } });
    expect(f.called('auth_member_signin')).toHaveLength(0);
  });
  it('code requests say paused too', async () => {
    const f = fakeDeps({ auth_gym_access: () => 'paused' });
    expect(await handleRequestCode({ slug: 'irontemple', phone: '9446022871' }, ctx, f.deps)).toEqual({ status: 403, body: { error: 'paused' } });
    expect(f.called('auth_request_code')).toHaveLength(0);
  });
});
