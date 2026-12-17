-- Member app (§11): reads and writes for the signed-in member. Every function finds the member from auth.uid();
-- none takes a member id. Definer functions filter by that member explicitly.

create or replace function public.my_member() returns public.members
language sql stable security definer set search_path = '' as $$
  select * from public.members where user_id = (select auth.uid()) limit 1
$$;

create or replace function public.require_member() returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.my_member();
  if m.id is null then perform public.forbid(); end if;
  return m;
end $$;

-- The member's active plan of one author ('trainer' first, then 'member').
create or replace function public.member_plan_json(p uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'name', w.name, 'author', w.author, 'goal', w.goal, 'notes', w.notes,
    'by', (select s.name from public.staff s where s.id = w.created_by_staff), 'updated_at', w.updated_at,
    'days', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'idx', d.idx, 'name', d.name,
        'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'exercise_id', i.exercise_id, 'name', i.exercise_name,
              'sets', i.sets, 'reps', i.reps, 'rest_sec', i.rest_sec, 'note', i.note) order by i.idx)
            from public.workout_items i where i.day_id = d.id), '[]')) order by d.idx)
      from public.workout_days d where d.plan_id = w.id), '[]'))
  from public.workout_plans w where w.id = p
$$;

create or replace function public.member_diet_json(p uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'name', d.name, 'author', d.author, 'kcal_target', d.kcal_target, 'notes', d.notes,
    'by', (select s.name from public.staff s where s.id = d.created_by_staff), 'updated_at', d.updated_at,
    'meals', jsonb_build_object(
      'breakfast', coalesce((select to_jsonb(x.items) from public.diet_meals x where x.plan_id = d.id and x.meal = 'breakfast' limit 1), '[]'),
      'lunch', coalesce((select to_jsonb(x.items) from public.diet_meals x where x.plan_id = d.id and x.meal = 'lunch' limit 1), '[]'),
      'snack', coalesce((select to_jsonb(x.items) from public.diet_meals x where x.plan_id = d.id and x.meal = 'snack' limit 1), '[]'),
      'dinner', coalesce((select to_jsonb(x.items) from public.diet_meals x where x.plan_id = d.id and x.meal = 'dinner' limit 1), '[]')))
  from public.diet_plans d where d.id = p
$$;

create or replace function public.my_plan_id(m uuid, who text) returns uuid
language sql stable security definer set search_path = '' as $$
  select w.id from public.workout_plans w where w.member_id = m and w.author = who and w.active order by w.updated_at desc limit 1
$$;

create or replace function public.my_diet_id(m uuid, who text) returns uuid
language sql stable security definer set search_path = '' as $$
  select d.id from public.diet_plans d where d.member_id = m and d.author = who and d.active order by d.updated_at desc limit 1
$$;

