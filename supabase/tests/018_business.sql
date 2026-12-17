-- Plans & offers, branches.
begin;
select plan(13);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;

select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select public.upsert_plan('{"name":"Cheap","kind":"membership","price_paise":100,"duration_months":1}') $$, '42501', null, 'manager without settings cannot change plans');
select throws_ok($$ select public.set_branch_active('20000000-0000-0000-0000-000000000003', false) $$, '42501', null, 'manager cannot deactivate a branch');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.upsert_plan('{"name":"Bad","kind":"membership","price_paise":-1,"duration_months":1}') $$, '22023', null, 'negative price refused');
select throws_ok($$ select public.upsert_plan('{"name":"No length","kind":"membership","price_paise":1000}') $$, '22023', null, 'membership needs months');
insert into d values ('new', to_jsonb(public.upsert_plan('{"name":"Weekend pass","kind":"membership","price_paise":90000,"duration_months":1}')));
select lives_ok($$ select public.upsert_plan(jsonb_build_object('id', (select id from public.plans where name = 'Monthly'), 'price_paise', 160000)) $$, 'owner changes the Monthly price');
select lives_ok($$ select public.upsert_plan(jsonb_build_object('id', (select id from public.plans where name = 'Locker'), 'active', false)) $$, 'owner hides Locker');
insert into d values ('plans', public.portal_plans());
select ok((select bool_or(x->>'name' = 'Weekend pass') and bool_or(x->>'name' = 'Locker' and x->>'active' = 'false') from d, jsonb_array_elements(v->'plans') x where k = 'plans'),
          'plans page lists new and hidden plans');
insert into d values ('opt', public.portal_collect_options(tests.member_id('IT-1044')));
select ok((select not exists (select 1 from jsonb_array_elements(v->'addons') x where x->>'name' = 'Locker')
              and exists (select 1 from jsonb_array_elements(v->'plans') x where x->>'name' = 'Monthly' and (x->>'price_paise')::int = 160000) from d where k = 'opt'),
          'collect: hidden plan gone, new price shown');

select lives_ok($$ select public.set_offer(jsonb_build_object('id', (select id from public.offers where name = 'Students 15%'), 'active', true)) $$, 'switch an offer on');
select throws_ok($$ select public.set_offer('{"name":"Too much","kind":"percent","value":150}') $$, '22023', null, 'percent over 100 refused');

insert into d values ('br', to_jsonb(public.upsert_branch('{"name":"Iron Temple Kaloor","area":"Kaloor","audience":"unisex","hours":"6–10"}')));
insert into d values ('branches', public.portal_branches());
select ok((select jsonb_array_length(v->'branches') = 4 and bool_and(x ? 'members' and x ? 'manager') from d, jsonb_array_elements(v->'branches') x where k = 'branches' group by v),
          'branches page: 4 branches with members and manager');
-- Members move to Branch 1 first: a branch with current members can't be closed (020).
select tests.reset_role();
update public.members set branch_id = '20000000-0000-0000-0000-000000000001';
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.set_branch_active(b.id, false) from public.branches b where b.id <> '20000000-0000-0000-0000-000000000001' $$, 'deactivate all but one');
select throws_ok($$ select public.set_branch_active('20000000-0000-0000-0000-000000000001', false) $$, '22023', null, 'cannot deactivate the last active branch');

select * from finish();
rollback;
