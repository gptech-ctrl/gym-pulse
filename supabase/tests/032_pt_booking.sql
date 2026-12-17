-- Phase 9: PT booking — trainer hours, free slots, book / request / respond / cancel, the sessions-used counter.
begin;
select plan(48);

-- Setup (superuser): Neethu works Mon–Sat 06:00–09:00 at Kadavanthra in 60-minute slots; Aparna has 3 sessions left.
select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.kdv', (select id::text from branches where code = 'KDV'), false);
select set_config('t.kkn', (select id::text from branches where code = 'KKN'), false);
select set_config('t.neethu', (select id::text from staff where name = 'Neethu S.'), false);
select set_config('t.akhil', (select id::text from staff where name = 'Akhil R.'), false);
select set_config('t.aparna', (select id::text from members where member_no = 'IT-1001'), false);
select set_config('t.ms', (select id::text from memberships where member_id = current_setting('t.aparna')::uuid), false);
select set_config('t.today', public.gym_today(current_setting('t.g')::uuid)::text, false);
insert into trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)
select current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.kdv')::uuid, d, '06:00', '09:00', 60 from generate_series(1, 6) d;
update memberships set pt_sessions_total = 3, pt_sessions_used = 0 where id = current_setting('t.ms')::uuid;

create function pg_temp.slots(d0 int, n int) returns jsonb language sql as $$
  select public.pt_free_slots(current_setting('t.neethu')::uuid, current_setting('t.kdv')::uuid, current_setting('t.today')::date + d0, n) $$;
create function pg_temp.local(x jsonb) returns timestamp language sql as $$ select (x->>'starts_at')::timestamptz at time zone 'Asia/Kolkata' $$;
-- First free slot whose gym-time date is at least today + d0.
create function pg_temp.slot_from(d0 int) returns text language sql as $$
  select x->>'starts_at' from jsonb_array_elements(pg_temp.slots(d0, 10)) x limit 1 $$;
create function pg_temp.status(sid text) returns text language sql as $$ select status from pt_sessions where id = sid::uuid $$;
create function pg_temp.used() returns int language sql as $$ select pt_sessions_used from memberships where id = current_setting('t.ms')::uuid $$;
create function pg_temp.ins(at timestamptz, st text default 'scheduled') returns text language sql as $$
  insert into pt_sessions (gym_id, trainer_id, member_id, membership_id, branch_id, starts_at, status)
  values (current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.aparna')::uuid, current_setting('t.ms')::uuid,
          current_setting('t.kdv')::uuid, at, st) returning id::text $$;

-- ---------- Free slots ----------
select ok(jsonb_array_length(pg_temp.slots(0, 7)) > 0, 'there are free slots this week');
select ok((select bool_and(extract(hour from pg_temp.local(x)) in (6, 7, 8)) from jsonb_array_elements(pg_temp.slots(0, 7)) x),
  'every slot starts at 6, 7 or 8 in gym time');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.slots(0, 14)) x
  where public.is_closed_day(current_setting('t.g')::uuid, current_setting('t.kdv')::uuid, pg_temp.local(x)::date)), 'no slots on Sundays or holidays');
select ok((select bool_and((x->>'starts_at')::timestamptz >= now() + interval '2 hours') from jsonb_array_elements(pg_temp.slots(0, 7)) x),
  'slots inside the 2-hour cut-off are left out');

-- ---------- Booking ----------
select set_config('t.slot', pg_temp.slot_from(2), false);
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select set_config('t.s1', (public.pt_book(current_setting('t.neethu')::uuid, current_setting('t.slot')::timestamptz)->>'id'), false);
select is(pg_temp.status(current_setting('t.s1')), 'scheduled', 'Aparna books a free slot');
select is((public.member_pt()->>'balance')::int, 2, 'and her balance goes 3 → 2');
select throws_ok($$ select public.pt_book(current_setting('t.neethu')::uuid, current_setting('t.slot')::timestamptz) $$, '22023', 'slot_unavailable', 'the same slot is gone');
select tests.reset_role();
select throws_ok($$ select pg_temp.ins(current_setting('t.slot')::timestamptz) $$, '23505', null, 'the database refuses two live sessions at one time');
select throws_ok($$ select public.pt_insert_session(current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.aparna')::uuid,
    current_setting('t.ms')::uuid, current_setting('t.kdv')::uuid, current_setting('t.slot')::timestamptz, 'scheduled', 'slot', null) $$,
  '22023', 'slot_taken', 'a lost race becomes slot_taken');