-- Next day of a plan: finished workouts on that plan, modulo its number of days (so a skipped day never jumps ahead).
create or replace function public.next_plan_day(m uuid, p uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select d.id from public.workout_days d where d.plan_id = p order by d.idx
  offset (select count(*) from public.workout_logs l join public.workout_days x on x.id = l.day_id
          where l.member_id = m and x.plan_id = p and l.finished_at is not null
            and l.day < public.gym_today((select gym_id from public.members where id = m)))
         % greatest((select count(*) from public.workout_days where plan_id = p), 1)
  limit 1
$$;

-- ---------- Home ----------
create or replace function public.member_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date; s public.member_status_v; g public.gyms; plan uuid; dayid uuid; diet uuid; note text;
begin
  m := public.require_member();
  select * into g from public.gyms where id = m.gym_id;
  today := public.gym_today(m.gym_id);
  select * into s from public.member_status_v v where v.member_id = m.id;
  note := (select h.name || case when h.half_day then ' · half day' else ' · closed' end from public.holidays h
            where h.gym_id = m.gym_id and h.day = today and (h.branch_id is null or h.branch_id = m.branch_id) limit 1);
  if note is null and extract(dow from today)::int = any(g.weekly_off) then note := 'Closed today'; end if;
  plan := coalesce(public.my_plan_id(m.id, 'trainer'), public.my_plan_id(m.id, 'member'));
  dayid := case when plan is not null then public.next_plan_day(m.id, plan) end;
  diet := coalesce(public.my_diet_id(m.id, 'trainer'), public.my_diet_id(m.id, 'member'));
  return jsonb_build_object(
    'today', today, 'closed_note', note, 'name', m.name, 'first_name', split_part(m.name, ' ', 1),
    'streak', public.member_streak(m.id),
    'checked_in', exists (select 1 from public.checkins c where c.member_id = m.id and c.day = today),
    'week', (select jsonb_agg(jsonb_build_object('day', d::date,
                'done', exists (select 1 from public.checkins c where c.member_id = m.id and c.day = d::date),
                'closed', public.is_closed_day(m.gym_id, m.branch_id, d::date)) order by d)
             from generate_series(today - ((extract(isodow from today)::int) - 1), today - ((extract(isodow from today)::int) - 1) + 6, interval '1 day') d),
    'membership', jsonb_build_object('plan', s.plan_name, 'ends_on', s.ends_on, 'days_left', s.days_left, 'status', s.status,
                    'can_renew', s.status in ('expiring', 'in_grace', 'inactive') or coalesce(s.days_left, 0) <= 7),
    'workout', case when dayid is not null then (select jsonb_build_object('plan_id', plan, 'day_id', d.id, 'day_name', d.name,
                  'exercises', (select count(*) from public.workout_items i where i.day_id = d.id),
                  'done', exists (select 1 from public.workout_logs l where l.member_id = m.id and l.day = today and l.finished_at is not null))
                from public.workout_days d where d.id = dayid) end,
    'diet', jsonb_build_object(
      'meals_total', case when diet is null then 0 else (select count(*) from public.diet_meals x where x.plan_id = diet and cardinality(x.items) > 0) end,
      'meals_done', (select count(*) from public.meal_logs ml where ml.member_id = m.id and ml.day = today and ml.done),
      'water', coalesce((select w.glasses from public.water_logs w where w.member_id = m.id and w.day = today), 0)),
    'announcement', (select jsonb_build_object('title', a.title, 'body', a.body, 'at', a.sent_at) from public.announcements a
                     where a.gym_id = m.gym_id and a.sent_at is not null and a.audience <> 'staff' and (a.branch_id is null or a.branch_id = m.branch_id)
                     order by a.sent_at desc limit 1),
    'event', (select jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'starts_on', e.starts_on, 'description', e.description)
              from public.events e where e.gym_id = m.gym_id and e.published and coalesce(e.ends_on, e.starts_on) >= today
                and (e.branch_id is null or e.branch_id = m.branch_id) order by e.starts_on limit 1),
    'unread', (select count(*) from public.notifications n where n.user_id = m.user_id and n.app = 'member' and n.read_at is null));
end $$;

-- ---------- Membership ----------
create or replace function public.member_membership() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; s public.member_status_v; cm public.memberships;
begin
  m := public.require_member();
  select * into s from public.member_status_v v where v.member_id = m.id;
  select * into cm from public.memberships where id = s.current_membership_id;
  return jsonb_build_object(
    'today', public.gym_today(m.gym_id),
    'card', jsonb_build_object('no', m.member_no, 'name', m.name, 'plan', s.plan_name, 'starts_on', cm.starts_on, 'ends_on', s.ends_on,
              'status', s.status, 'days_left', s.days_left, 'branch', (select b.name from public.branches b where b.id = m.branch_id),
              'addons', coalesce(cm.addons, '[]'), 'pt_sessions_total', cm.pt_sessions_total),
    'balance_paise', coalesce((select v.balance_paise from public.member_status_v v where v.member_id = m.id), 0),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('receipt_no', p.receipt_no, 'received_on', p.received_on, 'amount_paise', p.amount_paise,
                   'method', p.method, 'voided', p.voided_at is not null) order by p.received_on desc, p.created_at desc)
                 from public.payments p where p.member_id = m.id), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'status', a.status, 'payload', a.payload,
                   'created_at', a.created_at, 'decision_note', a.decision_note) order by a.created_at desc)
                 from (select * from public.approvals a0 where a0.member_id = m.id and a0.kind in ('renew', 'freeze')
                       order by a0.created_at desc limit 10) a), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_paise', p.price_paise, 'duration_months', p.duration_months)
                   order by p.sort, p.price_paise) from public.plans p where p.gym_id = m.gym_id and p.active and p.kind = 'membership'), '[]'),
    'max_freeze_days', coalesce((select (g.rules->>'max_freeze_days')::int from public.gyms g where g.id = m.gym_id), 30));
end $$;

-- ---------- My plan ----------
create or replace function public.member_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  return jsonb_build_object(
    'workout', public.member_plan_json(public.my_plan_id(m.id, 'trainer')),
    'diet', public.member_diet_json(public.my_diet_id(m.id, 'trainer')),
    'trainer', (select s.name from public.staff s where s.id = m.trainer_id));
