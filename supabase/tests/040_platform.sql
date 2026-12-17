-- Update 1.1: platform tables, gym status mapping, HQ identity and roles, append-only audit.
begin;
select plan(30);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);

-- ---------- Status mapping and sync ----------
select is((select status_v2::text from gyms where slug = 'irontemple'), 'active', 'an active gym maps to active');
insert into gyms (slug, name, status) values ('oldpaused', 'Old Paused', 'paused'), ('oldpending', 'Old Pending', 'pending'), ('freshactive', 'Fresh Active', 'active');
select is((select status_v2::text from gyms where slug = 'oldpaused'), 'disabled', 'a paused gym maps to disabled');
select is((select status_v2::text from gyms where slug = 'oldpending'), 'trial', 'a pending gym maps to trial');
select is((select trial_ends_on from gym_subscriptions s join gyms g on g.id = s.gym_id where g.slug = 'oldpending'),
  current_date + 14, 'a trial gym''s trial ends 14 days on');
update gyms set status_v2 = 'disabled' where slug = 'oldpending';
select is((select status from gyms where slug = 'oldpending'), 'paused', 'disabling keeps the old status column in step');
update gyms set status = 'active' where slug = 'oldpaused';
select is((select status_v2::text from gyms where slug = 'oldpaused'), 'active', 'the old status path still moves the new column');
select matches((select gym_code from gyms where slug = 'irontemple'), '^GP-[0-9]{4}$', 'gyms get a GP-0001 style code');

-- ---------- Plans and subscriptions ----------
select is((select count(*)::int from platform_plans where name in ('Starter', 'Growth', 'Pro')), 3, 'three plans are seeded');
select is((select monthly_paise || '/' || yearly_paise || '/' || max_branches || '/' || max_members || '/' || max_staff from platform_plans where name = 'Growth'),
  '249900/2499000/3/1500/20', 'Growth prices and limits');
select is((select count(*)::int from gyms g where not exists (select 1 from gym_subscriptions s where s.gym_id = g.id)), 0,
  'every gym has a subscription');
select is((select p.name || ' ' || s.cycle || ' ' || s.price_paise || ' ' || (s.paid_till = current_date + 365)::text
           from gym_subscriptions s join platform_plans p on p.id = s.plan_id join gyms g on g.id = s.gym_id where g.slug = 'freshactive'),
  'Growth yearly 2499000 true', 'an active gym is on Growth yearly, paid for a year');
select is((select platform_backfill_overrides(current_setting('t.g')::uuid) ->> 'members')::int >= (select count(*)::int from members where gym_id = current_setting('t.g')::uuid),
  true, 'existing gyms keep limits at least their current counts');
-- Gyms that exist when the migration runs take the existing-gym path (the seed gym is created after it).
delete from gym_subscriptions where gym_id = (select id from gyms where slug = 'oldpaused');
select platform_init_gym((select id from gyms where slug = 'oldpaused'), true);
select is((select feature_overrides from gyms where slug = 'oldpaused') ?& array['events','diet','leads','multi_branch','scheduled_reports'], true,
  'existing gyms keep every feature on');

-- ---------- Append-only audit ----------
select platform_log('test.entry', current_setting('t.g')::uuid, 'test', '{}');
select throws_ok($$ update platform_audit set action = 'x' $$, 'P0001', 'platform_audit is append-only', 'audit rows cannot be changed by postgres');
select throws_ok($$ delete from platform_audit $$, 'P0001', 'platform_audit is append-only', 'audit rows cannot be deleted by postgres');
select tests.as_service();
select throws_ok($$ delete from platform_audit $$, 'P0001', 'platform_audit is append-only', 'audit rows cannot be deleted with the secret key');
select tests.reset_role();
select tests.as_hq('boss@gympulse.app');
select throws_ok($$ update platform_audit set action = 'x' $$, '42501', null, 'a super admin cannot change audit rows');
select is((select count(*)::int from platform_audit where action = 'test.entry'), 1, 'a super admin reads the audit log');
select tests.reset_role();

-- ---------- HQ identity ----------
select tests.as_hq('boss@gympulse.app', 'super_admin', 'aal1');
select is(hq_role(), null, 'no HQ role before the two-step check');
select tests.reset_role();
select tests.as_hq('boss@gympulse.app');
select is(hq_role()::text, 'super_admin', 'HQ role after the two-step check');
select tests.reset_role();

-- §2.7 role table: 4 roles × 9 permissions.
create temp table want (role text, perm text, ok boolean);
insert into want select r, p, (r, p) in (
  ('super_admin','gyms.view'),('super_admin','gyms.add'),('super_admin','gyms.status'),('super_admin','billing'),('super_admin','support'),
  ('super_admin','announce'),('super_admin','admins'),('super_admin','audit'),('super_admin','plans'),
  ('support','gyms.view'),('support','gyms.add'),('support','support'),('support','announce'),('support','audit'),
  ('billing','gyms.view'),('billing','gyms.status'),('billing','billing'),('billing','audit'),
  ('read_only','gyms.view'),('read_only','audit'))
from unnest(array['super_admin','support','billing','read_only']) r,
     unnest(array['gyms.view','gyms.add','gyms.status','billing','support','announce','admins','audit','plans']) p;
grant select on want to authenticated;
select is((select count(*)::int from want w where hq_can_role(w.role::hq_role, w.perm) <> w.ok), 0, 'hq_can follows the §2.7 role table (36 cases)');
select tests.as_hq('help@gympulse.app', 'support');
select is(hq_can('admins'), false, 'support cannot manage admins');
select is(hq_can('gyms.add'), true, 'support can add gyms');
select tests.reset_role();

-- ---------- Gym side RLS ----------
select tests.as_user(tests.staff_uid('Anand'));
select is(hq_role(), null, 'a gym admin has no HQ role');
select is((select count(*)::int from gym_subscriptions), 1, 'a gym admin sees only their own subscription');
select is((select count(*)::int from platform_audit), 0, 'a gym admin cannot read the platform audit');
select is((select count(*)::int from hq_admins), 0, 'a gym admin cannot see HQ admins');
select tests.reset_role();

-- ---------- Platform and gym access are separate ----------
select throws_ok(format($$ insert into hq_admins (user_id, name, email, role) values (%L, 'x', 'anand-hq@x.in', 'support') $$, tests.staff_uid('Anand')),
  'P0001', 'gym staff cannot be HQ admins', 'gym staff cannot be HQ admins');
select throws_ok(format($$ insert into staff (gym_id, user_id, name, phone, role) values (%L, %L, 'HQ', '+919000000999', 'trainer') $$,
  current_setting('t.g'), tests.hq_uid('boss@gympulse.app')),
  'P0001', 'HQ admins cannot be gym staff', 'HQ admins cannot be gym staff');

-- ---------- Locked-down functions ----------
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('platform_log','system_mode','platform_init_gym','platform_backfill_overrides','hq_can_role')
           and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 0,
  'internal platform helpers are not callable by signed-in users');

select * from finish();
rollback;