update memberships set pt_sessions_total = 1 where id = current_setting('t.ms')::uuid;
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.pt_book(current_setting('t.neethu')::uuid, pg_temp.slot_from(3)::timestamptz) $$, '22023', 'no_sessions_left', 'no sessions left');
select tests.reset_role();
update memberships set pt_sessions_total = 3, state = 'frozen', frozen_from = current_setting('t.today')::date + 3, frozen_to = current_setting('t.today')::date + 12
  where id = current_setting('t.ms')::uuid;
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.pt_book(current_setting('t.neethu')::uuid, pg_temp.slot_from(4)::timestamptz) $$, '22023', 'membership_not_active', 'frozen on that day');
select tests.reset_role();
update memberships set state = 'active', frozen_from = null, frozen_to = null, ends_on = current_setting('t.today')::date + 3 where id = current_setting('t.ms')::uuid;
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.pt_book(current_setting('t.neethu')::uuid, pg_temp.slot_from(5)::timestamptz) $$, '22023', 'no_membership_for_date', 'after the plan ends');
select tests.reset_role();
update memberships set ends_on = current_setting('t.today')::date + 196 where id = current_setting('t.ms')::uuid;

-- ---------- Requests ----------
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select set_config('t.r1', public.pt_request(current_setting('t.neethu')::uuid, (current_setting('t.today')::date + 1 + time '17:00') at time zone 'Asia/Kolkata', 'After work')->>'id', false);
select is(pg_temp.status(current_setting('t.r1')), 'requested', 'Aparna asks for a time outside the hours');
select throws_ok($$ select public.pt_request(current_setting('t.neethu')::uuid, now() - interval '1 hour', null) $$, '22023', 'in_past', 'not in the past');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select ok((select bool_or(x->>'id' = current_setting('t.r1')) from jsonb_array_elements(public.trainer_home()->'pt_requests') x), 'the trainer sees the request');
select lives_ok($$ select public.pt_respond(current_setting('t.r1')::uuid, true, null) $$, 'Neethu accepts');
select is(pg_temp.status(current_setting('t.r1')), 'scheduled', 'and it is scheduled');
select tests.reset_role();
select ok(exists (select 1 from notifications n join members m on m.user_id = n.user_id where m.id = current_setting('t.aparna')::uuid and n.title = 'PT session confirmed'),
  'Aparna is told');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select set_config('t.r2', public.pt_request(current_setting('t.neethu')::uuid, (current_setting('t.today')::date + 1 + time '19:00') at time zone 'Asia/Kolkata', null)->>'id', false);
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select lives_ok($$ select public.pt_respond(current_setting('t.r2')::uuid, false, 'Full that evening') $$, 'Neethu declines another');
select tests.reset_role();
select is((select status || ' / ' || decision_note from pt_sessions where id = current_setting('t.r2')::uuid), 'declined / Full that evening', 'declined with the note');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok($$ select public.pt_respond(current_setting('t.r2')::uuid, true, null) $$, '22023', 'not_requested', 'only open requests can be answered');

-- ---------- Cancelling ----------
select tests.reset_role();
select set_config('t.c1', pg_temp.ins(now() + interval '3 hours'), false);
select set_config('t.c2', pg_temp.ins(now() + interval '1 hour'), false);
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select set_config('t.bal', public.member_pt()->>'balance', false);
select lives_ok($$ select public.pt_cancel(current_setting('t.c1')::uuid, null) $$, 'Aparna cancels 3 hours ahead');
select is((public.member_pt()->>'balance')::int, current_setting('t.bal')::int + 1, 'and gets the session back');
select throws_ok($$ select public.pt_cancel(current_setting('t.c2')::uuid, null) $$, '22023', 'too_late', 'inside 2 hours is too late for the member');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select lives_ok($$ select public.pt_cancel(current_setting('t.c2')::uuid, 'Unwell') $$, 'the trainer can still cancel');
select tests.reset_role();
select is(pg_temp.status(current_setting('t.c2')), 'cancelled', 'cancelled');

-- ---------- Sessions-used counter ----------
select set_config('t.u0', pg_temp.used()::text, false);
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select public.pt_mark(current_setting('t.s1')::uuid, 'done');
select tests.reset_role();
select is(pg_temp.used(), current_setting('t.u0')::int + 1, 'done uses a session');
select tests.as_user(tests.staff_uid('Neethu S.'));
select public.pt_mark(current_setting('t.s1')::uuid, 'scheduled');
select tests.reset_role();
select is(pg_temp.used(), current_setting('t.u0')::int, 'back to scheduled gives it back');
select tests.as_user(tests.staff_uid('Neethu S.'));
select public.pt_mark(current_setting('t.s1')::uuid, 'missed');
select tests.reset_role();
select is(pg_temp.used(), current_setting('t.u0')::int + 1, 'missed uses a session too');
select tests.as_user(tests.staff_uid('Neethu S.'));
select public.pt_mark(current_setting('t.s1')::uuid, 'scheduled');