end $$;

-- ---------- Workout ----------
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
    'today', today,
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

-- Save ticked sets (idempotent by client_id, so an offline outbox can replay). p: {day, day_id, client_id?, sets:[{client_id, exercise_name, exercise_id?, set_no, reps, weight_kg, done}]}
create or replace function public.save_sets(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; d date; dayid uuid := nullif(p->>'day_id', '')::uuid; lid uuid; s jsonb;
begin
  m := public.require_member();
  d := coalesce((p->>'day')::date, public.gym_today(m.gym_id));
  if d > public.gym_today(m.gym_id) or d < public.gym_today(m.gym_id) - 7 then perform public.bad_input('bad_day'); end if;
  if dayid is not null and not exists (select 1 from public.workout_days wd join public.workout_plans w on w.id = wd.plan_id
                                       where wd.id = dayid and w.member_id = m.id) then perform public.forbid(); end if;
  select l.id into lid from public.workout_logs l where l.member_id = m.id and l.day = d and l.day_id is not distinct from dayid limit 1;
  if lid is null then
    insert into public.workout_logs (member_id, day_id, day) values (m.id, dayid, d) returning id into lid;
  end if;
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

-- Finish today's workout: volume and personal records (heaviest weight ever for an exercise).
create or replace function public.finish_workout(p_log uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; lg public.workout_logs;
begin
  m := public.require_member();
  select * into lg from public.workout_logs where id = p_log and member_id = m.id;
  if lg.id is null then perform public.forbid(); end if;
  update public.workout_logs set finished_at = coalesce(finished_at, now()) where id = lg.id;
  return jsonb_build_object(
    'sets', (select count(*) from public.set_logs s where s.log_id = lg.id and s.done),
    'volume_kg', coalesce((select sum(coalesce(s.reps, 0) * coalesce(s.weight_kg, 0)) from public.set_logs s where s.log_id = lg.id and s.done), 0),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('exercise', t.exercise_name, 'weight_kg', t.top)) from (
        select s.exercise_name, max(s.weight_kg) as top from public.set_logs s where s.log_id = lg.id and s.done and s.weight_kg > 0
        group by s.exercise_name
        having max(s.weight_kg) > coalesce((select max(s2.weight_kg) from public.set_logs s2 join public.workout_logs l2 on l2.id = s2.log_id
                                            where l2.member_id = m.id and l2.id <> lg.id and s2.done and s2.exercise_name = s.exercise_name), 0)) t), '[]'));
end $$;

-- Replace the member's own workout plan. p: {name, days:[{name, items:[{exercise_id?, name, sets, reps}]}]}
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
    delete from public.workout_days where plan_id = pid;
  end if;
  for d in select * from jsonb_array_elements(coalesce(p->'days', '[]')) loop
    if length(trim(coalesce(d->>'name', ''))) = 0 then perform public.bad_input('day_name'); end if;
    insert into public.workout_days (plan_id, idx, name) values (pid, di, left(trim(d->>'name'), 60)) returning id into did;
    di := di + 1; ii := 0;
    for it in select * from jsonb_array_elements(coalesce(d->'items', '[]')) loop
      if length(trim(coalesce(it->>'name', ''))) = 0 then perform public.bad_input('exercise_name'); end if;
      insert into public.workout_items (day_id, idx, exercise_id, exercise_name, sets, reps)
      values (did, ii, (select e.id from public.exercises e where e.id = nullif(it->>'exercise_id', '')::uuid and (e.gym_id is null or e.gym_id = m.gym_id)),
              left(trim(it->>'name'), 80), least(greatest(coalesce((it->>'sets')::int, 3), 1), 20), left(coalesce(nullif(it->>'reps', ''), '10'), 12));
      ii := ii + 1;
    end loop;
  end loop;
  return jsonb_build_object('plan_id', pid);
end $$;

create or replace function public.exercise_library(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; pat text;
begin
  m := public.require_member();
  pat := '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'muscles', to_jsonb(e.muscles)) order by e.name)
    from public.exercises e where (e.gym_id is null or e.gym_id = m.gym_id) and e.name ilike pat), '[]');
end $$;

