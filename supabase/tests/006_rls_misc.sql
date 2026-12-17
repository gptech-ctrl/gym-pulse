begin;
select plan(12);

-- member_codes: never readable, by anyone
select tests.as_user(tests.member_uid('IT-1001'));
select is((select count(*)::int from public.member_codes), 0, 'member cannot read codes');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select is((select count(*)::int from public.member_codes), 0, 'front desk cannot read codes table');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is((select count(*)::int from public.member_codes), 0, 'owner cannot read codes table');
select tests.reset_role();
select tests.as_anon();
select is((select count(*)::int from public.member_codes), 0, 'anon cannot read codes');
select tests.reset_role();

-- notifications: own only
insert into public.notifications (gym_id, user_id, app, category, title)
select gym_id, user_id, 'member', 'gym', 'Hello ' || name from public.members where member_no in ('IT-1001', 'IT-1101');
select tests.as_user(tests.member_uid('IT-1001'));
select is((select count(*)::int from public.notifications), 1, 'member sees only own notifications');
select tests.reset_role();

-- leads hidden from trainers
select tests.as_user(tests.staff_uid('Vishnu M.'));
select is((select count(*)::int from public.leads), 0, 'trainer cannot see leads');
select tests.reset_role();

-- activity_log needs reports
select tests.as_user(tests.staff_uid('Reshma K.'));
select is((select count(*)::int from public.activity_log), 0, 'front desk without reports sees no activity log');
select tests.reset_role();

-- logs: member CRUD own
select tests.as_user(tests.member_uid('IT-1001'));
select public.set_water(public.gym_today(public.my_member_gym()), 3);
select is((select glasses from public.water_logs where member_id = public.my_member_id()), 3, 'member can log own water');
select throws_ok($$insert into public.water_logs (member_id, day, glasses) values (tests.member_id('IT-1101'), current_date, 3)$$, '42501', null, 'member cannot log for someone else');
select tests.reset_role();

-- assigned trainer reads member logs; other trainer does not
select tests.as_user(tests.staff_uid('Neethu S.'));
select is((select count(*)::int from public.water_logs), 1, 'assigned trainer reads member logs');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
select is((select count(*)::int from public.water_logs), 0, 'other trainer cannot read them');
select tests.reset_role();

-- issues: member inserts own, reads own
select tests.as_user(tests.member_uid('IT-1101'));
select is((select count(*)::int from public.issues), 0, 'member sees no other member''s issues');
select tests.reset_role();

select * from finish();
rollback;
