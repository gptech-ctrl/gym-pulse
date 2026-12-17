-- Trainer app RPCs: who sees what, shift + checklist proof rules, plans + templates + send, events, leave, inbox, issues.
begin;
select plan(56);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
insert into d select 'itf', to_jsonb(id) from branches where name = 'Iron Temple Fitness';
insert into d select 'ph', to_jsonb(id) from branches where name = 'PowerHouse Gym';
insert into d select 'aparna', to_jsonb(id) from members where member_no = 'IT-1001';
insert into d select 'ph_member', to_jsonb((select m.id from members m join branches b on b.id = m.branch_id where b.name = 'PowerHouse Gym' and m.trainer_id is distinct from (select id from staff where name = 'Akhil R.') limit 1));
insert into d select 'akhil_member', to_jsonb((select m.id from members m where m.trainer_id = (select id from staff where name = 'Akhil R.') limit 1));
insert into d select 'lights', to_jsonb(id) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Lights, AC and music on';
insert into d select 'lights_qr', to_jsonb(qr_token) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Lights, AC and music on';
insert into d select 'dumbbells', to_jsonb(id) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Dumbbells racked';
insert into d select 'washroom', to_jsonb(id) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Washrooms clean and stocked';
insert into d select 'bins', to_jsonb(id) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Empty all bins';
insert into d select 'towels', to_jsonb(id) from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Restock towels';
insert into d select 'gym', to_jsonb(gym_id) from branches where name = 'Iron Temple Fitness';
insert into d select 'vishnu', to_jsonb(id) from staff where name = 'Vishnu M.';
insert into d select 'photo', to_jsonb((select gym_id from branches where name = 'Iron Temple Fitness')::text || '/' || public.gym_today((select gym_id from branches where name = 'Iron Temple Fitness')) || '/' || (select id from checklist_tasks where branch_id = (select id from branches where name = 'Iron Temple Fitness') and name = 'Dumbbells racked') || '-c1.jpg');
insert into d select 'other_gym_staff', to_jsonb(gen_random_uuid()); -- not staff of this gym
create function pg_temp.v(key text) returns text language sql as $$ select v #>> '{}' from d where k = key $$;
grant execute on function pg_temp.v(text) to authenticated;

-- Members cannot use trainer RPCs.
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.trainer_home() $$, '42501', null, 'a member is not staff');

-- ---------- Neethu (trainer: workouts, members, codes, checklists, events; two branches) ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Neethu S.'));
insert into d values ('home', public.trainer_home());
select is((select v->'me'->>'name' from d where k = 'home'), 'Neethu S.', 'home: who I am');
select ok((select v->>'gym_id' = pg_temp.v('gym') and (v->>'unread')::int >= 0 from d where k = 'home'), 'home: gym id (photo folder) and unread inbox count');
select is((select jsonb_array_length(v->'branches') from d where k = 'home'), 2, 'home: both of my branches');
select ok((select v->'shift' = 'null'::jsonb and v->'tasks' = '[]'::jsonb from d where k = 'home'), 'home: no shift yet, no tasks');
select is((select jsonb_array_length(v->'pt') from d where k = 'home'), 3, 'home: three PT sessions today');
select ok((select (v->'kpis'->>'my_members')::int > 0 and (v->'kpis'->>'pt_today')::int = 3 from d where k = 'home'), 'home: KPIs');
select ok((select v->'code_requests' <> 'null'::jsonb from d where k = 'home'), 'home: code requests count (codes permission)');
select ok((select count(*) > 0 and bool_and(x->>'reason' is not null) from d, jsonb_array_elements(v->'to_call') x where k = 'home'),
          'home: members to call, each with a reason');

-- Shift check-in
select throws_ok(format($$ select public.start_shift(%L) $$, pg_temp.v('ph')), '42501', null, 'cannot start a shift in a branch I do not work in');
select lives_ok(format($$ select public.start_shift(%L) $$, pg_temp.v('itf')), 'start shift at Iron Temple Fitness');
insert into d values ('home2', public.trainer_home());
select ok((select v->'shift'->>'branch' = 'Iron Temple Fitness' from d where k = 'home2'), 'home: shift is open');
select ok((select bool_or(x->>'name' = 'Lights, AC and music on') and not bool_or(x->>'name' = 'Restock towels') and not bool_or(x->>'name' = 'Washrooms clean and stocked')
           from d, jsonb_array_elements(v->'tasks') x where k = 'home2'), 'checklist: trainer and anyone tasks; not front desk''s or Manoj''s');