-- ---------- Diet ----------
create or replace function public.member_diet(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date; tp uuid; op uuid;
begin
  m := public.require_member();
  today := coalesce(p_day, public.gym_today(m.gym_id));
  tp := public.my_diet_id(m.id, 'trainer');
  op := public.my_diet_id(m.id, 'member');
  return jsonb_build_object('today', today,
    'plan', public.member_diet_json(coalesce(tp, op)), 'own', public.member_diet_json(op),
    'ticks', coalesce((select jsonb_object_agg(ml.meal, ml.done) from public.meal_logs ml where ml.member_id = m.id and ml.day = today), '{}'),
    'water', coalesce((select w.glasses from public.water_logs w where w.member_id = m.id and w.day = today), 0));
end $$;

create or replace function public.tick_meal(p_day date, p_meal text, p_done boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  if p_meal not in ('breakfast', 'lunch', 'snack', 'dinner') then perform public.bad_input('bad_meal'); end if;
  if p_day > public.gym_today(m.gym_id) or p_day < public.gym_today(m.gym_id) - 7 then perform public.bad_input('bad_day'); end if;
  insert into public.meal_logs (member_id, day, meal, done) values (m.id, p_day, p_meal, coalesce(p_done, true))
  on conflict (member_id, day, meal) do update set done = excluded.done;
end $$;

create or replace function public.set_water(p_day date, p_glasses int) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  if p_glasses is null or p_glasses not between 0 and 30 then perform public.bad_input('bad_glasses'); end if;
  if p_day > public.gym_today(m.gym_id) or p_day < public.gym_today(m.gym_id) - 7 then perform public.bad_input('bad_day'); end if;
  insert into public.water_logs (member_id, day, glasses) values (m.id, p_day, p_glasses)
  on conflict (member_id, day) do update set glasses = excluded.glasses;
  return p_glasses;
end $$;

-- Replace the member's own diet. p: {name, meals:{breakfast:[..], lunch:[..], snack:[..], dinner:[..]}}
create or replace function public.save_own_diet(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pid uuid; k text;
begin
  m := public.require_member();
  pid := public.my_diet_id(m.id, 'member');
  if pid is null then
    insert into public.diet_plans (gym_id, member_id, author, name) values (m.gym_id, m.id, 'member', coalesce(nullif(trim(p->>'name'), ''), 'My diet'))
    returning id into pid;
  else
    update public.diet_plans set updated_at = now() where id = pid;
    delete from public.diet_meals where plan_id = pid;
  end if;
  foreach k in array array['breakfast', 'lunch', 'snack', 'dinner'] loop
    if jsonb_array_length(coalesce(p->'meals'->k, '[]')) > 20 then perform public.bad_input('too_many_items'); end if;
    insert into public.diet_meals (plan_id, meal, items)
    values (pid, k, coalesce(array(select left(trim(x), 60) from jsonb_array_elements_text(coalesce(p->'meals'->k, '[]')) x where trim(x) <> ''), '{}'));
  end loop;
  return jsonb_build_object('plan_id', pid);
end $$;

-- ---------- Progress ----------
create or replace function public.log_body(p_day date, p_weight numeric, p_waist numeric default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  if p_day is null or p_day > public.gym_today(m.gym_id) then perform public.bad_input('bad_day'); end if;
  if (p_weight is not null and p_weight not between 20 and 300) or (p_waist is not null and p_waist not between 30 and 250) then perform public.bad_input('bad_value'); end if;
  if p_weight is null and p_waist is null then perform public.bad_input('bad_value'); end if;
  insert into public.body_metrics (member_id, day, weight_kg, waist_cm) values (m.id, p_day, p_weight, p_waist)
  on conflict (member_id, day) do update set weight_kg = coalesce(excluded.weight_kg, public.body_metrics.weight_kg),
                                             waist_cm = coalesce(excluded.waist_cm, public.body_metrics.waist_cm);
  if p_weight is not null and p_day = public.gym_today(m.gym_id) then update public.members set weight_kg = p_weight where id = m.id; end if;
end $$;

create or replace function public.member_progress(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date; mo date;
begin
  m := public.require_member();
  today := public.gym_today(m.gym_id);
  mo := date_trunc('month', coalesce(p_month, today))::date;
  return jsonb_build_object('today', today, 'month', mo,
    'weights', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'kg', b.weight_kg) order by b.day)
                 from (select * from public.body_metrics b0 where b0.member_id = m.id and b0.weight_kg is not null order by b0.day desc limit 30) b), '[]'),
    'waist', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'cm', b.waist_cm) order by b.day)
                 from (select * from public.body_metrics b0 where b0.member_id = m.id and b0.waist_cm is not null order by b0.day desc limit 30) b), '[]'),
    'calendar', (select jsonb_agg(jsonb_build_object('day', d::date,
                    'in', exists (select 1 from public.checkins c where c.member_id = m.id and c.day = d::date),
                    'closed', public.is_closed_day(m.gym_id, m.branch_id, d::date)) order by d)
                 from generate_series(mo, (mo + interval '1 month' - interval '1 day')::date, interval '1 day') d),
    'visits_month', (select count(*) from public.checkins c where c.member_id = m.id and c.day >= mo and c.day < (mo + interval '1 month')::date),
    'streak', public.member_streak(m.id),
    'best_month', (select jsonb_build_object('month', t.mo, 'visits', t.n) from (
                    select date_trunc('month', c.day)::date as mo, count(*) as n from public.checkins c where c.member_id = m.id
                    group by 1 order by 2 desc, 1 desc limit 1) t));
