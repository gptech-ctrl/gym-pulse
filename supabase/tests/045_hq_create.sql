-- Update 1.1: database side of the HQ Edge Functions and scheduled report emails.
begin;
select plan(16);

select set_config('t.sa', tests.hq_uid('sa@gympulse.app', 'super_admin')::text, false);
select set_config('t.ro', tests.hq_uid('ro@gympulse.app', 'read_only')::text, false);
select set_config('t.sa_s', gen_random_uuid()::text, false);
select set_config('t.ro_s', gen_random_uuid()::text, false);
insert into hq_sessions (session_id, admin_id) values (current_setting('t.sa_s')::uuid, current_setting('t.sa')::uuid),
                                                       (current_setting('t.ro_s')::uuid, current_setting('t.ro')::uuid);
insert into auth.users (id, email, role, aud) values ('00000000-0000-4000-8000-0000000000f1', 'owner@flexzone.in', 'authenticated', 'authenticated'),
                                                    ('00000000-0000-4000-8000-0000000000f2', 'arun@mw.in', 'authenticated', 'authenticated');
select set_config('t.p', format('{"name":"Flex Zone Fitness","city":"Thrissur","slug":"flexzone","owner":{"name":"Riya Thomas","phone":"9847011122","email":"owner@flexzone.in"},"plan_id":"%s","cycle":"monthly","trial":true}',
  (select id from platform_plans where name = 'Starter')), false);

select tests.as_service();
select is(hq_caller_can(current_setting('t.sa')::uuid, current_setting('t.sa_s')::uuid, 'gyms.add'), true, 'a super admin in a live session may add gyms');
select is(hq_caller_can(current_setting('t.ro')::uuid, current_setting('t.ro_s')::uuid, 'gyms.add'), false, 'read only may not');
select is(hq_caller_can(current_setting('t.sa')::uuid, gen_random_uuid(), 'gyms.add'), false, 'an unknown session may not');
select throws_ok(format($$ select hq_create_gym_rows(%L, %L, '00000000-0000-4000-8000-0000000000f1', %L) $$,
  current_setting('t.ro'), current_setting('t.ro_s'), current_setting('t.p')), '42501', 'hq_denied', 'read only cannot create a gym');
select set_config('t.r', hq_create_gym_rows(current_setting('t.sa')::uuid, current_setting('t.sa_s')::uuid, '00000000-0000-4000-8000-0000000000f1',
  current_setting('t.p')::jsonb)::text, false);
select throws_ok(format($$ select hq_create_gym_rows(%L, %L, '00000000-0000-4000-8000-0000000000f1', %L) $$,
  current_setting('t.sa'), current_setting('t.sa_s'), current_setting('t.p')), 'P0001', 'slug_taken', 'a taken web address is refused');
select tests.reset_role();

select matches(current_setting('t.r')::jsonb ->> 'gym_code', '^GP-\d{4}$', 'the new gym gets a GP-0000 code');
select is((select status_v2::text || ':' || city from gyms where slug = 'flexzone'), 'trial:Thrissur', 'on trial, with its city');
select is((select p.name || ':' || s.cycle || ':' || s.price_paise || ':' || (s.trial_ends_on - platform_today()) || ':' || (s.next_invoice_on = s.trial_ends_on)
           from gym_subscriptions s join platform_plans p on p.id = s.plan_id join gyms g on g.id = s.gym_id where g.slug = 'flexzone'),
          'Starter:monthly:99900:14:true', 'Starter monthly, invoice on the trial''s last day');
select is((select s.role::text || ':' || s.status::text || ':' || (s.user_id = '00000000-0000-4000-8000-0000000000f1') from staff s join gyms g on g.id = s.gym_id where g.slug = 'flexzone'),
          'owner:invited:true', 'the gym admin is invited and linked to their account');
select is((select count(*) from branches b join gyms g on g.id = b.gym_id where g.slug = 'flexzone'), 1::bigint, 'one branch');
select is((select actor_name || ':' || (details ->> 'via') from platform_audit where action = 'gym.added' and target = 'Flex Zone Fitness'), 'sa:hq',
          'the audit names the super admin who added it');

-- Self sign-up is audited too.
select tests.as_service();
select auth_register_gym('{"gym_name":"Muscle Works","slug":"muscleworks","city":"Kochi","owner_name":"Arun","phone":"9847011133","email":"arun@mw.in"}',
  '00000000-0000-4000-8000-0000000000f2');
select tests.reset_role();
select is((select actor_name || ':' || (details ->> 'via') from platform_audit where action = 'gym.added' and target = 'Muscle Works'), 'System:signup',
          'a self sign-up is audited as System');

-- Scheduled reports run as the person who scheduled them.
select tests.as_user(tests.staff_uid('Anand'));
select report_schedule_set('collections', 'monthly', array['accounts@irontemple.in']);
select tests.reset_role();
select tests.as_service();
select ok(jsonb_array_length(report_schedules_all()) >= 1, 'the sender sees the schedule');
select is(report_run_service((select id from report_schedules where report = 'collections'), date_trunc('month', current_date)::date, current_date) -> 'kpis' -> 0 ->> 'key',
          'collected', 'the report runs as its owner');
select report_mark_sent((select id from report_schedules where report = 'collections'), current_date);
select tests.reset_role();
select is((select last_sent_on from report_schedules where report = 'collections'), current_date, 'sent day is recorded');
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select report_schedules_all() $$, '42501', null, 'a gym admin cannot list every gym''s schedules');
select tests.reset_role();

select * from finish();
rollback;
