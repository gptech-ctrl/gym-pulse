-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2.4, §2.8): gym status enforced in the database.
--   disabled  → nobody from the gym can sign in or read anything (the gym admin may sign in to see the paused page,
--               the subscription, invoices and Help);
--   read_only → the gym admin's business data can be viewed and exported but not changed; members and trainers keep
--               working day to day (check-ins, workouts, PT, feedback), as the spec's status table says.
-- Enforcement is central: the permission helpers every policy and RPC goes through know the status, and a write
-- guard trigger on the gym tables refuses writes whatever path they take. A read-only support view (HQ) reads like
-- the gym admin and can never write.

create or replace function public.gym_is_usable(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select gy.status_v2 <> 'disabled' from public.gyms gy where gy.id = g), false)
$$;
create or replace function public.gym_is_writable(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select gy.status_v2 not in ('read_only', 'disabled') from public.gyms gy where gy.id = g), false)
$$;

-- The gym the caller is viewing as GymPulse support (an HQ admin with a live support session), or null.
create or replace function public.support_gym() returns uuid
language sql stable security definer set search_path = '' as $$
  select ss.gym_id from public.hq_support_sessions ss
  where ss.admin_id = (select auth.uid()) and ss.ended_at is null and ss.expires_at > now()
    and public.hq_can('support')
  order by ss.started_at desc limit 1
$$;

