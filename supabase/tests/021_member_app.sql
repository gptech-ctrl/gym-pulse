-- Member app RPCs: shapes, own data only, idempotent sets, PRs, bounds, events, feedback, onboarding.
begin;
select plan(43);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;

-- Staff and anonymous callers are not members.
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$ select public.member_home() $$, '42501', null, 'staff are not members');

select tests.as_user(tests.member_uid('IT-1001'));
insert into d values ('home', public.member_home());
select is((select v->>'first_name' from d where k = 'home'), 'Aparna', 'home: first name');
select ok((select jsonb_array_length(v->'week') = 7 and v ? 'streak' and v ? 'checked_in' and v ? 'unread' from d where k = 'home'), 'home: week strip, streak, check-in, unread');
select is((select v->'workout'->>'day_name' from d where k = 'home'), 'Leg day', 'home: next workout follows finished logs (Leg day)');
select is((select (v->'diet'->>'meals_total')::int from d where k = 'home'), 4, 'home: diet has four meals');
select ok((select v->'membership'->>'plan' is not null and v->'membership' ? 'days_left' from d where k = 'home'), 'home: membership mini card');
select is((select v->'event'->>'name' from d where k = 'home'), '10,000 Steps December', 'home: upcoming event');

insert into d values ('ms', public.member_membership());
select ok((select v->'card'->>'no' = 'IT-1001' and jsonb_array_length(v->'plans') > 0 and v ? 'payments' and v ? 'requests' from d where k = 'ms'), 'membership: card, plans, payments, requests');
select ok((select bool_and(p->>'receipt_no' is not null) from d, jsonb_array_elements(v->'payments') p where k = 'ms'), 'membership: payments have receipt numbers');

insert into d values ('plan', public.member_plan());
select ok((select v->'workout'->>'by' = 'Neethu S.' and jsonb_array_length(v->'workout'->'days') = 4 and v->'diet'->>'name' like 'Fat loss%' from d where k = 'plan'),
          'my plan: trainer workout (4 days, from Neethu) and diet');

-- Workout: today, idempotent sets, finish with a PR.
insert into d values ('w', public.member_workout(null));
select is((select v->>'day_id' from d where k = 'w'), (select v->'workout'->>'day_id' from d where k = 'home'), 'workout: today is the same day as Home');
select ok((select v->'last' ? 'Back squat' from d where k = 'w'), 'workout: last time per exercise');
insert into d values ('s1', public.save_sets(jsonb_build_object('day_id', (select v->>'day_id' from d where k = 'w'), 'sets', jsonb_build_array(
  jsonb_build_object('client_id', '00000000-0000-4000-8000-000000000001', 'exercise_name', 'Back squat', 'set_no', 1, 'reps', 10, 'weight_kg', 70),
  jsonb_build_object('client_id', '00000000-0000-4000-8000-000000000002', 'exercise_name', 'Back squat', 'set_no', 2, 'reps', 8, 'weight_kg', 70)))));
select lives_ok($$ select public.save_sets(jsonb_build_object('day_id', (select v->>'day_id' from d where k = 'w'), 'sets', jsonb_build_array(
  jsonb_build_object('client_id', '00000000-0000-4000-8000-000000000001', 'exercise_name', 'Back squat', 'set_no', 1, 'reps', 10, 'weight_kg', 70)))) $$, 'replaying a set is fine');
select is((select count(*)::int from public.set_logs where log_id = (select (v->>'log_id')::uuid from d where k = 's1')), 2, 'a replayed set is saved once');
select throws_ok($$ select public.save_sets(jsonb_build_object('sets', jsonb_build_array(jsonb_build_object('client_id', gen_random_uuid(), 'exercise_name', 'X', 'set_no', 1, 'reps', 5000)))) $$,
                 '22023', 'bad_set', 'absurd reps refused');
insert into d values ('fin', public.finish_workout((select (v->>'log_id')::uuid from d where k = 's1')));
select is((select (v->>'volume_kg')::numeric from d where k = 'fin'), 1260::numeric, 'finish: volume = 10×70 + 8×70');
select ok((select v->'prs' @> '[{"exercise":"Back squat"}]' from d where k = 'fin'), 'finish: 70 kg back squat is a PR');

-- Own plan.
insert into d values ('own', public.save_own_workout('{"name":"Extra days","days":[{"name":"Arms","items":[{"name":"Hammer curl","sets":3,"reps":"12"},{"name":"Rope pushdown","sets":30}]}]}'));
select is((select (public.member_workout(null)->'own'->'days'->0->'items'->1->>'sets')::int), 20, 'own plan saved; sets capped at 20');
select lives_ok($$ select public.save_own_workout('{"days":[]}') $$, 'own plan can be emptied');
select ok(jsonb_array_length(public.exercise_library('curl')) >= 3, 'exercise library search');

