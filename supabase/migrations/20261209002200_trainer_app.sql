-- Trainer app (§12): Today, shift check-in + checklist, members, plans + templates, events, profile + leave, staff inbox, issues.
-- Like the member RPCs these are security definer: the caller is resolved with require_staff() and every row is checked
-- (can_see_member, in_branch, has_perm) — reads span members, plans and tasks across the trainer's branches.

-- "Called today" ticks on Members to call.
create table public.member_calls (
  staff_id uuid not null references public.staff on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  day date not null, created_at timestamptz default now(),
  primary key (staff_id, member_id, day)
);
alter table public.member_calls enable row level security;
create index on public.member_calls (member_id);

-- ---------- helpers (not callable by clients) ----------
create or replace function public.require_staff() returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  select * into s from public.staff where user_id = (select auth.uid()) and status = 'active' limit 1;
  if s.id is null then perform public.forbid(); end if;
  return s;
end $$;

create or replace function public.staff_perms(s public.staff) returns text[]
language sql immutable set search_path = '' as $$
  select case when s.role = 'owner'
    then array['members','collect','codes','checkin','workouts','checklists','leads','announce','events','reports','expenses','staff','settings']
    else s.permissions end
$$;

create or replace function public.gym_now(g uuid) returns timestamp
language sql stable security definer set search_path = '' as $$
  select now() at time zone (select timezone from public.gyms where id = g)
$$;

-- Tasks this person does in a branch on a day: assigned to them, to their role, or to anyone. Owners/managers see all.
create or replace function public.staff_tasks(s public.staff, b uuid, d date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slot', t.slot, 'proof', t.proof,
      'done', cd.id is not null, 'done_by', (select x.name from public.staff x where x.id = cd.done_by), 'done_at', cd.done_at,
      'mine', cd.done_by = s.id, 'photo', cd.photo_path is not null)
    order by t.slot, t.sort, t.name), '[]')
  from public.checklist_tasks t
  left join public.checklist_done cd on cd.task_id = t.id and cd.day = d
  where t.branch_id = b and t.active and t.gym_id = s.gym_id
    and (s.role in ('owner','manager') or t.assignee_staff = s.id
         or (t.assignee_staff is null and (t.assignee_role is null or t.assignee_role = s.role)))
$$;

create or replace function public.task_is_mine(s public.staff, t public.checklist_tasks) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(t.gym_id = s.gym_id and public.in_branch(t.branch_id) and public.has_perm(s.gym_id, 'checklists') and t.active
     and (s.role in ('owner','manager') or t.assignee_staff is not distinct from s.id
          or (t.assignee_staff is null and (t.assignee_role is null or t.assignee_role = s.role))), false)
$$;

-- Days of a workout plan, kept by position so day ids (and logs and rotation that use them) survive an edit.
create or replace function public.write_plan_days(pid uuid, g uuid, days jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare d jsonb; it jsonb; did uuid; di int := 0; ii int;
begin
  if jsonb_typeof(coalesce(days, '[]')) <> 'array' or jsonb_array_length(coalesce(days, '[]')) > 14 then perform public.bad_input('too_many_days'); end if;
  for d in select * from jsonb_array_elements(coalesce(days, '[]')) loop
    if length(trim(coalesce(d->>'name', ''))) = 0 then perform public.bad_input('day_name'); end if;
    if jsonb_array_length(coalesce(d->'items', '[]')) > 30 then perform public.bad_input('too_many_items'); end if;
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
      insert into public.workout_items (day_id, idx, exercise_id, exercise_name, sets, reps, rest_sec, note)
      values (did, ii, (select e.id from public.exercises e where e.id = nullif(it->>'exercise_id', '')::uuid and (e.gym_id is null or e.gym_id = g)),
              left(trim(it->>'name'), 80), least(greatest(coalesce((it->>'sets')::int, 3), 1), 20), left(coalesce(nullif(it->>'reps', ''), '10'), 12),
              nullif(it->>'rest_sec', '')::int, nullif(left(trim(coalesce(it->>'note', '')), 120), ''));
      ii := ii + 1;
    end loop;
  end loop;
  delete from public.workout_days where plan_id = pid and idx >= di;
end $$;

-- A member row for trainer lists.
create or replace function public.trainer_member_row(m public.members, s public.staff) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'no', m.member_no, 'name', m.name, 'phone', m.phone,
    'branch', (select b.name from public.branches b where b.id = m.branch_id),
    'status', st.status, 'plan', st.plan_name, 'ends_on', st.ends_on, 'days_left', st.days_left,
    'last_visit', (st.last_visit_at at time zone (select timezone from public.gyms where id = m.gym_id))::date,
    'trainer', (select t.name from public.staff t where t.id = m.trainer_id), 'assigned', m.trainer_id = s.id)
  from public.member_status_v st where st.member_id = m.id
