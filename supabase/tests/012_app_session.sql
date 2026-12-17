-- my_app_session: who the signed-in user is in this gym, for the app shells.
begin;
select plan(12);

select tests.as_user(tests.member_uid('IT-1001'));
select is(public.my_app_session('member', 'irontemple')->>'kind', 'member', 'member gets a member session');
select is(public.my_app_session('member', 'irontemple')->>'name', 'Aparna R.', 'with their name');
select ok(public.my_app_session('member', 'irontemple') ? 'first_time', 'and first_time');
select is(public.my_app_session('member', 'nosuchgym'), null, 'another gym → null');
select is(public.my_app_session('admin', 'irontemple'), null, 'a member has no staff session');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is(public.my_app_session('admin', 'irontemple')->>'role', 'owner', 'owner gets a staff session');
select is(jsonb_array_length(public.my_app_session('admin', 'irontemple')->'branches'), 3, 'owner sees all 3 branches');
select ok((public.my_app_session('admin', 'irontemple')->'perms') ? 'settings', 'owner has every permission');
select ok((public.my_app_session('admin', 'irontemple')->'counts') ? 'approvals', 'with badge counts');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select is(public.my_app_session('admin', 'irontemple')->>'must_change_password', 'true', 'must-change flag comes through');
select ok(not ((public.my_app_session('admin', 'irontemple')->'perms') ? 'settings'), 'front desk has no settings permission');

select tests.reset_role();
update public.staff set status = 'disabled' where name = 'Vishnu M.';
select tests.as_user(tests.staff_uid('Vishnu M.'));
select is(public.my_app_session('trainer', 'irontemple'), null, 'disabled staff → null');

select * from finish();
rollback;