end $$;

-- Muscles trained in the last 7 days (sets per muscle), PRs, and one lift's top weight per day.
create or replace function public.member_lifts(p_exercise text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date;
begin
  m := public.require_member();
  today := public.gym_today(m.gym_id);
  return jsonb_build_object(
    'muscles', coalesce((select jsonb_object_agg(t.mu, t.n) from (
        select mu, count(*) as n from public.set_logs s join public.workout_logs l on l.id = s.log_id
          join public.exercises e on e.id = s.exercise_id or (s.exercise_id is null and lower(e.name) = lower(s.exercise_name) and (e.gym_id is null or e.gym_id = m.gym_id))
          cross join unnest(e.muscles) mu
        where l.member_id = m.id and s.done and l.day > today - 7 group by mu) t), '{}'),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('exercise', t.exercise_name, 'weight_kg', t.top, 'day', t.day) order by t.top desc) from (
        select distinct on (s.exercise_name) s.exercise_name, s.weight_kg as top, l.day from public.set_logs s join public.workout_logs l on l.id = s.log_id
        where l.member_id = m.id and s.done and s.weight_kg > 0 order by s.exercise_name, s.weight_kg desc, l.day) t), '[]'),
    'exercises', coalesce((select jsonb_agg(distinct s.exercise_name) from public.set_logs s join public.workout_logs l on l.id = s.log_id
                           where l.member_id = m.id and s.weight_kg > 0), '[]'),
    'series', coalesce((select jsonb_agg(jsonb_build_object('day', t.day, 'weight_kg', t.top) order by t.day) from (
        select l.day, max(s.weight_kg) as top from public.set_logs s join public.workout_logs l on l.id = s.log_id
        where l.member_id = m.id and s.done and s.exercise_name = p_exercise group by l.day) t), '[]'));
end $$;

-- ---------- Inbox ----------
create or replace function public.member_inbox(p_category text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'category', n.category, 'title', n.title, 'body', n.body, 'link', n.link,
            'created_at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc)
    from (select * from public.notifications n0 where n0.user_id = m.user_id and n0.app = 'member'
            and (p_category is null or n0.category = p_category) order by n0.created_at desc limit 100) n), '[]');
end $$;

create or replace function public.mark_inbox_read(p_id uuid default null) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; n int;
begin
  m := public.require_member();
  update public.notifications set read_at = now()
   where user_id = m.user_id and app = 'member' and read_at is null and (p_id is null or id = p_id);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Events ----------
create or replace function public.member_events() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; today date;
begin
  m := public.require_member();
  today := public.gym_today(m.gym_id);
  return jsonb_build_object(
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'starts_on', e.starts_on, 'ends_on', e.ends_on,
                 'fee_paise', e.fee_paise, 'categories', to_jsonb(e.categories), 'description', e.description,
                 'registration', (select jsonb_build_object('category', r.category, 'paid', r.paid, 'approved', r.approved)
                                  from public.event_registrations r where r.event_id = e.id and r.member_id = m.id)) order by e.starts_on)
               from public.events e where e.gym_id = m.gym_id and e.published and coalesce(e.ends_on, e.starts_on) >= today
                 and (e.branch_id is null or e.branch_id = m.branch_id)), '[]'),
    'leaderboard', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'visits', t.n, 'me', t.id = m.id) order by t.n desc, t.name) from (
        select mm.id, mm.name, count(*) as n from public.checkins c join public.members mm on mm.id = c.member_id
        where mm.gym_id = m.gym_id and mm.on_leaderboard and c.day >= date_trunc('month', today)::date
        group by mm.id, mm.name order by n desc, mm.name limit 10) t), '[]'));
end $$;