$$;

-- ---------- Today ----------
create or replace function public.trainer_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; g uuid; today date; nowl timestamp; sh public.staff_shifts; tz text; codes boolean;
begin
  s := public.require_staff(); g := s.gym_id; today := public.gym_today(g); nowl := public.gym_now(g);
  select timezone into tz from public.gyms where id = g;
  select * into sh from public.staff_shifts x where x.staff_id = s.id and x.ended_at is null
     and (x.started_at at time zone tz)::date = today order by x.started_at desc limit 1;
  codes := exists (select 1 from unnest(public.my_branch_ids()) b where public.can_give_codes(b));
  return jsonb_build_object(
    'today', today, 'tz', tz, 'gym_id', g,
    'unread', (select count(*) from public.notifications n where n.user_id = s.user_id and n.app = 'trainer' and n.read_at is null),
    'me', jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'perms', to_jsonb(public.staff_perms(s)), 'taking_clients', s.taking_clients),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                 from public.branches b where b.id = any(public.my_branch_ids())), '[]'),
    'shift', case when sh.id is null then null else jsonb_build_object('id', sh.id, 'branch_id', sh.branch_id, 'started_at', sh.started_at,
               'branch', (select b.name from public.branches b where b.id = sh.branch_id)) end,
    'tasks', case when sh.id is null then '[]'::jsonb else public.staff_tasks(s, sh.branch_id, today) end,
    'kpis', jsonb_build_object(
      'my_members', (select count(*) from public.members m where m.trainer_id = s.id),
      'pt_today', (select count(*) from public.pt_sessions p where p.trainer_id = s.id and (p.starts_at at time zone tz)::date = today and p.status <> 'cancelled'),
      -- Of my members whose plan ended in the last 30 days, how many have renewed (a later membership).
      'renewal_rate', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where renewed) / count(*)) end from (
          select exists (select 1 from public.memberships n where n.member_id = ms.member_id and n.starts_on > ms.ends_on - 1 and n.id <> ms.id and n.state <> 'cancelled') as renewed
          from public.memberships ms join public.members m on m.id = ms.member_id
          where m.trainer_id = s.id and ms.state <> 'cancelled' and ms.ends_on between today - 30 and today) x)),
    'code_requests', case when codes then (select count(*) from public.code_requests c where c.gym_id = g and c.status in ('open','verified')
                       and (c.member_id is null or public.member_branch(c.member_id) = any(public.my_branch_ids()))) else null end,
    'pt', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'status', p.status, 'flagged_leave', p.flagged_leave,
              'member', jsonb_build_object('id', m.id, 'name', m.name, 'phone', m.phone)) order by p.starts_at)
            from public.pt_sessions p join public.members m on m.id = p.member_id
            where p.trainer_id = s.id and (p.starts_at at time zone tz)::date = today and p.status <> 'cancelled'), '[]'),
    'to_call', coalesce((select jsonb_agg(x.j order by x.pri, x.name) from (
        select m.name, public.trainer_member_row(m, s) || jsonb_build_object(
                 'reason', case when st.status = 'in_grace' then 'In grace — plan ended'
                                when st.status = 'expiring' then 'Plan ends in ' || st.days_left || ' days'
                                when st.status = 'fee_due' then 'Fee due'
                                when missed.n > 0 then 'Missed PT'
                                else 'Not seen for ' || (today - (st.last_visit_at at time zone tz)::date) || ' days' end,
                 'called', exists (select 1 from public.member_calls c where c.staff_id = s.id and c.member_id = m.id and c.day = today)) as j,
               case when st.status in ('in_grace','expiring','fee_due') then 0 when missed.n > 0 then 1 else 2 end as pri
        from public.members m join public.member_status_v st on st.member_id = m.id
        cross join lateral (select count(*) as n from public.pt_sessions p where p.member_id = m.id and p.trainer_id = s.id and p.status = 'missed'
                            and p.starts_at > now() - interval '7 days') missed
        where m.trainer_id = s.id and st.status <> 'inactive' and st.status <> 'frozen'
          and (st.status in ('in_grace','expiring','fee_due') or missed.n > 0
               or (st.last_visit_at is not null and st.last_visit_at < now() - interval '7 days'))
        limit 30) x), '[]'));
