import { describe, expect, it } from 'vitest';
import { handleStaffSignin } from '@/supabase/functions/_shared/staff-signin.ts';
import { handleStaffInvite } from '@/supabase/functions/_shared/staff-invite.ts';
import { handleStaffReset } from '@/supabase/functions/_shared/staff-reset.ts';
import { fakeDeps } from './edge-fakes';

const ctx = { ip: '1.2.3.4', authorization: 'Bearer x' };
const signin = { slug: 'irontemple', identifier: '9447011223', password: 'GymPulse@2026' };
const contexts = [{ slug: 'irontemple', role: 'front_desk', must_change_password: true }];
const lookupOk = () => ({ ok: true, staff_id: 's1', user_id: 'staff-user', email: 'reshma@irontemple.in' });

describe('staff-signin', () => {
  it('signs in, records success and returns session + contexts', async () => {
    const f = fakeDeps(
      { auth_staff_lookup: lookupOk, auth_record_attempt: () => null, auth_staff_contexts: () => contexts },
      { passwords: { 'reshma@irontemple.in': 'GymPulse@2026' } },
    );
    const r = await handleStaffSignin(signin, ctx, f.deps);
    expect(r).toEqual({ status: 200, body: { session: { access_token: 'at', refresh_token: 'rt' }, contexts, must_change_password: true } });
    expect(f.called('auth_record_attempt')[0]?.args).toMatchObject({ p_ok: true });
  });

  it('wrong password records a failure and returns 401', async () => {
    const f = fakeDeps({ auth_staff_lookup: lookupOk, auth_record_attempt: () => null }, { passwords: {} });
    const r = await handleStaffSignin(signin, ctx, f.deps);
    expect(r).toEqual({ status: 401, body: { error: 'wrong_password' } });
    expect(f.called('auth_record_attempt')[0]?.args).toMatchObject({ p_ok: false, p_reason: 'wrong_password' });
  });

  it('unknown identifier looks exactly like a wrong password, including the password round trip', async () => {
    const f = fakeDeps({ auth_staff_lookup: () => ({ error: 'unknown' }) });
    expect(await handleStaffSignin(signin, ctx, f.deps)).toEqual({ status: 401, body: { error: 'wrong_password' } });
    expect(f.called('admin.signInWithPassword')).toHaveLength(1);
  });

  it('disabled is revealed only after a correct password', async () => {
    const disabled = () => ({ ...lookupOk(), disabled: true });
    const wrong = fakeDeps({ auth_staff_lookup: disabled, auth_record_attempt: () => null }, { passwords: {} });
    expect(await handleStaffSignin(signin, ctx, wrong.deps)).toEqual({ status: 401, body: { error: 'wrong_password' } });
    const right = fakeDeps({ auth_staff_lookup: disabled, auth_record_attempt: () => null }, { passwords: { 'reshma@irontemple.in': 'GymPulse@2026' } });
    expect(await handleStaffSignin(signin, ctx, right.deps)).toEqual({ status: 403, body: { error: 'disabled' } });
  });

  it('rate limited → 429', async () => {
    expect((await handleStaffSignin(signin, ctx, fakeDeps({ auth_staff_lookup: () => ({ error: 'rate_limited' }) }).deps)).status).toBe(429);
  });

  it('a session whose contexts do not include this gym is refused', async () => {
    const f = fakeDeps(
      { auth_staff_lookup: lookupOk, auth_record_attempt: () => null, auth_staff_contexts: () => [{ slug: 'othergym', role: 'owner' }] },
      { passwords: { 'reshma@irontemple.in': 'GymPulse@2026' } },
    );
    expect(await handleStaffSignin(signin, ctx, f.deps)).toEqual({ status: 401, body: { error: 'wrong_password' } });
  });
});

const invite = { gym_id: '10000000-0000-0000-0000-000000000001', name: 'New Coach', phone: '9000000077', role: 'trainer', branch_ids: [] };

