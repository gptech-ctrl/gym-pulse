-- Regression tests for the Phase 1 review findings (privilege escalation, cross-gym leaks, money visibility).
begin;
select plan(38);

-- A second gym (Y) with one trainer, for cross-tenant probes.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'ytrainer@example.com');
insert into public.gyms (id, slug, name, short_name, member_no_prefix) values ('00000000-0000-0000-0000-0000000000a9', 'ygym', 'Y Gym', 'Y', 'YG');
insert into public.branches (id, gym_id, name) values ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000a9', 'Main');
insert into public.staff (id, gym_id, user_id, name, phone, role, permissions, status, home_branch_id)
values ('00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000f1', 'Y Trainer', '+919000000009', 'trainer', '{workouts}', 'active', '00000000-0000-0000-0000-0000000000b9');
insert into public.staff_branches (staff_id, branch_id) values ('00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000b9');

-- 1. Staff cannot edit their own role/permissions/status directly.
select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$update public.staff set role = 'owner', permissions = '{settings,staff,collect}' where user_id = auth.uid()$$, '42501', null, 'direct staff update is refused');
select tests.reset_role();
select is((select role::text from public.staff where name = 'Akhil R.'), 'trainer', 'trainer cannot promote self to owner');
select is((select permissions from public.staff where name = 'Akhil R.'), '{workouts,checklists}'::text[], 'trainer cannot grant self permissions');

update public.staff set status = 'disabled' where name = 'Reshma K.';
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$update public.staff set status = 'active' where user_id = auth.uid()$$, '42501', null, 'disabled staff: direct update refused');
select tests.reset_role();
select is((select status::text from public.staff where name = 'Reshma K.'), 'disabled', 'disabled staff cannot re-enable self');
update public.staff set status = 'active' where name = 'Reshma K.';

-- 2. Own profile through the whitelisting RPC.
select tests.as_user(tests.staff_uid('Akhil R.'));
select lives_ok($$select public.update_my_staff_profile('{"theme":"dark","role":"owner","bio":"Hi"}')$$, 'update_my_staff_profile runs');
select tests.reset_role();
select is((select theme || '/' || role::text || '/' || bio from public.staff where name = 'Akhil R.'), 'dark/trainer/Hi', 'only allowed fields change');

-- 3. Managing staff: branch-scoped, no owner promotion by managers, pay only by owner.
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Reshma K.'), '{"shift":"Night"}'),
  '42501', null, 'manager cannot edit staff of another branch');
select throws_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Neethu S.'), '{"role":"owner"}'),
  '42501', null, 'manager cannot make anyone owner');
select throws_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Neethu S.'), '{"pay_amount_paise":100}'),
  '42501', null, 'manager cannot change pay');
select throws_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Neethu S.'), '{"permissions":["settings"]}'),
  '42501', null, 'manager cannot grant permissions they do not hold');
select lives_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Neethu S.'), '{"shift":"Night"}'),
  'manager edits staff in own branch');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok(format('select public.update_staff(%L, %L)', (select id from public.staff where name = 'Reshma K.'), '{"pay_amount_paise":2500000}'),
  'owner changes pay');
select throws_ok(format('select public.update_staff(%L, %L)', '00000000-0000-0000-0000-0000000000c9', '{"shift":"Night"}'),
  '42501', null, 'owner cannot edit another gym''s staff');
select tests.reset_role();
select is((select shift from public.staff where name = 'Neethu S.'), 'Night', 'manager edit saved');

-- 4. Internal helpers are not callable by signed-in users.
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$select public.notify('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a9', 'trainer', 'x', 'Phish', null, 'https://evil')$$, '42501', null, 'notify not callable');
select throws_ok($$select public.notify_desk('00000000-0000-0000-0000-0000000000a9', null, 'x', 'Phish')$$, '42501', null, 'notify_desk not callable');
select throws_ok($$select public.log_activity('00000000-0000-0000-0000-0000000000a9', 'payment.voided', 'payment', null, '{}')$$, '42501', null, 'log_activity not callable');
select throws_ok($$select public.next_number('00000000-0000-0000-0000-0000000000a9', 'receipt:26-27')$$, '42501', null, 'next_number not callable');
select throws_ok(format('select public.member_can_use_app(%L)', tests.member_id('IT-1044')), '42501', null, 'member_can_use_app not callable');
select throws_ok(format('select public.member_streak(%L)', tests.member_id('IT-1044')), '42501', null, 'member_streak not callable');
select throws_ok($$select public.do_check_in(null::public.members, '00000000-0000-0000-0000-0000000000b9', 'desk', null)$$, '42501', null, 'do_check_in not callable');
select tests.reset_role();

