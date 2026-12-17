-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2.4, §2.8, §6): gym status enforced in the database, and the read-only
-- support view.
begin;
select plan(24);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.br', (select branch_id::text from members where member_no = 'IT-1001'), false);
create function pg_temp.set_status(s text) returns void language sql as $$
  update gyms set status_v2 = s::gym_status where slug = 'irontemple' $$;
delete from checkins where member_id = tests.member_id('IT-1001') and day = gym_today(current_setting('t.g')::uuid);

select is(gym_is_usable(current_setting('t.g')::uuid) and gym_is_writable(current_setting('t.g')::uuid), true, 'an active gym is usable and writable');

-- ---------- Read-only: view and export only for the gym admin; member and trainer apps keep working ----------
select pg_temp.set_status('read_only');
select is(gym_is_writable(current_setting('t.g')::uuid), false, 'read-only is not writable');
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select collect_payment(tests.member_id('IT-1056'), (select id from plans where name = 'Quarterly'), '{}', 399900, 'upi', 'UPI1', gym_today(current_setting('t.g')::uuid), false, null, null) $$,
  '22023', 'gym_read_only', 'read-only: a payment is refused');
select throws_ok($$ select create_member(jsonb_build_object('name', 'New Person', 'phone', '9847055501', 'branch_id', current_setting('t.br'))) $$,
  '22023', 'gym_read_only', 'read-only: a new member is refused');
select throws_ok($$ select issue_member_code(tests.member_id('IT-1001')) $$, '22023', 'gym_read_only', 'read-only: a sign-in code is refused');
select ok((select jsonb_array_length(portal_members() -> 'rows') > 0), 'read-only: the member list still loads');
select ok(report_collections(null, current_date - 30, current_date) is not null, 'read-only: reports still load (exports work)');
select is(my_app_session('admin', 'irontemple') ->> 'read_only', 'true', 'read-only: the portal is told');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select lives_ok(format($$ select check_in_qr(%L) $$, (select checkin_token from branches where id = current_setting('t.br')::uuid)),
  'read-only: members still check in');
select lives_ok($$ select update_my_profile('{"emergency_contact":"9847000099"}') $$, 'read-only: members still edit their own profile');
select tests.reset_role();

-- ---------- Disabled: nobody from the gym gets in; the gym admin sees the paused page ----------
select pg_temp.set_status('disabled');
select is(auth_gym_access('irontemple'), 'paused', 'disabled: member sign-in is refused');
select tests.as_service();
select is(auth_staff_access((select id from staff where name = 'Neethu S.')), 'paused', 'disabled: staff sign-in is refused');
select is(auth_staff_access((select id from staff where name = 'Anand')), null, 'disabled: the gym admin may sign in to see the paused page');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select is(my_member_id(), null, 'disabled: the member is not recognised');
select is((select count(*)::int from members), 0, 'disabled: a member reads nothing');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
select is(has_perm(current_setting('t.g')::uuid, 'members'), false, 'disabled: trainers have no access');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is(my_app_session('admin', 'irontemple') ->> 'gym_status', 'disabled', 'disabled: the gym admin''s session says so');
select is((select count(*)::int from members), 0, 'disabled: the gym admin reads no member data');
select is((select count(*)::int from gym_subscriptions), 1, 'disabled: the gym admin still sees the subscription');
select tests.reset_role();

-- ---------- Back to active ----------
select pg_temp.set_status('active');
select tests.as_user(tests.member_uid('IT-1001'));
select isnt(my_member_id(), null, 'enabled again: the member is back');
select tests.reset_role();

-- ---------- View as support: reads, never writes, 30 minutes ----------
insert into hq_support_sessions (admin_id, gym_id) values (tests.hq_uid('help@gympulse.app', 'support'), current_setting('t.g')::uuid);
select tests.as_hq('help@gympulse.app', 'support');
select ok((select jsonb_array_length(portal_members() -> 'rows') > 0), 'support view reads the member list');
select throws_ok($$ select collect_payment(tests.member_id('IT-1056'), (select id from plans where name = 'Quarterly'), '{}', 399900, 'upi', 'UPI2', gym_today(current_setting('t.g')::uuid), false, null, null) $$,
  '22023', 'support_read_only', 'support view cannot write (the guard refuses even where a permission check passes)');
select throws_ok($$ select issue_member_code(tests.member_id('IT-1001')) $$, '42501', null, 'support view cannot issue codes');
select tests.reset_role();
update hq_support_sessions set expires_at = now() - interval '1 minute';
select tests.as_hq('help@gympulse.app', 'support');
select is((select count(*)::int from members), 0, 'an expired support view reads nothing');
select tests.reset_role();

select * from finish();
rollback;