end $$;

-- ---------- Shift check-in + checklist ----------
create or replace function public.start_shift(p_branch uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; sid uuid;
begin
  s := public.require_staff();
  if p_branch is null or not public.in_branch(p_branch) then perform public.forbid(); end if;
  update public.staff_shifts set ended_at = now() where staff_id = s.id and ended_at is null;
  insert into public.staff_shifts (staff_id, branch_id) values (s.id, p_branch) returning id into sid;
  perform public.log_activity(s.gym_id, 'shift.start', 'staff_shift', sid, jsonb_build_object('branch_id', p_branch));
  return sid;
end $$;

create or replace function public.end_shift() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  update public.staff_shifts set ended_at = now() where staff_id = s.id and ended_at is null;
end $$;

create or replace function public.staff_checklist(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  if not public.in_branch(p_branch) then perform public.forbid(); end if;
  return public.staff_tasks(s, p_branch, public.gym_today(s.gym_id));
end $$;

-- Tick (or untick) a checklist task. p: {task_id | qr, day?, client_id?, done?, photo_path?, note?}
-- QR proof: the sticker token must match. Photo proof: a photo under checklists/{gym}/. Safe to repeat (outbox).
create or replace function public.tick_task(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; t public.checklist_tasks; d date; today date; done boolean := coalesce((p->>'done')::boolean, true); photo text := nullif(p->>'photo_path', '');
begin
  s := public.require_staff();
  if nullif(p->>'task_id', '') is not null then
    select * into t from public.checklist_tasks where id = (p->>'task_id')::uuid and gym_id = s.gym_id;
  elsif nullif(p->>'qr', '') is not null then
    select * into t from public.checklist_tasks where qr_token = p->>'qr' and gym_id = s.gym_id;
    if t.id is null then perform public.bad_input('wrong_qr'); end if;
  end if;
  if t.id is null or not public.task_is_mine(s, t) then perform public.forbid(); end if;
  today := public.gym_today(s.gym_id);
  d := coalesce(nullif(p->>'day', '')::date, today);
  if d > today or d < today - 2 then perform public.bad_input('bad_day'); end if;
  if not done then
    delete from public.checklist_done where task_id = t.id and day = d and (done_by = s.id or s.role in ('owner','manager'));
    return jsonb_build_object('task_id', t.id, 'name', t.name, 'done', false);
  end if;
  if t.proof = 'qr' and coalesce(p->>'qr', '') <> t.qr_token then perform public.bad_input('scan_qr'); end if;
  -- The photo must be this task's photo for that day, already uploaded: checklists/{gym}/{day}/{task}-*.
  if t.proof = 'photo' and (photo is null or photo not like s.gym_id::text || '/' || d::text || '/' || t.id::text || '-%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'checklists' and o.name = photo))
     and not exists (select 1 from public.checklist_done x where x.task_id = t.id and x.day = d and x.photo_path is not null) then
    perform public.bad_input('photo_required');
  end if;
  insert into public.checklist_done (task_id, day, done_by, photo_path, note, client_id)
  values (t.id, d, s.id, photo, nullif(left(trim(coalesce(p->>'note', '')), 200), ''), nullif(p->>'client_id', '')::uuid)
  on conflict (task_id, day) do update set photo_path = coalesce(excluded.photo_path, public.checklist_done.photo_path),
    note = coalesce(excluded.note, public.checklist_done.note);
  return jsonb_build_object('task_id', t.id, 'name', t.name, 'done', true);
end $$;

-- ---------- Today actions ----------
create or replace function public.mark_called(p_member uuid, p_called boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; today date;
begin
  s := public.require_staff();
  if p_member is null or not public.can_see_member(p_member) then perform public.forbid(); end if;
  today := public.gym_today(s.gym_id);
  if p_called then insert into public.member_calls (staff_id, member_id, day) values (s.id, p_member, today) on conflict do nothing;
  else delete from public.member_calls where staff_id = s.id and member_id = p_member and day = today; end if;
end $$;

create or replace function public.pt_mark(p_session uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  if p_status not in ('scheduled','done','missed') then perform public.bad_input('bad_status'); end if;
  update public.pt_sessions set status = p_status where id = p_session and gym_id = s.gym_id and (trainer_id = s.id or s.role in ('owner','manager'));
  if not found then perform public.forbid(); end if;
end $$;

-- ---------- Members ----------
create or replace function public.trainer_members(p_filter text default 'assigned', p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; q text; digits text; today date;
begin
  s := public.require_staff();
  if coalesce(p_filter, '') not in ('pt','assigned','all','attention') then perform public.bad_input('unknown_filter'); end if;
  today := public.gym_today(s.gym_id);
  q := nullif(trim(p_q), '');
  digits := regexp_replace(coalesce(q, ''), '\D', '', 'g');
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select jsonb_agg(public.trainer_member_row(m, s) order by m.name) from (
    select m.* from public.members m join public.member_status_v st on st.member_id = m.id
    where m.gym_id = s.gym_id and public.can_see_member(m.id)
      and (q is null or m.name ilike '%' || q || '%' or m.member_no ilike '%' || q || '%' or (length(digits) >= 3 and m.phone like '%' || digits || '%'))
      and case p_filter
            when 'assigned' then m.trainer_id = s.id
            when 'pt' then exists (select 1 from public.pt_sessions p where p.member_id = m.id and p.trainer_id = s.id
                                   and p.starts_at between now() - interval '30 days' and now() + interval '30 days')
            when 'attention' then st.status in ('expiring','in_grace','fee_due')
                                  or (st.last_visit_at is not null and st.last_visit_at < now() - interval '7 days' and st.status not in ('inactive','frozen'))
            else true end
    order by m.name limit 200) m), '[]');
end $$;

create or replace function public.trainer_member(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; m public.members; today date; tz text;
begin
  s := public.require_staff();
  select * into m from public.members where id = p_member and gym_id = s.gym_id;
  if m.id is null or not public.can_see_member(m.id) then perform public.forbid(); end if;
  today := public.gym_today(m.gym_id);
  select timezone into tz from public.gyms where id = m.gym_id;
  return public.trainer_member_row(m, s) || jsonb_build_object(
    'dob', m.dob, 'gender', m.gender, 'height_cm', m.height_cm, 'weight_kg', m.weight_kg, 'goal', m.goal, 'level', m.level,
    'health_notes', to_jsonb(m.health_notes), 'emergency_contact', m.emergency_contact, 'preferred_time', m.preferred_time,
    'visits_30d', (select count(*) from public.checkins c where c.member_id = m.id and c.day > today - 30),
    'attendance', coalesce((select jsonb_agg(c.day order by c.day) from public.checkins c where c.member_id = m.id and c.day > today - 30), '[]'),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'kg', b.weight_kg) order by b.day) from (
        select * from public.body_metrics b0 where b0.member_id = m.id and b0.weight_kg is not null order by b0.day desc limit 12) b), '[]'),
    'workout', public.member_plan_json(public.my_plan_id(m.id, 'trainer')),
    'diet', public.member_diet_json(public.my_diet_id(m.id, 'trainer')),
    'can', jsonb_build_object('workouts', public.has_perm(m.gym_id, 'workouts'), 'collect', public.has_perm_in_branch(m.branch_id, 'collect'),
                              'codes', public.can_give_codes(m.branch_id)));
end $$;

-- ---------- Plans ----------
create or replace function public.trainer_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'workouts') then perform public.forbid(); end if;
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'no', m.member_no, 'name', m.name,
        'workout', (select jsonb_build_object('name', w.name, 'updated_at', w.updated_at) from public.workout_plans w where w.id = public.my_plan_id(m.id, 'trainer')),
        'diet', (select jsonb_build_object('name', d.name, 'updated_at', d.updated_at) from public.diet_plans d where d.id = public.my_diet_id(m.id, 'trainer')))
        order by m.name) from public.members m where m.trainer_id = s.id), '[]'),
    'templates', coalesce((select jsonb_agg(public.member_plan_json(w.id) order by w.name)
        from public.workout_plans w where w.gym_id = s.gym_id and w.member_id is null and w.active), '[]'));
