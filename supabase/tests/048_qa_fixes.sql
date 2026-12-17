-- Update 1.1 senior-QA findings (docs/QA-REPORT-1.1.md): each test failed before its fix.
begin;
select plan(27);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.kdv', (select id::text from branches where code = 'KDV'), false);
select set_config('t.edp', (select id::text from branches where code = 'EDP'), false);
select set_config('t.today', public.gym_today(current_setting('t.g')::uuid)::text, false);
create function pg_temp.sub() returns gym_subscriptions language sql as $$ select * from gym_subscriptions where gym_id = current_setting('t.g')::uuid $$;
insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.g') || '/old-bill.jpg'), ('branding', current_setting('t.g') || '/logo.png');

-- ---------- QA-1 regression: uploads still work for staff allowed to write (upload reads the new row back) ----------
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('branding', %L) returning name $$, current_setting('t.g') || '/events/cover.png'),
  'an event cover upload (insert … returning) works');
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('receipts', %L) returning name $$, current_setting('t.g') || '/bill2.jpg'),
  'a receipt upload (insert … returning) works');
select tests.reset_role();

-- ---------- QA-1 (critical): the support view cannot write or delete the gym's files ----------
insert into hq_support_sessions (admin_id, gym_id) values (tests.hq_uid('help@gympulse.app', 'support'), current_setting('t.g')::uuid);
select tests.as_hq('help@gympulse.app', 'support');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.g') || '/evil.jpg') $$,
  '42501', null, 'support view cannot upload a receipt');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('branding', current_setting('t.g') || '/evil.png') $$,
  '42501', null, 'support view cannot upload a logo');
with d as (delete from storage.objects where bucket_id in ('receipts', 'branding') returning 1) select is((select count(*)::int from d), 0, 'support view deletes nothing');
select ok((select count(*) from storage.objects where bucket_id = 'receipts') > 0, 'support view still reads receipts');
select tests.reset_role();
delete from hq_support_sessions;
delete from storage.objects;
insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.g') || '/old-bill.jpg');

-- ...and a read-only gym's business files are read-only too; staff day-to-day files still work.
update gyms set status_v2 = 'read_only' where id = current_setting('t.g')::uuid;
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('branding', current_setting('t.g') || '/new-logo.png') $$,
  '42501', null, 'read-only: the gym admin cannot change the logo');
with d as (delete from storage.objects where bucket_id = 'receipts' returning 1) select is((select count(*)::int from d), 0, 'read-only: receipts cannot be deleted');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('checklists', %L) $$, current_setting('t.g') || '/' || current_setting('t.today') || '/task.jpg'),
  'read-only: a trainer still uploads a checklist photo');
select tests.reset_role();

-- ---------- QA-3 (important): members and trainers keep working in a read-only gym ----------
select set_config('t.ms', (select id::text from memberships where member_id = tests.member_id('IT-1001') order by ends_on desc limit 1), false);
update memberships set pt_sessions_total = 5, pt_sessions_used = 0 where id = current_setting('t.ms')::uuid;
create temp table qa_pt as with i as (insert into pt_sessions (gym_id, trainer_id, member_id, membership_id, branch_id, starts_at, status)
  values (current_setting('t.g')::uuid, (select id from staff where name = 'Neethu S.'), tests.member_id('IT-1001'), current_setting('t.ms')::uuid,
          current_setting('t.kdv')::uuid, now() - interval '1 hour', 'scheduled') returning id) select id from i;
grant select on qa_pt to authenticated;
select set_config('t.pt', (select id::text from qa_pt), false);
select tests.as_user(tests.staff_uid('Neethu S.'));
select lives_ok($$ select pt_mark(current_setting('t.pt')::uuid, 'done') $$, 'read-only: the trainer marks a PT session done');
select tests.reset_role();
select is((select pt_sessions_used from memberships where id = current_setting('t.ms')::uuid), 1, 'and the session is counted');
select set_config('t.m2', (select id::text from members where gym_id = current_setting('t.g')::uuid and member_no <> 'IT-1001' and user_id is not null order by member_no limit 1), false);
update members set user_id = null where id = current_setting('t.m2')::uuid;
update staff set status = 'invited' where name = 'Reshma K.';
select set_config('t.newuser', gen_random_uuid()::text, false);
insert into auth.users (id, instance_id, aud, role, phone) values (current_setting('t.newuser')::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '919000000002');
select tests.as_service();
select lives_ok($$ select auth_link_member_user(current_setting('t.m2')::uuid, current_setting('t.newuser')::uuid) $$, 'read-only: a member''s first sign-in links their account');
select lives_ok($$ update staff set status = 'active' where name = 'Reshma K.' and status = 'invited' $$, 'read-only: invited staff become active on first sign-in');
select tests.reset_role();
select ok((select user_id = current_setting('t.newuser')::uuid from members where id = current_setting('t.m2')::uuid)
          and (select status = 'active' from staff where name = 'Reshma K.'), 'both first-sign-in changes were saved');