-- Proof rules
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L)) $$, pg_temp.v('lights')), '22023', 'scan_qr', 'QR task: no sticker token → refused');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'qr', 'nope')) $$, pg_temp.v('lights')), '22023', 'scan_qr', 'QR task: wrong token → refused');
select throws_ok($$ select public.tick_task('{"qr":"not-a-token"}') $$, '22023', 'wrong_qr', 'unknown sticker → wrong_qr');
select is((select public.tick_task(jsonb_build_object('qr', pg_temp.v('lights_qr'), 'client_id', '11111111-1111-1111-1111-111111111111'))->>'name'),
          'Lights, AC and music on', 'scanning the sticker ticks its task');
select lives_ok($$ select public.tick_task(jsonb_build_object('qr', pg_temp.v('lights_qr'), 'client_id', '11111111-1111-1111-1111-111111111111')) $$, 'a replayed tick is fine');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L)) $$, pg_temp.v('dumbbells')), '22023', 'photo_required', 'photo task without a photo → refused');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'photo_path', 'someoneelse/x.jpg')) $$, pg_temp.v('dumbbells')), '22023', 'photo_required', 'photo outside my gym''s folder → refused');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'photo_path', %L)) $$, pg_temp.v('dumbbells'), pg_temp.v('photo')), '22023', 'photo_required', 'a photo that was never uploaded → refused');
insert into storage.objects (bucket_id, name) values ('checklists', pg_temp.v('gym') || '/2026-12-01/other-task.jpg');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'photo_path', %L)) $$, pg_temp.v('dumbbells'), pg_temp.v('gym') || '/2026-12-01/other-task.jpg'), '22023', 'photo_required', 'an old photo or another task''s photo → refused');
select throws_ok($$ select qr_token from public.checklist_tasks limit 1 $$, '42501', null, 'sticker tokens cannot be read by staff');
select lives_ok($$ select id, name, proof from public.checklist_tasks limit 1 $$, 'other task columns stay readable');
insert into storage.objects (bucket_id, name) values ('checklists', pg_temp.v('photo'));
select lives_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'photo_path', %L)) $$, pg_temp.v('dumbbells'), pg_temp.v('photo')), 'photo task with a photo');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L)) $$, pg_temp.v('washroom')), '42501', null, 'a task assigned to Manoj is not mine');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L)) $$, pg_temp.v('towels')), '42501', null, 'a front desk task is not mine');
select throws_ok(format($$ select public.tick_task(jsonb_build_object('task_id', %L, 'qr', %L, 'day', current_date + 5)) $$, pg_temp.v('lights'), pg_temp.v('lights_qr')), '22023', 'bad_day', 'a future day is refused');
select tests.reset_role();
select is((select count(*)::int from checklist_done where task_id = pg_temp.v('lights')::uuid), 1, 'one row for the sticker task (replay saved once)');
select is((select photo_path from checklist_done where task_id = pg_temp.v('dumbbells')::uuid), pg_temp.v('photo'), 'photo path stored for the owner');

-- Members, plans
select tests.as_user(tests.staff_uid('Neethu S.'));
select ok((select bool_and((x->>'assigned')::boolean) from jsonb_array_elements(public.trainer_members('assigned')) x), 'assigned filter: only my members');
select ok((select jsonb_array_length(public.trainer_members('pt')) >= 2), 'My PT: members with sessions');
select is((select public.trainer_member(pg_temp.v('aparna')::uuid)->'workout'->>'name'), '28 days · fat loss', 'member detail: current plan');
select throws_ok(format($$ select public.trainer_member(%L) $$, pg_temp.v('ph_member')), '42501', null, 'another branch''s member: refused');
select lives_ok(format($$ select public.save_trainer_workout(jsonb_build_object('member_id', %L, 'name', '28 days · fat loss v2',
   'days', '[{"name":"Push","items":[{"name":"Bench press","sets":3,"reps":"10"}]},{"name":"Leg day","items":[{"name":"Leg press","sets":4,"reps":"12"}]}]'::jsonb)) $$, pg_temp.v('aparna')), 'send a plan to Aparna');
select throws_ok(format($$ select public.save_trainer_workout(jsonb_build_object('member_id', %L, 'name', 'X plan', 'days', '[{"name":"A","items":[]}]'::jsonb)) $$, pg_temp.v('ph_member')),
   '42501', null, 'cannot send a plan to a member I cannot see');
