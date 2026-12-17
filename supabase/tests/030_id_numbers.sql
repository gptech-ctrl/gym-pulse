-- Phase 9: member and trainer ID numbers per branch (docs/ID-NUMBERS.md §7; parallel inserts are in phase9-ids e2e).
begin;
select plan(45);

create function pg_temp.br(c text) returns uuid language sql as $$ select id from branches where code = c $$;
create function pg_temp.g() returns uuid language sql as $$ select id from gyms where slug = 'irontemple' $$;
create function pg_temp.add(b uuid, ph text) returns text language sql as $$
  insert into members (gym_id, branch_id, name, phone) values (pg_temp.g(), b, 'Test Person', ph) returning member_no $$;
create function pg_temp.yy() returns text language sql as $$ select to_char(public.gym_today(pg_temp.g()), 'YY') $$;
create function pg_temp.fmt(b uuid, k text, t text, n bigint, y boolean) returns void language sql as $$ select public.set_id_format(b, k, t, n, y) $$;

-- ---------- Branch codes and defaults ----------
select is((select string_agg(code, ',' order by code) from branches where gym_id = pg_temp.g()), 'EDP,KDV,KKN', 'demo branches have codes KDV, EDP, KKN');
select is((select count(*) from id_formats f join branches b on b.id = f.branch_id where b.gym_id = pg_temp.g() and f.is_default), 6::bigint, 'every branch starts with default member and trainer formats');
select is((select template from id_formats where branch_id = pg_temp.br('KDV') and kind = 'member'), '{BR}-{SEQ:4}', 'default member format');
select is((select template from id_formats where branch_id = pg_temp.br('KDV') and kind = 'trainer'), '{BR}-T-{SEQ:3}', 'default trainer format');
select is((select count(*) from members where member_no = 'IT-1001'), 1::bigint, 'existing member numbers are kept');
select is(pg_temp.add(pg_temp.br('KDV'), '+919000000001'), 'KDV-0001', 'a new member gets the default format');
insert into branches (gym_id, name, area) values (pg_temp.g(), 'Iron Temple Kadavu', 'Kadavanthra'), (pg_temp.g(), 'Iron Temple Kadavu 2', 'Kadavanthra');
select is((select string_agg(code, ',' order by code) from branches where name like 'Iron Temple Kadavu%'), 'KAD,KADA', 'new branches get a code from the area; a clash takes the next free one');

-- ---------- Owner sets a format ----------
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'IT-{SEQ:4}', 1, false) $$, 'owner sets IT-{SEQ:4} from 1');
select tests.reset_role();
select is((select is_default from id_formats where branch_id = pg_temp.br('KDV') and kind = 'member'), false, 'no longer the default');
select is(pg_temp.add(pg_temp.br('KDV'), '+919000000002'), 'IT-0001', 'next member IT-0001');
select is(pg_temp.add(pg_temp.br('KDV'), '+919000000003'), 'IT-0002', 'then IT-0002');
select is((select count(*) from activity_log where action = 'id_format.updated'), 1::bigint, 'the change is logged');

-- Old IDs stay, the new format applies, an ID already in use is skipped.
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'NEW-{SEQ:3}', 5, false) $$, 'format changed');
select tests.reset_role();
insert into members (gym_id, branch_id, member_no, name, phone) values (pg_temp.g(), pg_temp.br('EDP'), 'NEW-005', 'Holder', '+919000000004');
select is(pg_temp.add(pg_temp.br('KDV'), '+919000000005'), 'NEW-006', 'an ID already in use is skipped');
select is((select count(*) from members where member_no in ('IT-0001', 'IT-0002')), 2::bigint, 'old IDs stay as they were');

-- Next number 1201 (moving from an old system).
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select pg_temp.fmt(pg_temp.br('EDP'), 'member', 'ITL-{SEQ:4}', 1201, false) $$, 'next number 1201');
select tests.reset_role();
select is(pg_temp.add(pg_temp.br('EDP'), '+919000000006'), 'ITL-1201', 'next member ITL-1201');

-- Yearly restart: a counter from last year starts again at 1 with this year.
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select pg_temp.fmt(pg_temp.br('KKN'), 'member', 'PH-{YY}-{SEQ:4}', 57, true) $$, 'yearly format');
select tests.reset_role();
update id_formats set seq_year = extract(year from public.gym_today(pg_temp.g()))::int - 1 where branch_id = pg_temp.br('KKN') and kind = 'member';
select is(pg_temp.add(pg_temp.br('KKN'), '+919000000007'), 'PH-' || pg_temp.yy() || '-0001', 'first member of the new year gets 0001');
select is(pg_temp.add(pg_temp.br('KKN'), '+919000000008'), 'PH-' || pg_temp.yy() || '-0002', 'then 0002');

