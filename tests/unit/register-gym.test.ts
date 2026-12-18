import { describe, expect, it } from 'vitest';
import { handleRegisterGym } from '@/supabase/functions/_shared/register-gym.ts';
import { fakeDeps } from './edge-fakes';

const ctx = { ip: '1.2.3.4', authorization: null };
const input = {
  gym_name: 'Flex Zone Fitness', slug: 'flexzone', city: 'Thrissur',
  owner_name: 'Riya Thomas', phone: '98470 11122', email: 'Owner@FlexZone.in', password: 'Strong#pass1',
};
const allowed = () => true;
const created = () => ({ gym_id: 'g1', slug: 'flexzone' });

describe('register-gym', () => {
  it('creates the owner account, then the gym, and returns where to sign in', async () => {
    const f = fakeDeps({ auth_register_attempt: allowed, auth_register_gym: created });
    const r = await handleRegisterGym(input, ctx, f.deps);
    expect(r).toEqual({ status: 200, body: { slug: 'flexzone', admin_url: 'https://flexzone.gympulse.app/admin/' } });
    expect(f.called('admin.createUser')[0]?.args).toEqual({ email: 'owner@flexzone.in', password: 'Strong#pass1' });
    expect(f.called('auth_register_gym')[0]?.args).toMatchObject({ p_user: 'user-1', p: { slug: 'flexzone', email: 'owner@flexzone.in' } });
    expect(f.called('auth_register_gym')[0]?.args).not.toHaveProperty('p.password');
  });

  it('passes on the plan and billing cycle picked on the home page', async () => {
    const f = fakeDeps({ auth_register_attempt: allowed, auth_register_gym: created });
    const plan = '7d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b';
    await handleRegisterGym({ ...input, plan_id: plan, cycle: 'monthly' }, ctx, f.deps);
    expect(f.called('auth_register_gym')[0]?.args).toMatchObject({ p: { plan_id: plan, cycle: 'monthly' } });
  });

  it('refuses a cycle that is not monthly or yearly', async () => {
    const f = fakeDeps({ auth_register_attempt: allowed, auth_register_gym: created });
    expect((await handleRegisterGym({ ...input, cycle: 'weekly' }, ctx, f.deps)).status).toBe(400);
  });

  it('turns the auth service refusing the email or password into a clear answer, not a server error', async () => {
    const refuse = (code: string) => {
      const f = fakeDeps({ auth_register_attempt: allowed });
      f.deps.admin.createUser = async () => { throw Object.assign(new Error('Email address "owner@flexzone.in" is invalid'), { code }); };
      return handleRegisterGym(input, ctx, f.deps);
    };
    expect(await refuse('email_address_invalid')).toEqual({ status: 400, body: { error: 'invalid', reason: 'email' } });
    expect(await refuse('weak_password')).toEqual({ status: 400, body: { error: 'weak_password' } });
    await expect(refuse('unexpected_failure')).rejects.toThrow();
  });

  it('is rate limited per IP before anything is created', async () => {
    const f = fakeDeps({ auth_register_attempt: () => false });
    expect(await handleRegisterGym(input, ctx, f.deps)).toEqual({ status: 429, body: { error: 'rate_limited' } });
    expect(f.called('admin.createUser')).toHaveLength(0);
  });

  it('refuses bad input and weak passwords without touching the database', async () => {
    const f = fakeDeps({});
    expect((await handleRegisterGym({ ...input, slug: 'No Spaces' }, ctx, f.deps)).status).toBe(400);
    expect(await handleRegisterGym({ ...input, password: '12345678' }, ctx, f.deps)).toEqual({ status: 400, body: { error: 'weak_password' } });
    expect(f.calls).toHaveLength(0);
  });

  it('an email that already has an account → 409 email_exists', async () => {
    const f = fakeDeps({ auth_register_attempt: allowed, auth_register_gym: created });
    f.users.set('owner@flexzone.in', 'someone');
    expect(await handleRegisterGym(input, ctx, f.deps)).toEqual({ status: 409, body: { error: 'email_exists' } });
    expect(f.called('auth_register_gym')).toHaveLength(0);
  });

  it('sign-ups switched off in HQ → 403 signups_closed and the new account is removed', async () => {
    const f = fakeDeps({
      auth_register_attempt: allowed,
      auth_register_gym: () => { throw Object.assign(new Error('signups_closed'), { code: '22023', message: 'signups_closed' }); },
    });
    expect(await handleRegisterGym(input, ctx, f.deps)).toEqual({ status: 403, body: { error: 'signups_closed' } });
    expect(f.called('admin.deleteUser')[0]?.args).toEqual({ id: 'user-1' });
  });

  it('address taken → 409 slug_taken and the new account is removed', async () => {
    const f = fakeDeps({
      auth_register_attempt: allowed,
      auth_register_gym: () => { throw Object.assign(new Error('slug_taken'), { code: 'P0001', message: 'slug_taken' }); },
    });
    expect(await handleRegisterGym(input, ctx, f.deps)).toEqual({ status: 409, body: { error: 'slug_taken' } });
    expect(f.called('admin.deleteUser')[0]?.args).toEqual({ id: 'user-1' });
  });

  it('any other failure → 500 and the new account is removed', async () => {
    const f = fakeDeps({ auth_register_attempt: allowed, auth_register_gym: () => { throw new Error('boom'); } });
    expect(await handleRegisterGym(input, ctx, f.deps)).toEqual({ status: 500, body: { error: 'server' } });
    expect(f.called('admin.deleteUser')).toHaveLength(1);
  });
});