-- The gym admin, whatever the gym's status (for the paused page: subscription, invoices, Help).
create or replace function public.is_gym_admin(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active' and s.role = 'owner')
$$;

-- ---------- Permission helpers (same signatures, now status- and support-aware) ----------
-- plpgsql, not SQL: these run once per row inside policies, and plpgsql keeps its query plans between calls where a
-- security-definer SQL function is planned again every time (measured: the members list as gym admin went from
-- 69 ms to 19 ms). The support check runs only when the gym path fails, and only for aal2 sessions.
create or replace function public.support_here(g uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select auth.jwt()) ->> 'aal' = 'aal2' and coalesce(public.support_gym() = g, false);
end $$;

create or replace function public.my_staff_id(g uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare r uuid;
begin
  select s.id into r from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
  where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active';
  if r is not null or not public.support_here(g) then return r; end if;
  -- Support view: stands in for the gym's first gym admin so the portal's reads work; the guard refuses writes.
  select s.id into r from public.staff s where s.gym_id = g and s.role = 'owner' and s.status = 'active' order by s.created_at, s.id limit 1;
  return r;
end $$;

create or replace function public.my_staff_role(g uuid) returns public.staff_role
language plpgsql stable security definer set search_path = '' as $$
declare r public.staff_role;
begin
  select s.role into r from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
  where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active';
  if r is null and public.support_here(g) then r := 'owner'; end if;
  return r;
end $$;

create or replace function public.is_owner(g uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
             where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active' and s.role = 'owner') then return true; end if;
  return public.support_here(g);
end $$;

create or replace function public.is_staff(g uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
             where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active') then return true; end if;
  return public.support_here(g);
end $$;

create or replace function public.has_perm(g uuid, p text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
             where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active'
               and (s.role = 'owner' or p = any(s.permissions))) then return true; end if;
  return public.support_here(g);
end $$;

-- Gym admin of the branch's gym, or active staff assigned to the branch.
create or replace function public.in_branch(b uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.branches br join public.staff s on s.gym_id = br.gym_id join public.gyms gu on gu.id = br.gym_id and gu.status_v2 <> 'disabled'
    where br.id = b and s.user_id = (select auth.uid()) and s.status = 'active'
      and (s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b))) then return true; end if;
  return (select auth.jwt()) ->> 'aal' = 'aal2' and exists (select 1 from public.branches br where br.id = b and br.gym_id = public.support_gym());
end $$;

create or replace function public.has_perm_in_branch(b uuid, p text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return public.in_branch(b) and public.has_perm((select br.gym_id from public.branches br where br.id = b), p);
end $$;

create or replace function public.my_member_id() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare r uuid;
begin
  select m.id into r from public.members m join public.gyms gu on gu.id = m.gym_id and gu.status_v2 <> 'disabled' where m.user_id = (select auth.uid());
  return r;
end $$;

create or replace function public.my_member_gym() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare r uuid;
begin
  select m.gym_id into r from public.members m join public.gyms gu on gu.id = m.gym_id and gu.status_v2 <> 'disabled' where m.user_id = (select auth.uid());
  return r;
end $$;

-- Gyms the caller belongs to (as active staff or as a member), plus a gym they view as support.
create or replace function public.my_gym_ids() returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select s.gym_id from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
    where s.user_id = (select auth.uid()) and s.status = 'active'
    union select m.gym_id from public.members m join public.gyms gu on gu.id = m.gym_id and gu.status_v2 <> 'disabled'
    where m.user_id = (select auth.uid());
  if (select auth.jwt()) ->> 'aal' = 'aal2' and public.support_gym() is not null then return next public.support_gym(); end if;
end $$;

create or replace function public.is_my_member(m uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from public.members mm join public.staff s on s.id = mm.trainer_id join public.gyms gu on gu.id = mm.gym_id and gu.status_v2 <> 'disabled'
    where mm.id = m and s.gym_id = mm.gym_id and s.user_id = (select auth.uid()) and s.status = 'active');
end $$;

create or replace function public.can_see_member(m uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from public.members mm where mm.id = m and public.has_perm_in_branch(mm.branch_id, 'members'))
      or public.is_my_member(m);
end $$;

create or replace function public.my_staff_gym() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare r uuid;
begin
  select s.gym_id into r from public.staff s join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
  where s.user_id = (select auth.uid()) and s.status = 'active';
  if r is null and (select auth.jwt()) ->> 'aal' = 'aal2' then r := public.support_gym(); end if;
  return r;
end $$;

create or replace function public.my_branch_ids() returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
declare r uuid[];
begin
  select array_agg(b.id order by b.name) into r
  from public.staff s join public.branches b on b.gym_id = s.gym_id and b.active join public.gyms gu on gu.id = s.gym_id and gu.status_v2 <> 'disabled'
  where s.user_id = (select auth.uid()) and s.status = 'active'
    and (s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b.id));
  if r is null and (select auth.jwt()) ->> 'aal' = 'aal2' then
    select array_agg(b.id order by b.name) into r from public.branches b where b.gym_id = public.support_gym() and b.active;
  end if;
  return coalesce(r, '{}');
end $$;

-- ---------- Access for sign-in and the app shells ----------
create or replace function public.gym_access(g uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when gy.status_v2 = 'disabled' then 'paused' else 'ok' end from public.gyms gy where gy.id = g
$$;

create or replace function public.auth_staff_access(p_staff uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when s.role = 'owner' or public.gym_access(s.gym_id) = 'ok' then null else public.gym_access(s.gym_id) end
  from public.staff s where s.id = p_staff
$$;

create or replace function public.get_gym_public(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', g.slug, 'name', g.name, 'short_name', g.short_name, 'tagline', g.tagline, 'logo_path', g.logo_path,
    'member_color', g.member_color, 'trainer_color', g.trainer_color, 'member_theme', g.member_theme, 'trainer_theme', g.trainer_theme,
    'weekly_off', to_jsonb(g.weekly_off), 'devices_per_code', g.devices_per_code, 'timezone', g.timezone, 'status', g.status,
    'phone', g.phone, 'whatsapp', g.whatsapp,
    'access', public.gym_access(g.id),
    'gym_status', g.status_v2,
    'support_phone', (select ps.support_phone from public.platform_settings ps where ps.id = 1))
  from public.gyms g where g.slug = lower(p_slug)
$$;

-- The caller's live session for an app: adds the gym's status, read-only flag, subscription dates and support view.
create or replace function public.my_app_session(p_app text, p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid; gy public.gyms; sub public.gym_subscriptions; m public.members; s public.staff; all_perms text[] := array[
  'members','collect','codes','checkin','workouts','checklists','leads','announce','events','reports','expenses','staff','settings'];
  my_branches uuid[]; status_part jsonb;
begin
  select * into gy from public.gyms where slug = lower(p_slug);
  g := gy.id;
  if g is null or auth.uid() is null then return null; end if;
  select * into sub from public.gym_subscriptions where gym_id = g;
  status_part := jsonb_build_object(
    'paused', gy.status_v2 = 'disabled', 'pending', false,
    'gym_status', gy.status_v2, 'read_only', not public.gym_is_writable(g),
    'trial_ends_on', sub.trial_ends_on, 'paid_till', sub.paid_till, 'next_invoice_on', sub.next_invoice_on,
    'support_phone', (select ps.support_phone from public.platform_settings ps where ps.id = 1));

  if p_app = 'member' then
    select * into m from public.members where gym_id = g and user_id = auth.uid();
    if m.id is null then return null; end if;
    return jsonb_build_object('kind', 'member', 'member_id', m.id, 'name', m.name, 'first_time', m.onboarded_at is null) || status_part;
  end if;

  -- GymPulse support viewing this gym: reads like the gym admin.
  if p_app = 'admin' and public.support_gym() = g then
    return jsonb_build_object(
      'kind', 'staff', 'staff_id', null, 'name', 'GymPulse support', 'role', 'owner', 'must_change_password', false,
      'perms', to_jsonb(all_perms), 'support', true,
      'support_expires_at', (select max(ss.expires_at) from public.hq_support_sessions ss where ss.admin_id = auth.uid() and ss.gym_id = g and ss.ended_at is null),
      'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                            from public.branches b where b.gym_id = g and b.active), '[]'),
      'counts', jsonb_build_object('approvals', 0, 'feedback', 0)) || status_part || jsonb_build_object('read_only', true);
  end if;

  select * into s from public.staff where gym_id = g and user_id = auth.uid();
  if s.id is null or s.status = 'disabled' then return null; end if;
  my_branches := case when s.role = 'owner'
    then array(select id from public.branches where gym_id = g and active order by name)
    else array(select sb.branch_id from public.staff_branches sb join public.branches b on b.id = sb.branch_id
               where sb.staff_id = s.id and b.active order by b.name) end;
  return jsonb_build_object(
    'kind', 'staff', 'staff_id', s.id, 'name', s.name, 'role', s.role, 'must_change_password', s.must_change_password,
    'perms', to_jsonb(case when s.role = 'owner' then all_perms else s.permissions end),
    'support', false,
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                          from public.branches b where b.id = any(my_branches)), '[]'),
    'counts', jsonb_build_object(
      'approvals', (select count(*) from public.approvals a where a.gym_id = g and a.status = 'open'
                    and (s.role = 'owner' or a.branch_id is null or a.branch_id = any(my_branches))),
      'feedback', (select count(*) from public.issues i where i.gym_id = g and i.status = 'open'
                   and (s.role = 'owner' or i.branch_id is null or i.branch_id = any(my_branches))))) || status_part;
end $$;

-- ---------- The write guard ----------
-- tg_argv[0]: 'business' (refused when read-only or disabled) or 'activity' (refused when disabled);
-- tg_argv[1]: how to find the gym: gym | member | staff | diet_plan | workout_plan | workout_day | task | event | self.
-- Skipped for jobs and HQ functions (system_mode) and for writes with no signed-in caller or secret key (migrations,
-- cron, the database owner).
create or replace function public.guard_gym_writable() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  claims text := nullif(current_setting('request.jwt.claims', true), '');
  g uuid; st public.gym_status;
begin
  if current_setting('gp.system', true) = '1' or claims is null then return coalesce(new, old); end if;
  g := case tg_argv[1]
    when 'gym' then (r ->> 'gym_id')::uuid
    when 'self' then (r ->> 'id')::uuid
    when 'member' then (select m.gym_id from public.members m where m.id = (r ->> 'member_id')::uuid)
    when 'staff' then (select s.gym_id from public.staff s where s.id = (r ->> 'staff_id')::uuid)
    when 'diet_plan' then (select p.gym_id from public.diet_plans p where p.id = (r ->> 'plan_id')::uuid)
    when 'workout_plan' then (select p.gym_id from public.workout_plans p where p.id = (r ->> 'plan_id')::uuid)
    when 'workout_day' then (select p.gym_id from public.workout_days d join public.workout_plans p on p.id = d.plan_id where d.id = (r ->> 'day_id')::uuid)
    when 'task' then (select t.gym_id from public.checklist_tasks t where t.id = (r ->> 'task_id')::uuid)
    when 'event' then (select e.gym_id from public.events e where e.id = (r ->> 'event_id')::uuid)
  end;
  if g is null then return coalesce(new, old); end if;

  if (select auth.jwt()) ->> 'aal' = 'aal2' and public.support_gym() is not null then
    raise exception 'support_read_only' using errcode = '22023';
  end if;
  select gy.status_v2 into st from public.gyms gy where gy.id = g;
  if st = 'disabled' then raise exception 'gym_disabled' using errcode = '22023'; end if;
  if st = 'read_only' and tg_argv[0] = 'business' then
    -- People keep their own profile up to date; sign-in marks codes used.
    if tg_op = 'UPDATE' and tg_table_name in ('members', 'staff') and (r ->> 'user_id')::uuid = (select auth.uid()) then return new; end if;
    if tg_op = 'UPDATE' and tg_table_name = 'member_codes' then return new; end if;
    raise exception 'gym_read_only' using errcode = '22023';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    -- business data: the gym admin's records
    ('members', 'business', 'gym'), ('memberships', 'business', 'gym'), ('payments', 'business', 'gym'),
    ('plans', 'business', 'gym'), ('offers', 'business', 'gym'), ('branches', 'business', 'gym'),
    ('staff', 'business', 'gym'), ('staff_branches', 'business', 'staff'), ('staff_shifts', 'business', 'staff'),
    ('member_codes', 'business', 'gym'), ('expenses', 'business', 'gym'), ('id_formats', 'business', 'gym'),
    ('issued_ids', 'business', 'gym'), ('leads', 'business', 'gym'), ('events', 'business', 'gym'),
    ('announcements', 'business', 'gym'), ('holidays', 'business', 'gym'), ('checklist_tasks', 'business', 'gym'),
    ('trainer_hours', 'business', 'gym'), ('report_schedules', 'business', 'gym'),
    -- day-to-day activity: members and trainers keep working when read-only
    ('checkins', 'activity', 'gym'), ('approvals', 'activity', 'gym'), ('pt_sessions', 'activity', 'gym'),
    ('ratings', 'activity', 'gym'), ('issues', 'activity', 'gym'), ('code_requests', 'activity', 'gym'),
    ('member_calls', 'activity', 'member'), ('workout_plans', 'activity', 'gym'), ('workout_days', 'activity', 'workout_plan'),
    ('workout_items', 'activity', 'workout_day'), ('diet_plans', 'activity', 'gym'), ('diet_meals', 'activity', 'diet_plan'),
    ('workout_logs', 'activity', 'member'), ('meal_logs', 'activity', 'member'), ('water_logs', 'activity', 'member'),
    ('body_metrics', 'activity', 'member'), ('checklist_done', 'activity', 'task'), ('event_registrations', 'activity', 'event')
  ) v(tbl, kind, how)
  loop
    if exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = t.tbl
               and (t.how <> 'gym' or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'gym_id'))) then
      execute format('create trigger guard_gym_writable before insert or update or delete on public.%I for each row execute function public.guard_gym_writable(%L, %L)',
                     t.tbl, t.kind, t.how);
    else
      raise exception 'guard: table % has no way to find its gym', t.tbl;
    end if;
  end loop;
end $$;
-- The gym row itself: settings changes by the gym admin.
create trigger guard_gym_writable before update on public.gyms
  for each row execute function public.guard_gym_writable('business', 'self');

-- A member's own row is unreadable while the gym is disabled.
drop policy members_read on public.members;
create policy members_read on public.members for select to authenticated
  using ((user_id = (select auth.uid()) and public.gym_is_usable(gym_id)) or public.can_see_member(id));

-- ---------- Platform rows the gym admin reads even when the gym is disabled ----------
drop policy subs_read on public.gym_subscriptions;
create policy subs_read on public.gym_subscriptions for select to authenticated using (public.is_gym_admin(gym_id) or public.hq_can('gyms.view') or public.support_gym() = gym_id);
drop policy invoices_read on public.platform_invoices;
create policy invoices_read on public.platform_invoices for select to authenticated using (public.is_gym_admin(gym_id) or public.hq_can('gyms.view'));
drop policy payments_read on public.platform_payments;
create policy payments_read on public.platform_payments for select to authenticated using (public.is_gym_admin(gym_id) or public.hq_can('gyms.view'));
drop policy tickets_read on public.support_tickets;
create policy tickets_read on public.support_tickets for select to authenticated using (public.is_gym_admin(gym_id) or public.hq_can('support'));
drop policy ticket_messages_read on public.support_messages;
create policy ticket_messages_read on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and (public.is_gym_admin(t.gym_id) or public.hq_can('support'))));

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('guard_gym_writable', 'gym_is_writable', 'gym_is_usable', 'support_gym', 'support_here', 'is_gym_admin')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
-- Predicates used inside policies.
grant execute on function public.gym_is_usable(uuid), public.gym_is_writable(uuid), public.support_gym(), public.support_here(uuid), public.is_gym_admin(uuid) to authenticated;
