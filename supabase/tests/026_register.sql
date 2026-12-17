-- Phase 8: register your gym (slug check for anyone; creation by the register-gym function only).
begin;
select plan(21);

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@flexzone.in', now());

-- ---------- Address check ----------
select tests.as_anon();
select is(public.slug_available('flexzone'), true, 'a free address is available');
select is(public.slug_available('irontemple'), false, 'a taken address is not');
select is(public.slug_available('admin'), false, 'a reserved address is not');
select is(public.slug_available('No Spaces!'), false, 'an invalid address is not');
select throws_ok($$ select public.auth_register_gym('{}'::jsonb, null) $$, '42501', null, 'anon cannot create a gym');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.auth_register_gym('{}'::jsonb, null) $$, '42501', null, 'a signed-in owner cannot call it either');
select tests.reset_role();

-- ---------- Creation ----------
select tests.as_service();
select lives_ok($$ select public.auth_register_gym(
  '{"gym_name":"Flex Zone Fitness","slug":"flexzone","city":"Thrissur","owner_name":"Riya Thomas","phone":"9847011122","email":"owner@flexzone.in"}',
  '90000000-0000-0000-0000-000000000001') $$, 'the function creates a gym');
select throws_ok($$ select public.auth_register_gym(
  '{"gym_name":"Flex Two","slug":"flexzone","city":"Kochi","owner_name":"Someone Else","phone":"9847011133","email":"x@y.in"}',
  '90000000-0000-0000-0000-000000000001') $$, 'P0001', 'slug_taken', 'the same address twice is refused');
select is((select count(*) from (select public.auth_register_attempt('5.6.7.8') ok from generate_series(1, 5)) x where ok), 5::bigint, 'five tries per IP per hour');
select is(public.auth_register_attempt('5.6.7.8'), false, 'the sixth is refused');
select is(public.auth_register_attempt('5.6.7.9'), true, 'another IP is not affected');
create temp table locks_before as select count(*) n from pg_locks where locktype = 'advisory' and pid = pg_backend_pid();
select public.auth_register_attempt('5.6.7.10');
select is((select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()) - (select n from locks_before), 1::bigint,
          'each IP is counted under a lock, so simultaneous tries cannot all pass');
select tests.reset_role();

select is((select status_v2 || ':' || member_no_prefix from gyms where slug = 'flexzone'), 'trial:FZF', 'starts on a free trial (update 1.1), receipt prefix from the initials');
select is((select trial_ends_at from gyms where slug = 'flexzone'), null, 'no trial');
select is((select count(*) from branches b join gyms g on g.id = b.gym_id where g.slug = 'flexzone' and b.area = 'Thrissur'), 1::bigint, 'first branch in the city');
select is((select s.role::text || ':' || s.status::text || ':' || s.phone from staff s join gyms g on g.id = s.gym_id where g.slug = 'flexzone'),
          'owner:active:+919847011122', 'owner staff row, active, phone normalised');
select is((select count(*) from staff_branches sb join staff s on s.id = sb.staff_id join gyms g on g.id = s.gym_id where g.slug = 'flexzone'), 1::bigint, 'owner works in the branch');
select is((select string_agg(p.name || '=' || p.price_paise, ',' order by p.sort) from plans p join gyms g on g.id = p.gym_id where g.slug = 'flexzone'),
          'Monthly=150000,Quarterly=399900,Half-yearly=749900,Yearly=1299900', 'default plans');
select ok((select count(*) from checklist_tasks c join gyms g on g.id = c.gym_id where g.slug = 'flexzone') >= 4, 'default checklist');

select tests.as_user('90000000-0000-0000-0000-000000000001');
select is((select count(*) from gyms where public.is_owner(id)), 1::bigint, 'the new owner owns exactly one gym');
select is((select count(*) from members), 0::bigint, 'and sees no members from other gyms');
select tests.reset_role();

select * from finish();
rollback;