end $$;

-- A member's current plans, for the builder. Members the trainer can see.
create or replace function public.trainer_exercises(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; pat text;
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'workouts') then perform public.forbid(); end if;
  pat := '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'muscles', to_jsonb(e.muscles)) order by e.name)
    from public.exercises e where (e.gym_id is null or e.gym_id = s.gym_id) and e.name ilike pat), '[]');
end $$;

create or replace function public.trainer_plan_for(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; m public.members;
begin
  s := public.require_staff();
  select * into m from public.members where id = p_member and gym_id = s.gym_id;
  if m.id is null or not public.has_perm(s.gym_id, 'workouts') or not public.can_see_member(m.id) then perform public.forbid(); end if;
  return jsonb_build_object('member', jsonb_build_object('id', m.id, 'name', m.name, 'no', m.member_no, 'goal', m.goal,
      'health_notes', to_jsonb(m.health_notes)),
    'workout', public.member_plan_json(public.my_plan_id(m.id, 'trainer')),
    'diet', public.member_diet_json(public.my_diet_id(m.id, 'trainer')));
end $$;

-- Save and send a member's workout plan. p: {member_id, name, goal?, notes?, days:[{name, items:[{exercise_id?, name, sets, reps, rest_sec?, note?}]}]}
create or replace function public.save_trainer_workout(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; m public.members; pid uuid; nm text := left(trim(coalesce(p->>'name', '')), 80);
begin
  s := public.require_staff();
  select * into m from public.members where id = nullif(p->>'member_id', '')::uuid and gym_id = s.gym_id;
  if m.id is null or not public.has_perm(s.gym_id, 'workouts') or not public.can_see_member(m.id) then perform public.forbid(); end if;
  if length(nm) < 2 then perform public.bad_input('plan_name'); end if;
  if jsonb_array_length(coalesce(p->'days', '[]')) = 0 then perform public.bad_input('no_days'); end if;
  pid := public.my_plan_id(m.id, 'trainer');
  if pid is null then
    insert into public.workout_plans (gym_id, member_id, author, created_by_staff, name, goal, notes)
    values (m.gym_id, m.id, 'trainer', s.id, nm, nullif(trim(coalesce(p->>'goal', '')), ''), nullif(trim(coalesce(p->>'notes', '')), '')) returning id into pid;
  else
    update public.workout_plans set name = nm, goal = nullif(trim(coalesce(p->>'goal', '')), ''), notes = nullif(trim(coalesce(p->>'notes', '')), ''),
      created_by_staff = s.id, updated_at = now() where id = pid;
  end if;
  perform public.write_plan_days(pid, m.gym_id, p->'days');
  perform public.notify(m.user_id, m.gym_id, 'member', 'trainer', 'New plan from ' || s.name, nm, '/m/plan/');
  perform public.log_activity(m.gym_id, 'plan.sent', 'workout_plan', pid, jsonb_build_object('member_id', m.id));
  return jsonb_build_object('plan_id', pid);
end $$;

-- Save and send a member's diet. p: {member_id, name, kcal_target?, notes?, meals:{breakfast:[…], lunch, snack, dinner}}
create or replace function public.save_trainer_diet(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; m public.members; pid uuid; nm text := left(trim(coalesce(p->>'name', '')), 80); meal text; kcal int := nullif(p->>'kcal_target', '')::int;
begin
  s := public.require_staff();
  select * into m from public.members where id = nullif(p->>'member_id', '')::uuid and gym_id = s.gym_id;
  if m.id is null or not public.has_perm(s.gym_id, 'workouts') or not public.can_see_member(m.id) then perform public.forbid(); end if;
  if length(nm) < 2 then perform public.bad_input('plan_name'); end if;
  if kcal is not null and kcal not between 800 and 6000 then perform public.bad_input('bad_kcal'); end if;
  pid := public.my_diet_id(m.id, 'trainer');
  if pid is null then
    insert into public.diet_plans (gym_id, member_id, author, created_by_staff, name, kcal_target, notes)
    values (m.gym_id, m.id, 'trainer', s.id, nm, kcal, nullif(trim(coalesce(p->>'notes', '')), '')) returning id into pid;
  else
    update public.diet_plans set name = nm, kcal_target = kcal, notes = nullif(trim(coalesce(p->>'notes', '')), ''), created_by_staff = s.id, updated_at = now() where id = pid;
    delete from public.diet_meals where plan_id = pid;
  end if;
  foreach meal in array array['breakfast','lunch','snack','dinner'] loop
    insert into public.diet_meals (plan_id, meal, items)
    values (pid, meal, array(select left(trim(x), 60) from jsonb_array_elements_text(coalesce(p->'meals'->meal, '[]')) x where trim(x) <> '' limit 20));
  end loop;
  perform public.notify(m.user_id, m.gym_id, 'member', 'trainer', 'New diet from ' || s.name, nm, '/m/plan/');
  return jsonb_build_object('plan_id', pid);
end $$;

-- Workout templates (member_id null). p: {id?, name, goal?, days:[…]}
create or replace function public.save_template(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; pid uuid := nullif(p->>'id', '')::uuid; nm text := left(trim(coalesce(p->>'name', '')), 80);
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'workouts') then perform public.forbid(); end if;
  if length(nm) < 2 then perform public.bad_input('plan_name'); end if;
  if pid is null then
    insert into public.workout_plans (gym_id, member_id, author, created_by_staff, name, goal)
    values (s.gym_id, null, 'trainer', s.id, nm, nullif(trim(coalesce(p->>'goal', '')), '')) returning id into pid;
  else
    update public.workout_plans set name = nm, goal = nullif(trim(coalesce(p->>'goal', '')), ''), updated_at = now()
    where id = pid and gym_id = s.gym_id and member_id is null;
    if not found then perform public.forbid(); end if;
  end if;
  perform public.write_plan_days(pid, s.gym_id, p->'days');
  return jsonb_build_object('id', pid);
end $$;

create or replace function public.delete_template(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'workouts') then perform public.forbid(); end if;
  delete from public.workout_plans where id = p_id and gym_id = s.gym_id and member_id is null;
  if not found then perform public.forbid(); end if;
end $$;

-- ---------- Events ----------
create or replace function public.trainer_events() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; today date; manage boolean;
begin
  s := public.require_staff();
  today := public.gym_today(s.gym_id);
  manage := public.has_perm(s.gym_id, 'events');
  return jsonb_build_object('can_manage', manage, 'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
      from public.branches b where b.id = any(public.my_branch_ids())), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'starts_on', e.starts_on, 'ends_on', e.ends_on,
        'fee_paise', e.fee_paise, 'categories', to_jsonb(e.categories), 'description', e.description, 'published', e.published, 'branch_id', e.branch_id,
        'registrations', case when manage then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'member', mm.name, 'no', mm.member_no,
              'category', r.category, 'paid', r.paid, 'approved', r.approved) order by r.created_at)
            from public.event_registrations r join public.members mm on mm.id = r.member_id where r.event_id = e.id), '[]') else null end,
        'count', (select count(*) from public.event_registrations r where r.event_id = e.id)) order by e.starts_on)
      from public.events e where e.gym_id = s.gym_id and coalesce(e.ends_on, e.starts_on) >= today
        and (e.branch_id is null or e.branch_id = any(public.my_branch_ids())) and (e.published or manage)), '[]'));
