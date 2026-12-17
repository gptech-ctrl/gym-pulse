-- §7.10 Helper functions. security definer + empty search_path: every name is schema-qualified.

create or replace function public.normalize_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := right(d, 10);
  elsif length(d) = 11 and left(d, 1) = '0' then d := right(d, 10);
  end if;
  if length(d) <> 10 or left(d, 1) not in ('6','7','8','9') then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  return '+91' || d;
end $$;

create or replace function public.gym_today(g uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone gy.timezone)::date from public.gyms gy where gy.id = g
$$;

create or replace function public.my_staff_id(g uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active'
$$;

create or replace function public.my_staff_role(g uuid) returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select s.role from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active'
$$;

create or replace function public.is_owner(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active' and s.role = 'owner')
$$;

create or replace function public.is_staff(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active')
$$;

create or replace function public.has_perm(g uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active'
      and (s.role = 'owner' or p = any(s.permissions))
  )
$$;

-- Owner of the branch's gym, or active staff assigned to the branch.
create or replace function public.in_branch(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.branches br join public.staff s on s.gym_id = br.gym_id
    where br.id = b and s.user_id = (select auth.uid()) and s.status = 'active'
      and (s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b))
  )
$$;

create or replace function public.has_perm_in_branch(b uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.in_branch(b) and public.has_perm((select br.gym_id from public.branches br where br.id = b), p)
$$;

create or replace function public.my_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m where m.user_id = (select auth.uid())
$$;

create or replace function public.my_member_gym() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.gym_id from public.members m where m.user_id = (select auth.uid())
$$;

-- Gyms the caller belongs to (as active staff or as a member).
create or replace function public.my_gym_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.gym_id from public.staff s where s.user_id = (select auth.uid()) and s.status = 'active'
  union select m.gym_id from public.members m where m.user_id = (select auth.uid())
$$;

-- The assigned trainer of a member (for trainer access to "assigned" members).
create or replace function public.is_my_member(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members mm join public.staff s on s.id = mm.trainer_id
    where mm.id = m and s.gym_id = mm.gym_id and s.user_id = (select auth.uid()) and s.status = 'active'
  )
$$;

-- Staff who may see a member: members permission in the member's branch, or assigned trainer.
create or replace function public.can_see_member(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members mm where mm.id = m and public.has_perm_in_branch(mm.branch_id, 'members'))
      or public.is_my_member(m)
$$;

create or replace function public.next_number(g uuid, k text) returns bigint
language sql volatile security definer set search_path = '' as $$
  insert into public.counters as c (gym_id, key, value) values (g, k, 1)
  on conflict (gym_id, key) do update set value = c.value + 1
  returning value
$$;

create or replace function public.actor_label(g uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.name || ' (' || replace(s.role::text, '_', ' ') || ')' from public.staff s where s.gym_id = g and s.user_id = (select auth.uid())),
    (select m.name || ' (member)' from public.members m where m.gym_id = g and m.user_id = (select auth.uid())),
    'system')
$$;

create or replace function public.log_activity(g uuid, action text, entity text, id uuid, details jsonb default '{}') returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details)
  values (g, (select auth.uid()), public.actor_label(g), action, entity, id, coalesce(details, '{}'))
$$;

-- Closed = weekly off, or a full-day holiday for the gym or this branch.
create or replace function public.is_closed_day(g uuid, b uuid, d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gyms gy where gy.id = g and extract(dow from d)::int = any(gy.weekly_off))
      or exists (select 1 from public.holidays h where h.gym_id = g and h.day = d and not h.half_day and (h.branch_id is null or h.branch_id = b))
$$;

-- In-app inbox row (push is sent by the send-push function from a DB webhook).
create or replace function public.notify(uid uuid, g uuid, app public.app_kind, category text, title text, body text default null, link text default null) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (gym_id, user_id, app, category, title, body, link)
  select g, uid, app, category, title, body, link where uid is not null
$$;

-- Notify every active staff member of the gym who holds a permission (optionally limited to a branch).
create or replace function public.notify_staff(g uuid, perm text, b uuid, category text, title text, body text default null, link text default null) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (gym_id, user_id, app, category, title, body, link)
  select g, s.user_id,
         (case when s.role in ('owner','manager','front_desk') then 'admin' else 'trainer' end)::public.app_kind,
         category, title, body, link
  from public.staff s
  where s.gym_id = g and s.status = 'active' and s.user_id is not null
    and (s.role = 'owner' or perm = any(s.permissions))
    and (b is null or s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b))
$$;

-- Lock helpers down: callable by signed-in users (used inside RLS), never by anon except where noted.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