create or replace function public.apply_event(p_event uuid, p_category text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; e public.events;
begin
  m := public.require_member();
  select * into e from public.events where id = p_event and gym_id = m.gym_id and published;
  if e.id is null then perform public.forbid(); end if;
  if coalesce(e.ends_on, e.starts_on) < public.gym_today(m.gym_id) then perform public.bad_input('event_over'); end if;
  if cardinality(e.categories) > 0 and not (p_category = any(e.categories)) then perform public.bad_input('bad_category'); end if;
  if exists (select 1 from public.event_registrations r where r.event_id = e.id and r.member_id = m.id) then raise exception 'already_applied'; end if;
  insert into public.event_registrations (event_id, member_id, category, approved) values (e.id, m.id, p_category, e.fee_paise = 0);
  perform public.notify_staff(m.gym_id, 'events', m.branch_id, 'events', 'New registration · ' || e.name, m.name || coalesce(' · ' || p_category, ''), '/admin/events/');
end $$;

-- ---------- Feedback ----------
create or replace function public.member_feedback() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  return jsonb_build_object(
    'issues', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'area', i.area, 'text', i.text, 'status', i.status, 'created_at', i.created_at,
                 'fixed_at', i.fixed_at) order by i.created_at desc) from public.issues i where i.member_id = m.id), '[]'),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.stars, 'text', r.text, 'reply', r.reply, 'created_at', r.created_at)
                 order by r.created_at desc) from public.ratings r where r.member_id = m.id), '[]'));
end $$;

create or replace function public.report_issue(p_area text, p_text text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; iid uuid;
begin
  m := public.require_member();
  if p_area not in ('equipment', 'cleanliness', 'staff', 'other') then perform public.bad_input('bad_area'); end if;
  if length(trim(coalesce(p_text, ''))) < 3 then perform public.bad_input('text_required'); end if;
  insert into public.issues (gym_id, branch_id, member_id, area, text) values (m.gym_id, m.branch_id, m.id, p_area, left(trim(p_text), 500))
  returning id into iid;
  perform public.notify_desk(m.gym_id, m.branch_id, 'feedback', 'New issue · ' || initcap(p_area), left(trim(p_text), 120), '/admin/feedback/');
  return iid;
end $$;

create or replace function public.rate_gym(p_stars int, p_text text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  if p_stars is null or p_stars not between 1 and 5 then perform public.bad_input('bad_stars'); end if;
  insert into public.ratings (gym_id, member_id, stars, text) values (m.gym_id, m.id, p_stars, nullif(left(trim(coalesce(p_text, '')), 500), ''));
  perform public.notify_desk(m.gym_id, m.branch_id, 'feedback', 'New rating · ' || p_stars || '★', nullif(left(trim(coalesce(p_text, '')), 120), ''), '/admin/feedback/');
end $$;

-- ---------- Profile ----------
create or replace function public.member_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  return jsonb_build_object('id', m.id, 'no', m.member_no, 'name', m.name, 'phone', m.phone, 'email', m.email, 'dob', m.dob, 'gender', m.gender,
    'height_cm', m.height_cm, 'weight_kg', m.weight_kg, 'goal', m.goal, 'level', m.level, 'health_notes', to_jsonb(m.health_notes),
    'emergency_contact', m.emergency_contact, 'preferred_time', m.preferred_time, 'days_per_week', m.days_per_week,
    'language', m.language, 'theme', m.theme, 'notify', m.notify, 'on_leaderboard', m.on_leaderboard, 'first_time', m.onboarded_at is null,
    'trainer', (select jsonb_build_object('id', s.id, 'name', s.name) from public.staff s where s.id = m.trainer_id),
    'trainers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'specialities', s.specialities) order by s.name)
                 from public.staff s where s.gym_id = m.gym_id and s.role = 'trainer' and s.status = 'active'
                   and exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = m.branch_id)), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'device_id', d.device_id, 'label', d.label, 'last_seen', d.last_seen) order by d.last_seen desc)
                 from public.member_devices d where d.member_id = m.id and d.revoked_at is null), '[]'));
end $$;

-- Onboarding answers (§11 first time) + onboarded_at. Reuses update_my_profile's checks.
create or replace function public.finish_onboarding(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  perform public.update_my_profile(p);
  update public.members set onboarded_at = coalesce(onboarded_at, now()) where id = m.id;
end $$;

create or replace function public.sign_out_my_device(p_device uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  update public.member_devices set revoked_at = now() where id = p_device and member_id = m.id and revoked_at is null;
  if not found then perform public.forbid(); end if;
end $$;
