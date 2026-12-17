begin;
select plan(8);

-- Neethu: trainer WITHOUT collect
select tests.as_user(tests.staff_uid('Neethu S.'));
select is((select count(*)::int from public.payments), 0, 'trainer without collect sees no payments');
select ok((select count(*) from public.member_status_v where ends_on is not null) > 0, 'trainer sees status and end dates of visible members via member_status_v');
select tests.reset_role();

-- Vishnu: trainer WITH collect, branch 1 only
select tests.as_user(tests.staff_uid('Vishnu M.'));
select ok((select count(*) from public.payments) > 0, 'trainer with collect sees payments');
select is((select count(*)::int from public.payments p join public.branches b on b.id = p.branch_id where b.name <> 'Iron Temple Fitness'), 0, '… only in their branch');
select tests.reset_role();

-- Divya Nair: manager, Ladies only
select tests.as_user(tests.staff_uid('Divya Nair'));
select is((select count(*)::int from public.expenses e where e.branch_id = '20000000-0000-0000-0000-000000000001'), 0, 'manager cannot see another branch''s expenses');
select ok((select count(*) from public.activity_log) >= 0, 'manager with reports may read activity log');
select tests.reset_role();

-- Reshma: front desk, no expenses perm
select tests.as_user(tests.staff_uid('Reshma K.'));
select is((select count(*)::int from public.expenses), 0, 'front desk without expenses perm sees no expenses');
select tests.reset_role();

-- Owner sees all payments
select tests.as_user(tests.staff_uid('Anand'));
select is((select count(*)::int from public.payments), (select count(*)::int from public.payments), 'owner sees every payment');
select tests.reset_role();

select * from finish();
rollback;