-- 5. Assigned trainer from another gym sees nothing; members can only be edited through update_member.
update public.members set trainer_id = '00000000-0000-0000-0000-0000000000c9' where member_no = 'IT-1001';
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select is((select count(*)::int from public.members where member_no = 'IT-1001'), 0, 'trainer of another gym cannot read the member');
select tests.reset_role();
update public.members set trainer_id = (select id from public.staff where name = 'Neethu S.') where member_no = 'IT-1001';

select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$update public.members set user_id = auth.uid(), trainer_id = '00000000-0000-0000-0000-0000000000c9' where member_no = 'IT-1001'$$, '42501', null, 'desk staff: direct member update refused');
select throws_ok(format('select public.update_member(%L, %L)', tests.member_id('IT-1001'), '{"trainer_id":"00000000-0000-0000-0000-0000000000c9"}'),
  '22023', null, 'update_member refuses a trainer from another gym');
select lives_ok(format('select public.update_member(%L, %L)', tests.member_id('IT-1001'), json_build_object('notes', 'Prefers mornings', 'user_id', tests.staff_uid('Reshma K.'))),
  'desk staff update a member');
select tests.reset_role();
select is((select user_id = tests.member_uid('IT-1001') and trainer_id = (select id from public.staff where name = 'Neethu S.') and notes = 'Prefers mornings'
           from public.members where member_no = 'IT-1001'), true, 'direct updates ignored; update_member changes only allowed fields');

select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok(format('select public.update_member(%L, %L)', tests.member_id('IT-1001'), '{"notes":"x"}'), '42501', null, 'trainers cannot edit member records');
select tests.reset_role();

-- 6. create_member works and validates the trainer.
select tests.as_user(tests.staff_uid('Reshma K.'));
select matches((public.create_member(json_build_object('branch_id', '20000000-0000-0000-0000-000000000001', 'name', 'New Person', 'phone', '9876500001')::jsonb))->>'member_no',
  '^KDV-\d{4}$', 'create_member returns a member number from the branch ID format');
select throws_ok($$select public.create_member('{"branch_id":"20000000-0000-0000-0000-000000000001","name":"Dup","phone":"9876500001"}')$$, 'P0001', 'phone_exists', 'duplicate phone refused');
select throws_ok($$select public.create_member('{"branch_id":"20000000-0000-0000-0000-000000000001","name":"Other","phone":"9876500002","trainer_id":"00000000-0000-0000-0000-0000000000c9"}')$$,
  '22023', null, 'create_member refuses a trainer from another gym');
select tests.reset_role();

-- 7. Money: trainers without collect see no amounts.
select tests.as_user(tests.staff_uid('Neethu S.'));
select is((select count(*)::int from public.memberships), 0, 'trainer without collect reads no memberships (amounts)');
select ok((select count(*) > 0 and bool_and(balance_paise is null) from public.member_status_v), 'trainer sees member status without balance');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Vishnu M.'));
select ok((select bool_or(balance_paise is not null) from public.member_status_v), 'trainer with collect sees balances');
select tests.reset_role();

-- 8. Owner PIN: not set → refused; deleting a member needs it.
select is(public.check_owner_pin('00000000-0000-0000-0000-0000000000a9', null), 'pin_not_set', 'no PIN set → refused, not skipped');
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$delete from public.members where member_no = 'IT-1120'$$, '42501', null, 'owner: direct member delete refused');
select is(public.delete_member(tests.member_id('IT-1120'), '0000')->>'error', 'wrong_pin', 'delete_member wrong PIN');
select tests.reset_role();
select is((select count(*)::int from public.members where member_no = 'IT-1120'), 1, 'direct delete refused; wrong PIN kept the member');

select * from finish();
rollback;