describe('staff-invite', () => {
  it('requires a signed-in caller who may manage staff', async () => {
    expect((await handleStaffInvite(invite, ctx, fakeDeps({}, { caller: null }).deps)).status).toBe(401);
    const f = fakeDeps({ auth_can_manage_staff: () => false }, { caller: 'u-reshma' });
    expect(await handleStaffInvite({ ...invite, temp_password: 'Strong#123' }, ctx, f.deps)).toEqual({ status: 403, body: { error: 'forbidden' } });
  });

  it('phone-only invite needs a strong temporary password', async () => {
    const f = fakeDeps({ auth_can_manage_staff: () => true }, { caller: 'u-anand' });
    expect(await handleStaffInvite({ ...invite, temp_password: '12345678' }, ctx, f.deps)).toEqual({ status: 400, body: { error: 'weak_password' } });
  });

  it('phone-only invite creates a synthetic-email user with the temp password and must-change flag', async () => {
    const f = fakeDeps(
      { auth_can_manage_staff: () => true, auth_create_staff: () => 'staff-9', auth_link_staff_user: () => null },
      { caller: 'u-anand' },
    );
    const r = await handleStaffInvite({ ...invite, temp_password: 'Strong#123' }, ctx, f.deps);
    expect(f.called('auth_create_staff')[0]?.args).toMatchObject({ p_actor: 'u-anand', p_user: null, p: { must_change_password: true } });
    expect(f.called('admin.createUser')[0]?.args).toEqual({ email: 's-staff-9@staff.gympulse.invalid', password: 'Strong#123' });
    expect(f.called('auth_link_staff_user')[0]?.args).toEqual({ p_staff: 'staff-9', p_user: 'user-1' });
    expect(r).toEqual({ status: 200, body: { staff_id: 'staff-9' } });
  });

  it('passes the home branch through to the staff row', async () => {
    const f = fakeDeps(
      { auth_can_manage_staff: () => true, auth_create_staff: () => 'staff-9', auth_link_staff_user: () => null },
      { caller: 'u-anand' },
    );
    const home = '20000000-0000-0000-0000-000000000002';
    await handleStaffInvite({ ...invite, temp_password: 'Strong#123', home_branch_id: home }, ctx, f.deps);
    expect(f.called('auth_create_staff')[0]?.args).toMatchObject({ p: { home_branch_id: home } });
  });

  it('email invite sends a Supabase invite to the right app', async () => {
    const f = fakeDeps(
      { auth_can_manage_staff: () => true, auth_create_staff: () => 'staff-9', auth_link_staff_user: () => null, auth_gym_slug: () => 'irontemple' },
      { caller: 'u-anand' },
    );
    await handleStaffInvite({ ...invite, email: 'coach@example.com' }, ctx, f.deps);
    expect(f.called('admin.inviteUserByEmail')[0]?.args).toEqual({ email: 'coach@example.com', redirectTo: 'https://irontemple.gympulse.app/t/reset/' });
  });

  it('a failed invite removes the staff row it created', async () => {
    const f = fakeDeps(
      { auth_can_manage_staff: () => true, auth_create_staff: () => 'staff-9', auth_gym_slug: () => 'irontemple', auth_delete_staff_row: () => null },
      { caller: 'u-anand' },
    );
    f.deps.admin.inviteUserByEmail = async () => {
      throw Object.assign(new Error('A user with this email address has already been registered'), { code: 'email_exists' });
    };
    expect(await handleStaffInvite({ ...invite, email: 'coach@example.com' }, ctx, f.deps)).toEqual({ status: 409, body: { error: 'email_exists' } });
    expect(f.called('auth_delete_staff_row')[0]?.args).toEqual({ p_staff: 'staff-9' });
  });

  it('duplicate phone → 409 and no auth user', async () => {
    const f = fakeDeps(
      { auth_can_manage_staff: () => true, auth_create_staff: () => { throw Object.assign(new Error('phone_exists'), { code: 'P0001' }); } },
      { caller: 'u-anand' },
    );
    expect(await handleStaffInvite({ ...invite, temp_password: 'Strong#123' }, ctx, f.deps)).toEqual({ status: 409, body: { error: 'phone_exists' } });
    expect(f.called('admin.createUser')).toHaveLength(0);
  });
});