end $$;

-- Create or edit an event. p: {id?, name, kind?, starts_on, ends_on?, fee_paise, categories[], description?, branch_id?, published}
create or replace function public.upsert_event(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; eid uuid := nullif(p->>'id', '')::uuid; b uuid := nullif(p->>'branch_id', '')::uuid;
        st date := nullif(p->>'starts_on', '')::date; en date := nullif(p->>'ends_on', '')::date; fee int := coalesce(nullif(p->>'fee_paise', '')::int, 0);
        cats text[] := array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(p->'categories', '[]')) x where trim(x) <> '' limit 12);
        nm text := left(trim(coalesce(p->>'name', '')), 80);
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'events') then perform public.forbid(); end if;
  if b is not null and not public.in_branch(b) then perform public.forbid(); end if;
  if length(nm) < 3 then perform public.bad_input('event_name'); end if;
  if st is null or (eid is null and st < public.gym_today(s.gym_id)) then perform public.bad_input('bad_date'); end if;
  if en is not null and en < st then perform public.bad_input('bad_date'); end if;
  if fee < 0 or fee > 10000000 then perform public.bad_input('bad_fee'); end if;
  if eid is null then
    insert into public.events (gym_id, branch_id, name, kind, starts_on, ends_on, fee_paise, categories, description, published, created_by)
    values (s.gym_id, b, nm, nullif(trim(coalesce(p->>'kind', '')), ''), st, en, fee, cats, nullif(left(trim(coalesce(p->>'description', '')), 1000), ''),
            coalesce((p->>'published')::boolean, false), s.id) returning id into eid;
  else
    update public.events set branch_id = b, name = nm, kind = nullif(trim(coalesce(p->>'kind', '')), ''), starts_on = st, ends_on = en, fee_paise = fee,
      categories = cats, description = nullif(left(trim(coalesce(p->>'description', '')), 1000), ''), published = coalesce((p->>'published')::boolean, published)
    where id = eid and gym_id = s.gym_id and (branch_id is null or public.in_branch(branch_id));
    if not found then perform public.forbid(); end if;
  end if;
  perform public.log_activity(s.gym_id, 'event.saved', 'event', eid, '{}');
  return eid;
