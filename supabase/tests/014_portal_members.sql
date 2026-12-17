-- Portal members: list, profile, staff freeze.
begin;
select plan(20);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'aparna', id from public.members where phone = '+919446022871';

select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
insert into d values ('all', public.portal_members(null, 'all', null, 500, 0)),
                     ('due', public.portal_members(null, 'due', null, 500, 0)),
                     ('q', public.portal_members(null, 'all', 'apar', 50, 0)),
                     ('page2', public.portal_members(null, 'all', null, 10, 10)),
                     ('one', public.portal_member((select id from ids where k = 'aparna')));
select is((select (v->>'total')::int from d where k = 'all'), (select count(*)::int from public.members), 'owner, all branches: total is every member');
select ok((select jsonb_array_length(v->'rows') > 0 and bool_and((x->>'balance_paise')::int > 0) from d, jsonb_array_elements(v->'rows') x where k = 'due' group by v),
          'filter due: only rows with a balance');
select ok((select bool_or(x->>'name' ilike 'Aparna%') from d, jsonb_array_elements(v->'rows') x where k = 'q'), 'search apar finds Aparna');
select is((select jsonb_array_length(v->'rows') from d where k = 'page2'), 10, 'limit/offset page');
select ok((select v ? 'id' and v ? 'membership' and v ? 'code' and jsonb_array_length(v->'last14') = 14 and jsonb_typeof(v->'payments') = 'array' from d where k = 'one'),
          'profile: membership, code, 14 days, payments');
insert into d values ('opt', public.portal_member_options());
select ok((select bool_and(x->>'name' is not null and jsonb_typeof(x->'branch_ids') = 'array') and count(*) = 3 from d, jsonb_array_elements(v->'trainers') x where k = 'opt'), 'options: the three trainers with their branches');
select ok((select count(*) > 0 and bool_and((x->>'price_paise')::int >= 0) from d, jsonb_array_elements(v->'plans') x where k = 'opt'), 'options: active membership plans');
select is((select (v->>'today')::date from d where k = 'one'), public.gym_today(public.my_staff_gym()), 'profile carries the gym''s today (not the browser''s)');
select throws_ok($$ select public.portal_members(null, 'bogus', null, 50, 0) $$, '22023', null, 'unknown filter refused');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('desk', public.portal_members(null, 'all', null, 500, 0));
select is((select count(*)::int from d, jsonb_array_elements(v->'rows') x join public.members m on m.id = (x->>'id')::uuid
           where k = 'desk' and m.branch_id <> '20000000-0000-0000-0000-000000000001'), 0, 'front desk in branch 1 never sees other branches');
select ok((select (v->>'total')::int > 0 from d where k = 'desk'), 'front desk sees her branch');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
insert into d values ('tr', public.portal_members(null, 'all', null, 500, 0));
select ok((select (v->>'total')::int > 0 from d where k = 'tr'), 'trainer sees assigned members');
select ok((select bool_and(x->>'trainer' = 'Akhil R.') from d, jsonb_array_elements(v->'rows') x where k = 'tr'), 'trainer sees only assigned members');
select ok((select bool_and(x->'balance_paise' = 'null'::jsonb) from d, jsonb_array_elements(v->'rows') x where k = 'tr'), 'trainer: no balances');
select throws_ok($$ select public.portal_member((select id from ids where k = 'aparna')) $$, '42501', null, 'trainer cannot open a member who is not theirs');
select throws_ok($$ select public.staff_freeze((select id from ids where k = 'aparna'), public.gym_today(public.my_staff_gym()), 10) $$, '42501', null, 'trainer without members cannot freeze');

select tests.reset_role();
insert into d select 'before', to_jsonb(s.ends_on) from public.member_status_v s where s.member_id = (select id from ids where k = 'aparna');
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$ select public.staff_freeze((select id from ids where k = 'aparna'), public.gym_today(public.my_staff_gym()), 3) $$, '22023', null, 'freeze under 7 days refused');
select throws_ok($$ select public.staff_freeze((select id from ids where k = 'aparna'), public.gym_today(public.my_staff_gym()), 31) $$, '22023', null, 'freeze over the gym maximum refused');
select lives_ok($$ select public.staff_freeze((select id from ids where k = 'aparna'), public.gym_today(public.my_staff_gym()), 10) $$, 'front desk freezes for 10 days');
select tests.reset_role();
select is((select s.ends_on from public.member_status_v s where s.member_id = (select id from ids where k = 'aparna')),
          (select (v #>> '{}')::date + 10 from d where k = 'before'), 'freeze extends the end date by the days');

select * from finish();
rollback;