const account = (synthetic: boolean) => () => ({ staff_id: 's1', user_id: 'u1', email: synthetic ? 's-s1@staff.gympulse.invalid' : 'reshma@irontemple.in', role: 'front_desk', slug: 'irontemple', synthetic });
const reset = { gym_id: '10000000-0000-0000-0000-000000000001', staff_id: '30000000-0000-0000-0000-000000000009' };

describe('staff-reset', () => {
  it('sends a reset email to the portal for desk roles', async () => {
    const f = fakeDeps({ auth_staff_account: account(false) }, { caller: 'u-anand' });
    expect((await handleStaffReset({ ...reset, action: 'email' }, ctx, f.deps)).status).toBe(200);
    expect(f.called('admin.resetPasswordForEmail')[0]?.args).toEqual({ email: 'reshma@irontemple.in', redirectTo: 'https://irontemple.gympulse.app/admin/reset/' });
  });

  it('phone-only staff have no email to reset', async () => {
    const f = fakeDeps({ auth_staff_account: account(true) }, { caller: 'u-anand' });
    expect(await handleStaffReset({ ...reset, action: 'email' }, ctx, f.deps)).toEqual({ status: 400, body: { error: 'no_email' } });
  });

  it('temporary password: strong, set, must change, old sessions revoked', async () => {
    const f = fakeDeps({ auth_staff_account: account(true), auth_mark_must_change: () => null, auth_revoke_sessions: () => null }, { caller: 'u-anand' });
    await handleStaffReset({ ...reset, action: 'temp_password', temp_password: 'Strong#123' }, ctx, f.deps);
    expect(f.called('admin.updateUserPassword')[0]?.args).toEqual({ userId: 'u1', password: 'Strong#123' });
    expect(f.called('auth_mark_must_change')[0]?.args).toEqual({ p_staff: 's1', p_value: true });
    expect(f.called('auth_revoke_sessions')).toHaveLength(1);
  });

  it('sign out of all devices revokes sessions', async () => {
    const f = fakeDeps({ auth_staff_account: account(false), auth_revoke_sessions: () => null }, { caller: 'u-anand' });
    expect((await handleStaffReset({ ...reset, action: 'signout_all' }, ctx, f.deps)).status).toBe(200);
    expect(f.called('auth_revoke_sessions')[0]?.args).toEqual({ p_user: 'u1' });
  });

  it('forbidden when the account lookup refuses', async () => {
    const f = fakeDeps({ auth_staff_account: () => { throw Object.assign(new Error('forbidden'), { code: '42501' }); } }, { caller: 'u-divya' });
    expect(await handleStaffReset({ ...reset, action: 'signout_all' }, ctx, f.deps)).toEqual({ status: 403, body: { error: 'forbidden' } });
  });
});

describe('staff-signin on a gym that is not open yet', () => {
  it('non-owners get "not_open" after the password is proven', async () => {
    const f = fakeDeps({ auth_staff_lookup: lookupOk, auth_record_attempt: () => null, auth_staff_contexts: () => contexts, auth_staff_access: () => 'pending' },
      { passwords: { 'reshma@irontemple.in': 'GymPulse@2026' } });
    expect(await handleStaffSignin(signin, ctx, f.deps)).toEqual({ status: 403, body: { error: 'not_open' } });
  });
});

describe('staff-signin on a paused gym', () => {
  it('non-owners get "paused" only after the password is proven; no session is returned', async () => {
    const f = fakeDeps(
      { auth_staff_lookup: lookupOk, auth_record_attempt: () => null, auth_staff_contexts: () => contexts, auth_staff_access: () => 'paused' },
      { passwords: { 'reshma@irontemple.in': 'GymPulse@2026' } },
    );
    expect(await handleStaffSignin(signin, ctx, f.deps)).toEqual({ status: 403, body: { error: 'paused' } });
    const wrong = fakeDeps({ auth_staff_lookup: lookupOk, auth_record_attempt: () => null, auth_staff_access: () => 'paused' }, { passwords: {} });
    expect(await handleStaffSignin(signin, ctx, wrong.deps)).toEqual({ status: 401, body: { error: 'wrong_password' } });
  });
});