end $$;

create or replace function public.set_registration(p_reg uuid, p_paid boolean, p_approved boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; r public.event_registrations; e public.events; m public.members;
begin
  s := public.require_staff();
  select * into r from public.event_registrations where id = p_reg;
  select * into e from public.events where id = r.event_id and gym_id = s.gym_id;
  if e.id is null or not public.has_perm(s.gym_id, 'events') or (e.branch_id is not null and not public.in_branch(e.branch_id)) then perform public.forbid(); end if;
  update public.event_registrations set paid = coalesce(p_paid, paid), approved = coalesce(p_approved, approved) where id = r.id;
  if coalesce(p_approved, false) and not r.approved then
    select * into m from public.members where id = r.member_id;
    perform public.notify(m.user_id, e.gym_id, 'member', 'events', 'You''re in · ' || e.name, null, '/m/events/');
  end if;
end $$;

-- ---------- Profile + leave ----------
create or replace function public.trainer_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  return jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'email', s.email, 'role', s.role,
    'certifications', s.certifications, 'specialities', s.specialities, 'languages', s.languages, 'bio', s.bio,
    'taking_clients', s.taking_clients, 'notify', s.notify, 'theme', s.theme,
    'branches', coalesce((select jsonb_agg(b.name order by b.name) from public.branches b where b.id = any(public.my_branch_ids())), '[]'),
    'covers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name) from public.staff x
        where x.gym_id = s.gym_id and x.id <> s.id and x.status = 'active' and x.role = 'trainer'), '[]'),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'from', a.payload->>'from', 'to', a.payload->>'to', 'reason', a.payload->>'reason',
        'cover', (select x.name from public.staff x where x.id = (a.payload->>'cover_staff_id')::uuid), 'status', a.status, 'note', a.decision_note)
        order by a.created_at desc) from public.approvals a where a.staff_id = s.id and a.kind = 'leave'), '[]'));