-- ---------- Trainers offered ----------
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select ok(not exists (select 1 from jsonb_array_elements(public.member_pt()->'trainers') t where t->>'id' = current_setting('t.akhil')), 'a trainer of another branch is not offered');
select throws_ok($$ select public.pt_book(current_setting('t.akhil')::uuid, pg_temp.slot_from(3)::timestamptz) $$, '22023', 'unknown_trainer', 'and cannot be booked');
select is(public.member_pt()->'trainers'->0->>'id', current_setting('t.neethu'), 'the assigned trainer comes first');
select tests.reset_role();
select pg_temp.ins(now() - interval '1 day', 'requested');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select ok(exists (select 1 from jsonb_array_elements(public.member_pt()->'requests') r where r->>'status' = 'lapsed'), 'a request whose time has passed shows as lapsed');

-- ---------- Trainer hours ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok($$ select public.set_trainer_hours(jsonb_build_array(jsonb_build_object('branch_id', current_setting('t.kkn'), 'weekday', 1, 'starts', '06:00', 'ends', '08:00', 'slot_minutes', 60))) $$,
  '22023', 'unknown_branch', 'only her own branches');
select throws_ok($$ select public.set_trainer_hours(jsonb_build_array(jsonb_build_object('branch_id', current_setting('t.kdv'), 'weekday', 1, 'starts', '09:00', 'ends', '08:00', 'slot_minutes', 60))) $$,
  '22023', 'bad_hours', 'start before end');
select lives_ok($$ select public.set_trainer_hours(jsonb_build_array(
    jsonb_build_object('branch_id', current_setting('t.kdv'), 'weekday', 1, 'starts', '06:00', 'ends', '09:00', 'slot_minutes', 60),
    jsonb_build_object('branch_id', current_setting('t.kdv'), 'weekday', 3, 'starts', '17:00', 'ends', '19:00', 'slot_minutes', 30))) $$, 'she replaces her hours');
select is(jsonb_array_length(public.my_trainer_hours()->'rows'), 2, 'and reads them back');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.set_trainer_hours('[]'::jsonb) $$, '42501', null, 'members cannot set hours');
select tests.reset_role();
delete from trainer_hours where trainer_id = current_setting('t.neethu')::uuid;
insert into trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)
select current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.kdv')::uuid, d, '06:00', '09:00', 60 from generate_series(1, 6) d;

-- ---------- Owner adjusts sessions ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is((public.pt_adjust(current_setting('t.aparna')::uuid, 2, 'Goodwill')->>'total')::int, 5, 'the owner adds 2 sessions');
select throws_ok($$ select public.pt_adjust(current_setting('t.aparna')::uuid, -10, null) $$, '22023', 'below_booked', 'not below what is used and booked');
select ok((public.portal_member(current_setting('t.aparna')::uuid)->'pt'->>'total')::int = 5, 'the member panel shows the PT balance');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select public.pt_adjust(current_setting('t.aparna')::uuid, 1, null) $$, '42501', null, 'a manager cannot');
select tests.reset_role();
select is((select count(*) from activity_log where action = 'pt.adjusted'), 1::bigint, 'the change is logged');

-- ---------- Leave ----------
select set_config('t.day', ((current_setting('t.slot')::timestamptz at time zone 'Asia/Kolkata')::date)::text, false);
with x as (insert into approvals (gym_id, kind, staff_id, payload) values
  (current_setting('t.g')::uuid, 'leave', current_setting('t.neethu')::uuid, jsonb_build_object('from', current_setting('t.day'), 'to', current_setting('t.day'))) returning id)
select set_config('t.leave', (select id::text from x), false);
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select public.decide_approval(current_setting('t.leave')::uuid, true, null);
select tests.reset_role();
select ok((select flagged_leave from pt_sessions where id = current_setting('t.s1')::uuid), 'approved leave flags the booked session');
select is((select count(*) from notifications n join members m on m.user_id = n.user_id where m.id = current_setting('t.aparna')::uuid
  and n.body = 'Your trainer is on leave that day; the gym will confirm your session.'), 1::bigint, 'Aparna is told once');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.slots(0, 14)) x where pg_temp.local(x)::date = current_setting('t.day')::date), 'that day has no free slots');

-- ---------- Settings ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select public.update_gym_settings('{"pt_cancel_hours": 4}');
select is((public.portal_settings()->'gym'->>'pt_cancel_hours')::int, 4, 'the owner sets the cancel cut-off');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select public.update_gym_settings('{"pt_cancel_hours": 6}') $$, '42501', null, 'a manager cannot change it');

select * from finish();
rollback;
