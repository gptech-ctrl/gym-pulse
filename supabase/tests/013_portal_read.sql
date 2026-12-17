-- Portal read RPCs (security invoker: RLS + explicit branch scope).
begin;
select plan(16);

-- Two payments today (branch 1 and 2) and a voided one that must not count.
insert into public.payments (gym_id, branch_id, member_id, amount_paise, method, received_on, receipt_no, voided_at)
select m.gym_id, m.branch_id, m.id, v.amt, 'cash', public.gym_today(m.gym_id), v.rno, v.void
from (values ('IT-1001', 120000, 'T/1', null::timestamptz), ('IT-1101', 80000, 'T/2', null), ('IT-1044', 99900, 'T/3', now())) v(no, amt, rno, void)
join public.members m on m.member_no = v.no;

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;

select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
insert into d values ('own_today', public.portal_dashboard(null, 'today')), ('own_month', public.portal_dashboard(null, 'month')),
                     ('own_b1', public.portal_dashboard('20000000-0000-0000-0000-000000000001', 'today'));
select is((select (v->'kpi'->>'collected_paise')::int from d where k = 'own_today'), 200000, 'owner: collected today = both branches, voided excluded');
select is((select (v->'kpi'->>'collected_paise')::int from d where k = 'own_b1'), 120000, 'owner: branch filter narrows collected');
select is((select (v->'kpi'->>'checkins')::int from d where k = 'own_today'), (select count(*)::int from public.checkins where day = public.gym_today(gym_id)), 'owner: check-ins today');
select is((select sum((x->>'n')::int)::int from d, jsonb_array_elements(v->'by_hour') x where k = 'own_today'),
          (select (v->'kpi'->>'checkins')::int from d where k = 'own_today'), 'by-hour bars add up to check-ins');
select is((select jsonb_array_length(v->'branches') from d where k = 'own_today'), 3, 'all branches → compare table has 3 rows');
select is((select jsonb_array_length(v->'branches') from d where k = 'own_b1'), 0, 'one branch → no compare table');
select ok((select (v->'kpi'->>'collected_paise')::int >= (select (v->'kpi'->>'collected_paise')::int from d where k = 'own_today') from d where k = 'own_month'), 'month ≥ today');
select ok((select (v->'kpi'->>'fees_due_paise')::int > 0 from d where k = 'own_today'), 'fees due from member balances');
select ok((select v ? 'closed' and v ? 'approvals' and v ? 'tasks' and v ? 'activity' and v ? 'by_plan' and v ? 'by_method' from d where k = 'own_today'), 'all sections present');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('desk', public.portal_dashboard(null, 'today'));
select is((select v->'kpi'->'collected_paise' from d where k = 'desk'), 'null'::jsonb, 'front desk: no money without reports');
select is((select v->'by_plan' from d where k = 'desk'), 'null'::jsonb, 'front desk: no collection breakdown');
select is((select (v->'kpi'->>'checkins')::int from d where k = 'desk'),
          (select count(*)::int from public.checkins c where c.day = public.gym_today(c.gym_id) and c.branch_id = '20000000-0000-0000-0000-000000000001'), 'front desk: check-ins of her branch only');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
insert into d values ('mgr_b1', public.portal_dashboard('20000000-0000-0000-0000-000000000001', 'today'));
select is((select (v->'kpi'->>'collected_paise')::int from d where k = 'mgr_b1'), 0, 'branch-2 manager asking for branch 1 sees nothing');
select is((select (v->'kpi'->>'checkins')::int from d where k = 'mgr_b1'), 0, '… and no check-ins');

select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$select public.portal_dashboard(null, 'today')$$, '42501', null, 'members cannot open the dashboard');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$select public.portal_dashboard(null, 'year')$$, '22023', null, 'unknown period is refused');

select * from finish();
rollback;