-- ---------- Template rules (set_id_format) ----------
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'IT-', 1, false) $$, '22023', 'seq_missing', '{SEQ} is required');
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', '{SEQ:2}-{SEQ:2}', 1, false) $$, '22023', 'seq_twice', 'only once');
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'it-{SEQ:4}', 1, false) $$, '22023', 'bad_char', 'capitals, digits, - and / only');
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'ABCDEFGHIJKLMN-{SEQ:8}', 1, false) $$, '22023', 'too_long', 'at most 20 characters once filled in');
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'IT-{SEQ:4}', 1, true) $$, '22023', 'year_needed', 'yearly restart needs a year token');
select throws_ok($$ select pg_temp.fmt(pg_temp.br('KDV'), 'member', 'IT-{SEQ:9}', 1, false) $$, '22023', 'seq_missing', 'SEQ digits 1–8');
select tests.reset_role();

-- ---------- Trainers ----------
insert into staff (gym_id, name, phone, role, status, home_branch_id) values (pg_temp.g(), 'Tom T.', '+919800000101', 'trainer', 'active', pg_temp.br('KDV'));
select is((select staff_no from staff where name = 'Tom T.'), 'KDV-T-' || lpad((select (next_seq - 1)::text from id_formats where branch_id = pg_temp.br('KDV') and kind = 'trainer'), 3, '0'),
          'a trainer gets an ID from the home branch trainer format');
select ok((select staff_no is not null from staff where name = 'Neethu S.'), 'existing trainers were given IDs');
insert into staff (gym_id, name, phone, role, status) values (pg_temp.g(), 'Fran D.', '+919800000102', 'front_desk', 'active');
select is((select staff_no from staff where name = 'Fran D.'), null, 'front desk gets no ID');
select throws_ok($$ update staff set role = 'trainer' where name = 'Fran D.' $$, 'P0001', 'home_branch_required', 'a trainer needs a home branch');
update staff set role = 'trainer', home_branch_id = pg_temp.br('EDP') where name = 'Fran D.';
select is((select staff_no from staff where name = 'Fran D.'), 'EDP-T-001', 'becoming a trainer gives an ID then');
update staff set role = 'front_desk' where name = 'Fran D.';
select is((select staff_no from staff where name = 'Fran D.'), 'EDP-T-001', 'and it stays if the role changes again');

-- ---------- IDs never change or get reused ----------
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.update_member(tests.member_id('IT-1001'), jsonb_build_object('branch_id', (select id from branches where code = 'EDP'))) $$, 'member moved to another branch');
select tests.reset_role();
select is((select member_no from members where id = tests.member_id('IT-1001')), 'IT-1001', 'moving keeps the ID');
delete from members where member_no = 'NEW-006';
select is(pg_temp.add(pg_temp.br('KDV'), '+919000000009'), 'NEW-007', 'a deleted member''s ID is never given again');

-- Branch code change: only IDs given afterwards use it.
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.upsert_branch(jsonb_build_object('id', (select id from branches where code = 'KDV'), 'code', 'kd')) $$, '22023', 'branch_code', '2–5 capital letters');
select throws_ok($$ select public.upsert_branch(jsonb_build_object('id', (select id from branches where code = 'KDV'), 'code', 'EDP')) $$, '22023', 'branch_code_taken', 'unique in the gym');
select lives_ok($$ select public.upsert_branch(jsonb_build_object('id', (select id from branches where code = 'KDV'), 'code', 'KDN')) $$, 'owner changes KDV to KDN');
select tests.reset_role();
insert into staff (gym_id, name, phone, role, status, home_branch_id) values (pg_temp.g(), 'Ravi R.', '+919800000103', 'trainer', 'active', pg_temp.br('KDN'));
select ok((select staff_no like 'KDN-T-%' from staff where name = 'Ravi R.') and (select staff_no like 'KDV-T-%' from staff where name = 'Tom T.'), 'new trainers get KDN, existing IDs keep KDV');

-- ---------- Who may ----------
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select pg_temp.fmt(pg_temp.br('EDP'), 'member', 'X-{SEQ:3}', 1, false) $$, '42501', null, 'a manager cannot change a format');
select throws_ok($$ select public.set_person_id('member', tests.member_id('IT-1001'), 'X-1', null) $$, '42501', null, 'or hand-edit an ID');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok($$ select pg_temp.fmt(pg_temp.br('EDP'), 'member', 'X-{SEQ:3}', 1, false) $$, '42501', null, 'a trainer cannot either');
select tests.reset_role();

-- ---------- Owner hand-edits an ID ----------
select tests.as_user(tests.staff_uid('Anand'));
select is(public.set_person_id('member', tests.member_id('IT-1001'), 'IT-1101', '2468')->>'error', 'id_taken', 'refused if it already exists in the gym');
select is(public.set_person_id('member', tests.member_id('IT-1001'), 'OLD-0042', '2468')->>'ok', 'true', 'owner keeps an old number');
select tests.reset_role();
select is((select count(*) from activity_log where action = 'member.id_changed'), 1::bigint, 'and it is logged');

select * from finish();
rollback;
