begin;
select plan(15);

-- Member: own row only
select tests.as_user(tests.member_uid('IT-1001'));
select is((select count(*)::int from public.members), 1, 'member sees exactly one member row');
select is((select member_no from public.members), 'IT-1001', '… their own');
select is((select count(*)::int from public.members where member_no = 'IT-1101'), 0, 'member cannot read another member');
select is((select count(*)::int from public.memberships), 1, 'member sees only own memberships');
select is((select count(*)::int from public.payments), 1, 'member sees only own payments');
select is((select count(*)::int from public.member_status_v), 1, 'status view filtered by RLS (security invoker)');
select is((select count(*)::int from public.staff where role = 'owner'), 0, 'member cannot read owner staff record');
select ok((select count(*) from public.staff_directory where name = 'Neethu S.' and phone is null and bio is not null) = 1, 'member sees trainer profile via staff_directory, without phone or pay');
-- direct updates are blocked (must use update_my_profile RPC)
select throws_ok($$update public.members set name = 'Hacker' where member_no = 'IT-1001'$$, '42501', null, 'direct member update is refused');
select tests.reset_role();
select is((select name from public.members where member_no = 'IT-1001'), 'Aparna R.', 'member cannot update their row directly');

-- Housekeeping: no member data at all
select tests.as_user(tests.staff_uid('Manoj'));
select is((select count(*)::int from public.members), 0, 'housekeeping sees no members (health notes protected)');
select tests.reset_role();

-- Trainer without members perm (Akhil) sees only assigned members
select tests.as_user(tests.staff_uid('Akhil R.'));
select ok((select count(*) from public.members) > 0 and (select bool_and(trainer_id = public.my_staff_id(gym_id)) from public.members), 'trainer without members perm sees only assigned members');
select tests.reset_role();

-- Disabled staff lose access
update public.staff set status = 'disabled' where name = 'Reshma K.';
select tests.as_user(tests.staff_uid('Reshma K.'));
select is((select count(*)::int from public.members), 0, 'disabled staff see no members');
select is((select count(*)::int from public.payments), 0, 'disabled staff see no payments');
select tests.reset_role();

-- anon reads nothing from any table
select tests.as_anon();
select is((select count(*)::int from public.gyms) + (select count(*)::int from public.members) + (select count(*)::int from public.plans), 0, 'anon reads nothing directly');
select tests.reset_role();

select * from finish();
rollback;
