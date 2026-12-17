-- Phase 9 final review fixes: PT balance on the membership covering today, no overspend, requests hold a session,
-- no GST mix-up on carried balances, IDs never reused.
begin;
select plan(14);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.kdv', (select id::text from branches where code = 'KDV'), false);
select set_config('t.neethu', (select id::text from staff where name = 'Neethu S.'), false);
select set_config('t.aparna', (select id::text from members where member_no = 'IT-1001'), false);
select set_config('t.today', public.gym_today(current_setting('t.g')::uuid)::text, false);
select set_config('t.ms', (select id::text from memberships where member_id = current_setting('t.aparna')::uuid
  and current_setting('t.today')::date between starts_on and ends_on order by ends_on desc limit 1), false);
insert into trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)
select current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.kdv')::uuid, d, '06:00', '09:00', 60 from generate_series(1, 6) d;
update memberships set pt_sessions_total = 7, pt_sessions_used = 0 where id = current_setting('t.ms')::uuid;

create function pg_temp.slot(k int) returns timestamptz language sql as $$
  select (x->>'starts_at')::timestamptz from jsonb_array_elements(public.pt_free_slots(current_setting('t.neethu')::uuid,
    current_setting('t.kdv')::uuid, current_setting('t.today')::date + 1, 10)) with ordinality s(x, i) where i = k $$;

-- ---------- Early renewal keeps this term's PT sessions in view (Important 1) ----------
insert into memberships (gym_id, member_id, plan_id, starts_on, ends_on, price_paise)
select ms.gym_id, ms.member_id, ms.plan_id, ms.ends_on + 1, ms.ends_on + 30, ms.price_paise from memberships ms where ms.id = current_setting('t.ms')::uuid;
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select is((public.member_pt()->>'balance')::int, 7, 'after an early renewal the member still sees this term''s 7 sessions');
select is((public.member_pt()->>'membership_id'), current_setting('t.ms'), 'the PT screen reads the membership covering today');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.collect_payment(current_setting('t.aparna')::uuid, (select id from plans where name = 'PT 12 sessions'), '{}',
    (select price_paise from plans where name = 'PT 12 sessions'), 'cash', null, current_setting('t.today')::date, false, null, null) $$, 'a PT pack is sold after the renewal');
select is((public.portal_member_pt(current_setting('t.aparna')::uuid)->>'balance')::int, 19, 'and the portal shows 19 left');
select tests.reset_role();
select is((select pt_sessions_total from memberships where id = current_setting('t.ms')::uuid), 19, 'the pack is added to the membership covering today');

-- ---------- Balance check locks the membership (Important 2) ----------
select is((select provolatile::text from pg_proc where proname = 'pt_check'), 'v', 'pt_check can take row locks');
select ok(pg_get_functiondef('public.pt_check'::regproc) ~* 'for update', 'pt_check locks the membership before reading the balance');
select ok(pg_get_functiondef('public.pt_respond'::regproc) ~* 'for update', 'pt_respond locks the membership before accepting');

-- ---------- A request holds a session (Important 3) ----------
update memberships set pt_sessions_total = 1, pt_sessions_used = 0 where id = current_setting('t.ms')::uuid;
select tests.as_user(tests.member_uid('IT-1001'));
select lives_ok($$ select public.pt_request(current_setting('t.neethu')::uuid, pg_temp.slot(1), 'first') $$, 'one session left: a request goes in');
select throws_ok($$ select public.pt_request(current_setting('t.neethu')::uuid, pg_temp.slot(3), 'second') $$, '22023', 'no_sessions_left',
  'a second open request needs a second session');

-- ---------- A carried balance across a GST change (Important 4) ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select public.collect_payment(tests.member_id('IT-1056'), (select id from plans where name = 'Monthly'), '{}', 50000, 'cash', null,
  current_setting('t.today')::date, true, null, null);
select public.update_gst_settings(jsonb_build_object('gst_enabled', true, 'gstin', '27AAPFU0939F1ZV', 'gst_legal_name', 'Iron Temple Fitness LLP',
  'gst_address', 'Kochi', 'gst_rate_bp', 1800, 'gst_sac', '999723', 'gst_inclusive', false));
select throws_ok($$ select public.collect_payment(tests.member_id('IT-1056'), (select id from plans where name = 'Monthly'), '{}', 100, 'cash', null,
    current_setting('t.today')::date, true, null, null) $$, '22023', 'settle_previous_first',
  'renewing with a balance from a bill under different GST settings asks to collect that balance first');

-- ---------- IDs are never reused (Important 6) ----------
select tests.reset_role();
insert into members (gym_id, branch_id, name, phone) values (current_setting('t.g')::uuid, current_setting('t.kdv')::uuid, 'Gone Person', '9000000101');
select set_config('t.gone', (select member_no from members where phone = '9000000101'), false);
delete from members where phone = '9000000101';
update id_formats set next_seq = 1 where branch_id = current_setting('t.kdv')::uuid and kind = 'member';
insert into members (gym_id, branch_id, name, phone) values (current_setting('t.g')::uuid, current_setting('t.kdv')::uuid, 'New Person', '9000000102');
select isnt((select member_no from members where phone = '9000000102'), current_setting('t.gone'), 'a deleted member''s ID is not given out again');
select tests.as_user(tests.staff_uid('Anand'));
select is(public.set_person_id('member', tests.member_id('IT-1044'), current_setting('t.gone'), '2468')->>'error', 'id_taken', 'nor can it be typed onto someone else');

-- ---------- Deleting personal data also clears PT request notes (Minor 5, re-graded) ----------
select tests.reset_role();
insert into pt_sessions (gym_id, trainer_id, member_id, membership_id, branch_id, starts_at, status, source, request_note, decision_note)
values (current_setting('t.g')::uuid, current_setting('t.neethu')::uuid, current_setting('t.aparna')::uuid, current_setting('t.ms')::uuid,
        current_setting('t.kdv')::uuid, now() + interval '20 days', 'declined', 'request', 'Knee pain after surgery', 'Please see a doctor first');
select tests.as_user(tests.staff_uid('Anand'));
select public.member_forget(current_setting('t.aparna')::uuid, '2468');
select tests.reset_role();
select is((select count(*) from pt_sessions where member_id = current_setting('t.aparna')::uuid and (request_note is not null or decision_note is not null)), 0::bigint,
  'deleting a member''s personal data clears their PT request and decision notes');

select * from finish();
rollback;