end $$;

create or replace function public.request_leave(p_from date, p_to date, p_reason text, p_cover uuid default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; aid uuid; cover text;
begin
  s := public.require_staff();
  if p_from is null or p_to is null or p_from < public.gym_today(s.gym_id) or p_to < p_from or p_to - p_from > 60 then perform public.bad_input('bad_dates'); end if;
  if p_cover is not null then
    select x.name into cover from public.staff x where x.id = p_cover and x.gym_id = s.gym_id and x.status = 'active' and x.id <> s.id;
    if cover is null then perform public.bad_input('bad_cover'); end if;
  end if;
  if exists (select 1 from public.approvals a where a.staff_id = s.id and a.kind = 'leave' and a.status = 'open'
             and (a.payload->>'from')::date <= p_to and (a.payload->>'to')::date >= p_from) then
    raise exception 'already_requested';
  end if;
  insert into public.approvals (gym_id, branch_id, kind, staff_id, payload)
  values (s.gym_id, null, 'leave', s.id, jsonb_build_object('from', p_from, 'to', p_to, 'reason', nullif(left(trim(coalesce(p_reason, '')), 200), ''), 'cover_staff_id', p_cover))
  returning id into aid;
  perform public.notify_staff(s.gym_id, 'staff', null, 'approvals', 'Leave request · ' || s.name,
    to_char(p_from, 'DD Mon') || ' – ' || to_char(p_to, 'DD Mon') || coalesce(' · cover: ' || cover, ''), '/admin/approvals/');
  return aid;
end $$;

-- ---------- Staff inbox ----------
create or replace function public.staff_inbox(p_category text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'category', n.category, 'title', n.title, 'body', n.body, 'link', n.link,
            'created_at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc)
    from (select * from public.notifications n0 where n0.user_id = s.user_id and n0.app = 'trainer'
            and (p_category is null or n0.category = p_category) order by n0.created_at desc limit 100) n), '[]');
