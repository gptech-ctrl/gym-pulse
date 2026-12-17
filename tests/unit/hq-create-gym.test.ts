import { describe, expect, it } from 'vitest';
import { handleHqCreateGym } from '@/supabase/functions/_shared/hq-create-gym.ts';
import { handleHqInviteAdmin } from '@/supabase/functions/_shared/hq-invite-admin.ts';
import { fakeDeps } from './edge-fakes';

const ctx = { ip: '1.2.3.4', authorization: 'Bearer x' };
const input = {
  name: 'Flex Zone Fitness', city: 'Thrissur', slug: 'flexzone',
  owner: { name: 'Riya Thomas', phone: '98470 11122', email: 'Owner@FlexZone.in' },
  plan_id: '00000000-0000-4000-8000-000000000001', cycle: 'monthly', trial: true,
};
const hq = { caller: 'hq-1', aal: 'aal2' };

describe('hq-create-gym (super admin adds a gym)', () => {
  it('needs a signed-in HQ admin who passed the two-step check', async () => {
    expect((await handleHqCreateGym(input, { ...ctx, authorization: null }, fakeDeps({}).deps)).status).toBe(401);
    const f = fakeDeps({}, { caller: 'hq-1', aal: 'aal1' });
    expect(await handleHqCreateGym(input, ctx, f.deps)).toEqual({ status: 403, body: { error: 'mfa_required' } });
  });

  it('refuses a caller who may not add gyms, before anything is created or emailed', async () => {
    const f = fakeDeps({ hq_caller_can: () => false }, hq);
    expect(await handleHqCreateGym(input, ctx, f.deps)).toEqual({ status: 403, body: { error: 'forbidden' } });
    expect(f.called('hq_caller_can')[0]?.args).toEqual({ p_user: 'hq-1', p_session: 'session-1', p_perm: 'gyms.add' });
    expect(f.called('admin.inviteUserByEmail')).toHaveLength(0);
  });

  it('refuses a bad web address and a taken one', async () => {
    const f = fakeDeps({ hq_caller_can: () => true, slug_available: () => false }, hq);
    expect((await handleHqCreateGym({ ...input, slug: '../x' }, ctx, f.deps)).status).toBe(400);
    expect(await handleHqCreateGym(input, ctx, f.deps)).toEqual({ status: 409, body: { error: 'slug_taken' } });
    expect(f.called('admin.inviteUserByEmail')).toHaveLength(0);
  });

  it('invites the gym admin, creates the gym and returns its code', async () => {
    const f = fakeDeps({
      hq_caller_can: () => true, slug_available: () => true,
      hq_create_gym_rows: () => ({ gym_id: 'g1', slug: 'flexzone', gym_code: 'GP-0009' }),
    }, hq);
    expect(await handleHqCreateGym(input, ctx, f.deps)).toEqual({ status: 200, body: { slug: 'flexzone', gym_code: 'GP-0009', gym_id: 'g1' } });
    expect(f.called('admin.inviteUserByEmail')[0]?.args).toEqual({ email: 'owner@flexzone.in', redirectTo: 'https://flexzone.gympulse.app/admin/reset/' });
    expect(f.called('hq_create_gym_rows')[0]?.args).toMatchObject({ p_actor: 'hq-1', p_session: 'session-1', p_user: 'invited-user', p: { slug: 'flexzone', trial: true } });
  });

  it('removes the invited account when the gym cannot be created', async () => {
    const f = fakeDeps({
      hq_caller_can: () => true, slug_available: () => true,
      hq_create_gym_rows: () => { throw Object.assign(new Error('slug_taken'), { code: 'P0001' }); },
    }, hq);
    expect(await handleHqCreateGym(input, ctx, f.deps)).toEqual({ status: 409, body: { error: 'slug_taken' } });
    expect(f.called('admin.deleteUser')[0]?.args).toEqual({ id: 'invited-user' });
  });
});

describe('hq-invite-admin (super admin adds an HQ user)', () => {
  const admin = { name: 'Asha Menon', email: 'Asha@GymPulse.app', role: 'support' };
  it('only a super admin with the two-step check may invite', async () => {
    const f = fakeDeps({ hq_caller_can: () => false }, hq);
    expect((await handleHqInviteAdmin(admin, ctx, f.deps)).status).toBe(403);
    expect(f.called('admin.inviteUserByEmail')).toHaveLength(0);
  });
  it('invites to the console and records the admin', async () => {
    const f = fakeDeps({ hq_caller_can: () => true, hq_add_admin: () => null }, hq);
    expect(await handleHqInviteAdmin(admin, ctx, f.deps)).toEqual({ status: 200, body: { user_id: 'invited-user' } });
    expect(f.called('admin.inviteUserByEmail')[0]?.args).toMatchObject({ email: 'asha@gympulse.app' });
    expect(f.called('hq_add_admin')[0]?.args).toEqual({ p_actor: 'hq-1', p_user: 'invited-user', p_name: 'Asha Menon', p_email: 'asha@gympulse.app', p_role: 'support' });
  });
  it('refuses an unknown role', async () => {
    const f = fakeDeps({ hq_caller_can: () => true }, hq);
    expect((await handleHqInviteAdmin({ ...admin, role: 'owner' }, ctx, f.deps)).status).toBe(400);
  });
});
