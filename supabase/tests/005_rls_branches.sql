begin;
select plan(7);

-- Reshma (branch 1) vs Divya Nair (branch 2)
select tests.as_user(tests.staff_uid('Reshma K.'));
select is((select count(*)::int from public.members where branch_id <> '20000000-0000-0000-0000-000000000001'), 0, 'branch-1 front desk sees no branch-2/3 members');
select is((select count(*)::int from public.checkins where branch_id <> '20000000-0000-0000-0000-000000000001'), 0, '… no other-branch check-ins');
select is((select count(*)::int from public.payments where branch_id <> '20000000-0000-0000-0000-000000000001'), 0, '… no other-branch payments');
select is((select count(*)::int from public.leads where branch_id <> '20000000-0000-0000-0000-000000000001'), 0, '… no other-branch leads');
select ok((select count(*) from public.members) > 100, 'but sees their own branch members');
select tests.reset_role();

select tests.as_user(tests.staff_uid('Divya Nair'));
select is((select count(*)::int from public.members where branch_id <> '20000000-0000-0000-0000-000000000002'), 0, 'branch-2 manager sees no other-branch members');
select tests.reset_role();

select tests.as_user(tests.staff_uid('Anand'));
select is((select count(distinct branch_id)::int from public.members), 3, 'owner sees all branches');
select tests.reset_role();

select * from finish();
rollback;