end $$;

create or replace function public.mark_staff_inbox_read(p_id uuid default null) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; n int;
begin
  s := public.require_staff();
  update public.notifications set read_at = now()
   where user_id = s.user_id and app = 'trainer' and read_at is null and (p_id is null or id = p_id);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Issues (housekeeping and trainers) ----------
create or replace function public.staff_issues() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'area', i.area, 'text', i.text, 'status', i.status, 'created_at', i.created_at,
            'branch', (select b.name from public.branches b where b.id = i.branch_id), 'mine', i.assigned_to = s.id,
            'reported_by', coalesce((select x.name from public.staff x where x.id = i.reported_by_staff), 'A member')) order by (i.assigned_to = s.id) desc, i.created_at desc)
    from public.issues i where i.gym_id = s.gym_id and i.status <> 'fixed' and (i.assigned_to = s.id or i.branch_id = any(public.my_branch_ids()))), '[]');
end $$;

create or replace function public.staff_report_issue(p_branch uuid, p_area text, p_text text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; iid uuid;
begin
  s := public.require_staff();
  if p_branch is null or not public.in_branch(p_branch) then perform public.forbid(); end if;
  if p_area not in ('equipment', 'cleanliness', 'staff', 'other') then perform public.bad_input('bad_area'); end if;
  if length(trim(coalesce(p_text, ''))) < 3 then perform public.bad_input('text_required'); end if;
  insert into public.issues (gym_id, branch_id, reported_by_staff, area, text) values (s.gym_id, p_branch, s.id, p_area, left(trim(p_text), 500)) returning id into iid;
  perform public.notify_desk(s.gym_id, p_branch, 'feedback', 'New issue · ' || initcap(p_area), left(trim(p_text), 120), '/admin/feedback/');
  return iid;
end $$;

create or replace function public.staff_fix_issue(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; i public.issues;
begin
  s := public.require_staff();
  select * into i from public.issues where id = p_id and gym_id = s.gym_id;
  if i.id is null or not (i.assigned_to = s.id or (public.is_desk_staff(s.gym_id) and (i.branch_id is null or public.in_branch(i.branch_id)))) then perform public.forbid(); end if;
  update public.issues set status = 'fixed', fixed_at = now() where id = i.id;
  if i.member_id is not null then
    perform public.notify((select user_id from public.members where id = i.member_id), i.gym_id, 'member', 'gym', 'Fixed: ' || left(i.text, 60), 'Thanks for telling us.', '/m/feedback/');
  end if;
end $$;

-- QR proof means standing at the sticker: staff can read tasks but not their sticker tokens.
revoke select on public.checklist_tasks from authenticated, anon;
grant select (id, gym_id, branch_id, name, slot, assignee_role, assignee_staff, proof, active, sort, created_at) on public.checklist_tasks to authenticated;