select tests.as_service();
select throws_ok($$ update staff set role = 'manager' where name = 'Neethu S.' $$, '22023', 'gym_read_only', 'read-only: other staff changes are still refused');
select throws_ok($$ update members set name = 'Changed' where id = current_setting('t.m2')::uuid $$, '22023', 'gym_read_only', 'read-only: other member changes are still refused');
select tests.reset_role();
update gyms set status_v2 = 'active' where id = current_setting('t.g')::uuid;

-- ---------- QA-2 (critical): a payment moves paid-till only for what it pays ----------
update gym_subscriptions set next_invoice_on = current_date, paid_till = current_date - 1 where gym_id = current_setting('t.g')::uuid;
select hq_raise_invoices(current_date);
select set_config('t.till', (pg_temp.sub()).paid_till::text, false);
select tests.as_hq('money@gympulse.app', 'billing');
select lives_ok($$ select hq_record_payment(current_setting('t.g')::uuid, 10000, 'cash', null, current_date) $$, 'a part payment is recorded');
select is((pg_temp.sub()).paid_till::text, current_setting('t.till'), 'a part payment against an open invoice does not move paid-till');
select lives_ok($$ select hq_record_payment(current_setting('t.g')::uuid, (select amount_paise + gst_paise from platform_invoices where gym_id = current_setting('t.g')::uuid and status = 'open'), 'upi', 'UTR-QA-1', current_date) $$, 'the full invoice is paid');
select set_config('t.till', (pg_temp.sub()).paid_till::text, false);
select throws_ok($$ select hq_record_payment(current_setting('t.g')::uuid, 10000, 'cash', null, current_date) $$, '22023', 'duplicate_payment', 'the same cash entry twice on one day is refused');
select tests.reset_role();

-- ---------- QA-4 (important): editing a plan reaches each gym at its next renewal ----------
select tests.as_hq('boss@gympulse.app');
select hq_save_plan((select to_jsonb(p) || '{"max_members":50,"features":{"events":true,"diet":true,"leads":false,"multi_branch":true,"scheduled_reports":true}}' from platform_plans p where name = 'Pro'));
select tests.reset_role();
select is(gym_limit(current_setting('t.g')::uuid, 'members'), 10000, 'a plan edit does not cut an existing gym''s member limit');
select is(gym_feature(current_setting('t.g')::uuid, 'leads'), true, 'a plan edit does not switch off an existing gym''s feature');

-- ---------- QA-5 (important): reminders 7 days before the due date reach the invoice ----------
delete from platform_invoices where gym_id = current_setting('t.g')::uuid and status = 'open';
update gym_subscriptions set next_invoice_on = public.platform_today() + 7 where gym_id = current_setting('t.g')::uuid;
select is((hq_raise_invoices() ->> 'raised')::int, 1, 'the renewal invoice is raised 7 days before it is due');
select is((hq_send_reminders() ->> 'sent')::int, 1, 'so the 7-day reminder is logged');

-- ---------- QA-6 (important): HQ's sign-up switch and trial length work ----------
insert into auth.users (id, instance_id, aud, role, email) values
  ('90000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@closed.in'),
  ('90000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@open.in');
update platform_settings set allow_signups = false, trial_days = 21;
select tests.as_service();
select throws_ok($$ select auth_register_gym('{"gym_name":"Closed Gym","slug":"closedgym","city":"Kochi","owner_name":"Riya","phone":"9847011199","email":"o@closed.in"}', '90000000-0000-0000-0000-000000000009') $$,
  '22023', 'signups_closed', 'sign-ups switched off refuse self-registration');
select tests.reset_role();
update platform_settings set allow_signups = true;
select tests.as_service();
select auth_register_gym('{"gym_name":"Open Gym","slug":"opengym","city":"Kochi","owner_name":"Riya","phone":"9847011198","email":"o@open.in"}', '90000000-0000-0000-0000-000000000008');
select tests.reset_role();
select is((select s.trial_ends_on - public.platform_today() from gym_subscriptions s join gyms g on g.id = s.gym_id where g.slug = 'opengym'), 21, 'a self-registered gym gets HQ''s trial length');

-- ---------- QA-7 (important): Monthly attendance with a branch: tile = chart = rows ----------
insert into checkins (gym_id, branch_id, member_id, day, method)
select current_setting('t.g')::uuid, current_setting('t.kdv')::uuid, m.id, current_setting('t.today')::date, 'desk'
from members m where m.branch_id = current_setting('t.edp')::uuid
  and not exists (select 1 from checkins c where c.member_id = m.id and c.day = current_setting('t.today')::date) limit 1;
select tests.as_user(tests.staff_uid('Anand'));
create temp table mo as select b, report_attendance_monthly(current_setting('t.g')::uuid, b, current_setting('t.today')::date) r
  from unnest(array[current_setting('t.edp')::uuid, current_setting('t.kdv')::uuid]) b;
select tests.reset_role();
select ok((select bool_and((select sum((z ->> 'value')::int) from jsonb_array_elements(r -> 'chart' -> 'points') z)
                          = (select (k ->> 'value')::int from jsonb_array_elements(r -> 'kpis') k where k ->> 'key' = 'checkins')) from mo),
  'per branch, the Check-ins tile equals the chart (a visit counts at the branch visited)');

select * from finish();
rollback;