select lives_ok(format($$ select public.save_trainer_diet(jsonb_build_object('member_id', %L, 'name', 'Lean 1,500', 'kcal_target', 1500, 'meals', '{"breakfast":["Idli","Sambar"]}'::jsonb)) $$, pg_temp.v('aparna')), 'send a diet');
insert into d values ('tpl', public.save_template('{"name":"Strength 4 days","days":[{"name":"Squat day","items":[{"name":"Back squat","sets":5,"reps":"5"}]}]}'));
select ok((select bool_or(x->>'name' = 'Strength 4 days') from jsonb_array_elements(public.trainer_plans()->'templates') x), 'template saved and listed');
select ok((select jsonb_array_length(public.trainer_exercises('squat')) > 0 and bool_and(x->>'name' ilike '%squat%') from jsonb_array_elements(public.trainer_exercises('squat')) x), 'exercise library search for trainers');
select tests.reset_role();
select ok((select count(*) = 1 from notifications n join members m on m.user_id = n.user_id where m.member_no = 'IT-1001' and n.title = 'New plan from Neethu S.'), 'member gets "New plan from Neethu S."');
select is((select count(*)::int from workout_plans w join members m on m.id = w.member_id where m.member_no = 'IT-1001' and w.author = 'trainer' and w.active), 1, 'still one trainer plan (updated in place)');

-- Events
select tests.as_user(tests.staff_uid('Neethu S.'));
insert into d values ('ev', to_jsonb(public.upsert_event(jsonb_build_object('name', 'Plank Challenge', 'starts_on', current_date + 3, 'fee_paise', 0, 'published', true))));
select ok((select bool_or(x->>'name' = 'Plank Challenge') from jsonb_array_elements(public.trainer_events()->'events') x), 'event created and listed');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select lives_ok(format($$ select public.apply_event(%L) $$, pg_temp.v('ev')), 'member applies');
select tests.reset_role();
insert into d select 'reg', to_jsonb(r.id) from event_registrations r where r.event_id = pg_temp.v('ev')::uuid;
update event_registrations set approved = false where id = pg_temp.v('reg')::uuid;
select tests.as_user(tests.staff_uid('Neethu S.'));
select lives_ok(format($$ select public.set_registration(%L, true, true) $$, pg_temp.v('reg')), 'mark paid + approved');
select tests.reset_role();
select ok((select count(*) = 1 from notifications n join members m on m.user_id = n.user_id where m.member_no = 'IT-1001' and n.title = 'You''re in · Plank Challenge'), 'member told "You''re in"');

-- Leave
select tests.as_user(tests.staff_uid('Neethu S.'));
select throws_ok(format($$ select public.request_leave(current_date + 5, current_date + 2, 'x', %L) $$, pg_temp.v('vishnu')), '22023', 'bad_dates', 'leave: to before from');
select throws_ok(format($$ select public.request_leave(current_date - 3, current_date + 2, 'x', %L) $$, pg_temp.v('vishnu')), '22023', 'bad_dates', 'leave: in the past');
select throws_ok(format($$ select public.request_leave(current_date + 1, current_date + 2, 'x', %L) $$, pg_temp.v('other_gym_staff')), '22023', 'bad_cover', 'leave: cover who is not staff here');
insert into d values ('leave', to_jsonb(public.request_leave(public.gym_today(pg_temp.v('gym')::uuid) + 1, public.gym_today(pg_temp.v('gym')::uuid) + 3, 'Family function', pg_temp.v('vishnu')::uuid)));
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok(format($$ select public.decide_approval(%L, true, null) $$, pg_temp.v('leave')), 'owner approves leave');
select tests.reset_role();
select ok((select bool_and(flagged_leave) from pt_sessions p join staff s on s.id = p.trainer_id where s.name = 'Neethu S.' and p.status = 'scheduled'
           and (p.starts_at at time zone 'Asia/Kolkata')::date between public.gym_today(pg_temp.v('gym')::uuid) + 1 and public.gym_today(pg_temp.v('gym')::uuid) + 3),
          'PT sessions in the leave are flagged');
select ok((select count(*) = 1 from notifications n join staff s on s.user_id = n.user_id where s.name = 'Vishnu M.' and n.title = 'You''re covering for Neethu S.'), 'cover trainer told');
select tests.as_user(tests.staff_uid('Neethu S.'));
select ok((select bool_or(x->>'title' = 'Leave approved') from jsonb_array_elements(public.staff_inbox()) x), 'trainer inbox: leave approved');

-- ---------- Akhil (trainer without members): assigned only ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Akhil R.'));
select ok((select bool_and((x->>'assigned')::boolean) from jsonb_array_elements(public.trainer_members('all')) x), 'no members permission: "all" still shows assigned only');

-- ---------- Manoj (housekeeping) ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Manoj'));
select throws_ok($$ select public.trainer_plans() $$, '42501', null, 'housekeeping has no plans');
select throws_ok($$ select public.trainer_exercises(null) $$, '42501', null, 'housekeeping has no exercise library');
select is((select jsonb_array_length(public.trainer_members('all'))), 0, 'housekeeping sees no members');

select * from finish();
rollback;
