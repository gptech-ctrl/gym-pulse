-- Phase 4 review fixes.
-- 1) One workout log per member, day and plan day (two quick ticks used to be able to start two logs).
-- 3) member_workout / member_diet also return the gym timezone, so a page cached on an earlier day knows it is out of date.
-- 2) Saving an own plan updates its days in place, so day ids — and the logs and "today's workout" rotation that use them — survive an edit.
create unique index workout_logs_member_day_dayid on public.workout_logs (member_id, day, day_id) nulls not distinct;

create or replace function public.save_sets(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; d date; dayid uuid := nullif(p->>'day_id', '')::uuid; lid uuid; s jsonb;
begin
  m := public.require_member();
  d := coalesce((p->>'day')::date, public.gym_today(m.gym_id));
  if d > public.gym_today(m.gym_id) or d < public.gym_today(m.gym_id) - 7 then perform public.bad_input('bad_day'); end if;
  if dayid is not null and not exists (select 1 from public.workout_days wd join public.workout_plans w on w.id = wd.plan_id
                                       where wd.id = dayid and w.member_id = m.id) then perform public.forbid(); end if;
  -- One log per member, day and plan day; two ticks racing both land in it.
  insert into public.workout_logs (member_id, day_id, day) values (m.id, dayid, d) on conflict (member_id, day, day_id) do nothing;
  select l.id into lid from public.workout_logs l where l.member_id = m.id and l.day = d and l.day_id is not distinct from dayid;
  for s in select * from jsonb_array_elements(coalesce(p->'sets', '[]')) loop
    if coalesce((s->>'reps')::int, 0) not between 0 and 200 or coalesce((s->>'weight_kg')::numeric, 0) not between 0 and 1000 then
      perform public.bad_input('bad_set');
    end if;
    insert into public.set_logs (log_id, exercise_name, exercise_id, set_no, reps, weight_kg, done, client_id)
    values (lid, left(s->>'exercise_name', 80), nullif(s->>'exercise_id', '')::uuid, (s->>'set_no')::int, (s->>'reps')::int,
            (s->>'weight_kg')::numeric, coalesce((s->>'done')::boolean, true), (s->>'client_id')::uuid)
    on conflict (client_id) do update set reps = excluded.reps, weight_kg = excluded.weight_kg, done = excluded.done
      where public.set_logs.log_id = lid;
  end loop;
  return jsonb_build_object('log_id', lid);
end $$;

create or replace function public.save_own_workout(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pid uuid; d jsonb; it jsonb; did uuid; di int := 0; ii int;
begin
  m := public.require_member();
  if jsonb_array_length(coalesce(p->'days', '[]')) > 14 then perform public.bad_input('too_many_days'); end if;
  pid := public.my_plan_id(m.id, 'member');
  if pid is null then
    insert into public.workout_plans (gym_id, member_id, author, name) values (m.gym_id, m.id, 'member', coalesce(nullif(trim(p->>'name'), ''), 'My plan'))
    returning id into pid;
  else
    update public.workout_plans set name = coalesce(nullif(trim(p->>'name'), ''), name), updated_at = now() where id = pid;
  end if;
  for d in select * from jsonb_array_elements(coalesce(p->'days', '[]')) loop
    if length(trim(coalesce(d->>'name', ''))) = 0 then perform public.bad_input('day_name'); end if;
    -- Days are kept by position, so their ids (and the logs and rotation that point at them) survive an edit.
    select wd.id into did from public.workout_days wd where wd.plan_id = pid and wd.idx = di;
    if did is null then
      insert into public.workout_days (plan_id, idx, name) values (pid, di, left(trim(d->>'name'), 60)) returning id into did;
    else
      update public.workout_days set name = left(trim(d->>'name'), 60) where id = did;
      delete from public.workout_items where day_id = did;
    end if;
    di := di + 1; ii := 0;
    for it in select * from jsonb_array_elements(coalesce(d->'items', '[]')) loop
      if length(trim(coalesce(it->>'name', ''))) = 0 then perform public.bad_input('exercise_name'); end if;
      insert into public.workout_items (day_id, idx, exercise_id, exercise_name, sets, reps)
      values (did, ii, (select e.id from public.exercises e where e.id = nullif(it->>'exercise_id', '')::uuid and (e.gym_id is null or e.gym_id = m.gym_id)),
              left(trim(it->>'name'), 80), least(greatest(coalesce((it->>'sets')::int, 3), 1), 20), left(coalesce(nullif(it->>'reps', ''), '10'), 12));
      ii := ii + 1;
    end loop;
  end loop;
  delete from public.workout_days where plan_id = pid and idx >= di;
  return jsonb_build_object('plan_id', pid);
end $$;

create or replace function public.member_workout(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date; tp uuid; op uuid; dayid uuid; lg public.workout_logs;
begin
  m := public.require_member();
  today := coalesce(p_day, public.gym_today(m.gym_id));
  tp := public.my_plan_id(m.id, 'trainer');
  op := public.my_plan_id(m.id, 'member');
  select * into lg from public.workout_logs l where l.member_id = m.id and l.day = today order by l.created_at desc limit 1;
  dayid := coalesce(lg.day_id, public.next_plan_day(m.id, coalesce(tp, op)));
  return jsonb_build_object(
    'today', today, 'tz', (select g.timezone from public.gyms g where g.id = m.gym_id),
    'plan', public.member_plan_json(coalesce(tp, op)),
    'own', public.member_plan_json(op),
    'day_id', dayid,
    'log', case when lg.id is null then null else jsonb_build_object('id', lg.id, 'day_id', lg.day_id, 'finished_at', lg.finished_at,
             'sets', coalesce((select jsonb_agg(jsonb_build_object('client_id', s.client_id, 'exercise_name', s.exercise_name, 'set_no', s.set_no,
                        'reps', s.reps, 'weight_kg', s.weight_kg, 'done', s.done) order by s.exercise_name, s.set_no)
                      from public.set_logs s where s.log_id = lg.id), '[]')) end,
    -- Last time each exercise of today's day was logged (before today).
    'last', coalesce((select jsonb_object_agg(x.exercise_name, x.sets) from (
        select s.exercise_name, jsonb_agg(jsonb_build_object('set_no', s.set_no, 'reps', s.reps, 'weight_kg', s.weight_kg) order by s.set_no) as sets
        from public.set_logs s join public.workout_logs l on l.id = s.log_id
        where l.member_id = m.id and l.day = (select max(l2.day) from public.workout_logs l2 join public.set_logs s2 on s2.log_id = l2.id
                                              where l2.member_id = m.id and l2.day < today and s2.exercise_name = s.exercise_name)
        group by s.exercise_name) x), '{}'));
end $$;

create or replace function public.member_diet(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date; tp uuid; op uuid;
begin
  m := public.require_member();
  today := coalesce(p_day, public.gym_today(m.gym_id));
  tp := public.my_diet_id(m.id, 'trainer');
  op := public.my_diet_id(m.id, 'member');
  return jsonb_build_object('today', today, 'tz', (select g.timezone from public.gyms g where g.id = m.gym_id),
    'plan', public.member_diet_json(coalesce(tp, op)), 'own', public.member_diet_json(op),
    'ticks', coalesce((select jsonb_object_agg(ml.meal, ml.done) from public.meal_logs ml where ml.member_id = m.id and ml.day = today), '{}'),
    'water', coalesce((select w.glasses from public.water_logs w where w.member_id = m.id and w.day = today), 0));
end $$;