-- Diet.
select lives_ok($$ select public.tick_meal(public.gym_today(public.my_member_gym()), 'breakfast', true) $$, 'tick breakfast');
select is(public.set_water(public.gym_today(public.my_member_gym()), 3), 3, 'water: 3 glasses');
select throws_ok($$ select public.set_water(public.gym_today(public.my_member_gym()), 31) $$, '22023', 'bad_glasses', 'water capped at 30');
select throws_ok($$ select public.tick_meal(public.gym_today(public.my_member_gym()) + 1, 'lunch', true) $$, '22023', 'bad_day', 'no future days');
select ok((select (x->'ticks'->>'breakfast')::boolean and (x->>'water')::int = 3 from (select public.member_diet(null) x) t), 'diet: tick and water read back');
select lives_ok($$ select public.save_own_diet('{"meals":{"breakfast":["Idli","Sambar"],"dinner":["Soup"]}}') $$, 'own diet saved');

-- Progress and lifts.
select lives_ok($$ select public.log_body(public.gym_today(public.my_member_gym()), 75.4, null) $$, 'log today''s weight');
select ok((select (x->'weights'->-1->>'kg')::numeric = 75.4 and jsonb_array_length(x->'calendar') >= 28 from (select public.member_progress(null) x) t), 'progress: weight list and month calendar');
select ok((select (x->'muscles'->>'quads')::int > 0 and x->'prs' @> '[{"exercise":"Back squat","weight_kg":70}]'
           and jsonb_array_length(x->'series') >= 2 from (select public.member_lifts('Back squat') x) t), 'lifts: muscles this week, PRs, a lift series');

-- Inbox.
select tests.reset_role();
select public.notify((select user_id from public.members where member_no = 'IT-1001'), (select gym_id from public.members where member_no = 'IT-1001'), 'member', 'fees', 'Test notice');
select tests.as_user(tests.member_uid('IT-1001'));
select ok((select x->0->>'title' = 'Test notice' from (select public.member_inbox('fees') x) t), 'inbox: filtered by category');
select ok(public.mark_inbox_read(null) >= 1, 'mark all read');
select is((select (public.member_home()->>'unread')::int), 0, 'bell count is zero after mark all read');

-- Events.
insert into d select 'ev', public.member_events();
select ok((select jsonb_array_length(v->'events') >= 1 and v ? 'leaderboard' from d where k = 'ev'), 'events and leaderboard');
select lives_ok($$ select public.apply_event((select (e->>'id')::uuid from d, jsonb_array_elements(v->'events') e where k = 'ev' and e->>'name' = 'Deadlift Day'),
                                              (select e->'categories'->>0 from d, jsonb_array_elements(v->'events') e where k = 'ev' and e->>'name' = 'Deadlift Day')) $$, 'apply to Deadlift Day');
select throws_ok($$ select public.apply_event((select (e->>'id')::uuid from d, jsonb_array_elements(v->'events') e where k = 'ev' and e->>'name' = 'Deadlift Day'),
                                              (select e->'categories'->>0 from d, jsonb_array_elements(v->'events') e where k = 'ev' and e->>'name' = 'Deadlift Day')) $$,
                 'P0001', 'already_applied', 'apply twice → refused');

-- Feedback.
select lives_ok($$ select public.report_issue('equipment', 'Treadmill 3 belt slipping') $$, 'report an issue');
select lives_ok($$ select public.rate_gym(5, 'Great trainers') $$, 'rate the gym');
select ok((select x->'issues'->0->>'text' = 'Treadmill 3 belt slipping' and x->'issues'->0->>'status' = 'open' and x->'ratings'->0->>'text' = 'Great trainers' from (select public.member_feedback() x) t),
          'feedback lists my issue and rating');

-- Another member sees none of Aparna's data.
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1044'));
select ok((select x->'workout' = 'null'::jsonb and x->'diet' = 'null'::jsonb from (select public.member_plan() x) t), 'Kiran has no plan of Aparna''s');
select ok((select not (public.member_feedback()->'issues' @> '[{"text":"Treadmill 3 belt slipping"}]')), 'Kiran does not see Aparna''s issue');
select throws_ok($$ select public.finish_workout((select (v->>'log_id')::uuid from d where k = 's1')) $$, '42501', null, 'Kiran cannot finish Aparna''s workout');

-- Onboarding.
select tests.reset_role();
update public.members set onboarded_at = null where member_no = 'IT-1044';
select tests.as_user(tests.member_uid('IT-1044'));
select lives_ok($$ select public.finish_onboarding('{"goal":"Build muscle","level":"Beginner","days_per_week":4}') $$, 'finish onboarding');
select ok((select (x->>'first_time')::boolean = false and x->>'goal' = 'Build muscle' from (select public.member_profile() x) t), 'profile: no longer first time, answers saved');

select * from finish();
rollback;
