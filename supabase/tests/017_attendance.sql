-- Attendance: live list, desk check-in, 14-day counts, branch QR.
begin;
select plan(10);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'm', m.id from public.members m join public.member_status_v s on s.member_id = m.id
  where m.branch_id = '20000000-0000-0000-0000-000000000001' and s.status = 'active'
    and not exists (select 1 from public.checkins c where c.member_id = m.id and c.day = public.gym_today(m.gym_id))
  order by m.member_no limit 1;
-- Today must be open for this test.
delete from public.holidays where day = public.gym_today((select gym_id from public.branches where id = '20000000-0000-0000-0000-000000000001'));
update public.gyms set weekly_off = '{}';

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
insert into d values ('before', public.portal_attendance(null, null));
insert into d values ('in1', public.desk_check_in((select id from ids where k = 'm'), '20000000-0000-0000-0000-000000000001'));
insert into d values ('in2', public.desk_check_in((select id from ids where k = 'm'), '20000000-0000-0000-0000-000000000001'));
insert into d values ('after', public.portal_attendance(null, null));
select is((select v->>'already' from d where k = 'in1'), 'false', 'desk check-in recorded');
select is((select v->>'already' from d where k = 'in2'), 'true', 'second check-in the same day is idempotent');
select ok((select bool_or((x->>'member_id')::uuid = (select id from ids where k = 'm') and x->>'method' = 'desk' and x->>'by' = 'Reshma K.')
           from d, jsonb_array_elements(v->'live') x where k = 'after'), 'shows in today''s live list as desk, by Reshma');
select is((select (v->>'total')::int from d where k = 'after'), (select (v->>'total')::int + 1 from d where k = 'before'), 'today''s total went up by one');
select ok((select jsonb_array_length(v->'days14') = 14 and (v->'days14'->13->>'n')::int = (v->>'total')::int from d where k = 'after'), '14 days, the last is today');
select throws_ok($$ select public.desk_check_in(tests.member_id('IT-0962'), '20000000-0000-0000-0000-000000000001') $$, 'P0001', null, 'an expired member is refused');
select is((public.portal_checkin_qr('20000000-0000-0000-0000-000000000001'))->>'token',
          (select checkin_token from public.branches where id = '20000000-0000-0000-0000-000000000001'), 'branch QR token');
select throws_ok($$ select public.portal_checkin_qr('20000000-0000-0000-0000-000000000002') $$, '42501', null, 'no QR for a branch she does not work in');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
select throws_ok($$ select public.portal_attendance(null, null) $$, '42501', null, 'trainer without checkin refused');
select throws_ok($$ select public.portal_checkin_qr('20000000-0000-0000-0000-000000000003') $$, '42501', null, 'trainer gets no QR');

select * from finish();
rollback;
