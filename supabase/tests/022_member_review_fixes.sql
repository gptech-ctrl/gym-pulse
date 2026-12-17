-- Phase 4 review fixes: one workout log per member/day/plan day; saving an own plan keeps its days (rotation and today's log survive).
begin;
select plan(6);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;

select tests.as_user(tests.member_uid('IT-1044'));
insert into d values ('p1', public.save_own_workout('{"name":"Mine","days":[{"name":"A","items":[{"name":"Push-up","sets":3,"reps":"10"}]},{"name":"B","items":[{"name":"Squat","sets":3,"reps":"10"}]}]}'));
insert into d values ('w1', public.member_workout(null));
insert into d values ('dayA', (select to_jsonb(x->>'id') from d, jsonb_array_elements(v->'own'->'days') x where k = 'w1' and x->>'name' = 'A'));
insert into d values ('dayB', (select to_jsonb(x->>'id') from d, jsonb_array_elements(v->'own'->'days') x where k = 'w1' and x->>'name' = 'B'));
-- Do day A yesterday and finish it.
insert into d values ('logA', public.save_sets(jsonb_build_object('day', public.gym_today((select gym_id from public.members where member_no = 'IT-1044')) - 1, 'day_id', (select v #>> '{}' from d where k = 'dayA'),
  'sets', jsonb_build_array(jsonb_build_object('client_id', gen_random_uuid(), 'exercise_name', 'Push-up', 'set_no', 1, 'reps', 10, 'weight_kg', 0, 'done', true)))));
select lives_ok(format($$ select public.finish_workout(%L) $$, (select v->>'log_id' from d where k = 'logA')), 'finish day A');
-- Start today's B, then edit the plan (add an exercise to A).
insert into d values ('logB', public.save_sets(jsonb_build_object('day', public.gym_today((select gym_id from public.members where member_no = 'IT-1044')), 'day_id', (select v #>> '{}' from d where k = 'dayB'),
  'sets', jsonb_build_array(jsonb_build_object('client_id', gen_random_uuid(), 'exercise_name', 'Squat', 'set_no', 1, 'reps', 10, 'weight_kg', 20, 'done', true)))));
insert into d values ('p2', public.save_own_workout('{"name":"Mine","days":[{"name":"A","items":[{"name":"Push-up","sets":3,"reps":"10"},{"name":"Dip","sets":3,"reps":"8"}]},{"name":"B","items":[{"name":"Squat","sets":4,"reps":"8"}]}]}'));
insert into d values ('w2', public.member_workout(null));
select is((select x->>'id' from d, jsonb_array_elements(v->'own'->'days') x where k = 'w2' and x->>'name' = 'A'), (select v #>> '{}' from d where k = 'dayA'), 'edited plan keeps day A''s id');
select is((select v->>'day_id' from d where k = 'w2'), (select v #>> '{}' from d where k = 'dayB'), 'rotation still says B after the edit');
select is((select v->'log'->>'id' from d where k = 'w2'), (select v->>'log_id' from d where k = 'logB'), 'today''s log is still today''s after the edit');
select is((select jsonb_array_length(x->'items') from d, jsonb_array_elements(v->'own'->'days') x where k = 'w2' and x->>'name' = 'A'), 2, 'the added exercise is there');

select tests.reset_role();
select throws_ok(format($$ insert into public.workout_logs (member_id, day_id, day) select member_id, day_id, day from public.workout_logs where id = %L $$,
  (select v->>'log_id' from d where k = 'logB')), '23505', null, 'a second log for the same member, day and plan day is refused');

select * from finish();
rollback;
