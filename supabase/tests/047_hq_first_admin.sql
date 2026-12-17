-- Update 1.1 (T12): the first super admin is made once, by the secret-key script scripts/hq-first-admin.ts.
begin;
select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'first@gympulse.in'), ('00000000-0000-0000-0000-0000000000a2', 'second@gympulse.in');

select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select hq_first_admin('00000000-0000-0000-0000-0000000000a1', 'First', 'first@gympulse.in') $$, '42501', null, 'a signed-in user cannot make an HQ admin');
reset role;

select tests.as_service();
select lives_ok($$ select hq_first_admin('00000000-0000-0000-0000-0000000000a1', 'First', 'First@GymPulse.in') $$, 'the secret key makes the first super admin');
reset role;
select is((select row(role, status, is_first, email)::text from hq_admins), '(super_admin,invited,t,first@gympulse.in)', 'super admin, invited, first, email lower-cased');
select is((select action from platform_audit order by id desc limit 1), 'admin.added', 'audited');

select tests.as_service();
select throws_ok($$ select hq_first_admin('00000000-0000-0000-0000-0000000000a2', 'Second', 'second@gympulse.in') $$, '22023', 'hq_admin_exists', 'only once: later admins are invited from the console');
reset role;
select is((select count(*)::int from hq_admins), 1, 'still one');

select * from finish();
rollback;
