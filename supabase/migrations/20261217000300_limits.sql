-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2.5): plan limits and feature switches, refused on the server.
-- Like the write guard, these are triggers on the tables, so every path (RPC, Edge Function) is covered.
-- Limits: the plan's, raised by the gym's limit_overrides (existing gyms keep at least what they use).
-- Features: the plan's, overridden per gym by feature_overrides.

create or replace function public.gym_limit(g uuid, kind text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare p public.platform_plans; gy public.gyms; base int;
begin
  select * into gy from public.gyms where id = g;
  select pp.* into p from public.gym_subscriptions s join public.platform_plans pp on pp.id = s.plan_id where s.gym_id = g;
  base := case kind when 'members' then p.max_members when 'branches' then p.max_branches when 'staff' then p.max_staff end;
  if kind = 'branches' and not public.gym_feature(g, 'multi_branch') then base := least(coalesce(base, 1), 1); end if;
  return greatest(coalesce(base, 0), coalesce((gy.limit_overrides ->> kind)::int, 0));
end $$;

create or replace function public.gym_feature(g uuid, key text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare o jsonb; f jsonb;
begin
  select gy.feature_overrides into o from public.gyms gy where gy.id = g;
  select pp.features into f from public.gym_subscriptions s join public.platform_plans pp on pp.id = s.plan_id where s.gym_id = g;
  return coalesce((o ->> key)::boolean, (f ->> key)::boolean, false);
end $$;

create or replace function public.gym_features(g uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(k, public.gym_feature(g, k))
  from unnest(array['events', 'diet', 'leads', 'multi_branch', 'scheduled_reports']) k
$$;

-- For the apps' menus: features of the caller's gym (any member or staff of it, or support).
create or replace function public.my_gym_features(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid;
begin
  select id into g from public.gyms where slug = lower(p_slug);
  if g is null or not (g in (select public.my_gym_ids()) or public.is_gym_admin(g)) then return null; end if;
  return public.gym_features(g);
end $$;

create or replace function public.gym_usage(g uuid, kind text) returns int
language sql stable security definer set search_path = '' as $$
  select case kind
    when 'members' then (select count(*) from public.members m where m.gym_id = g)
    when 'branches' then (select count(*) from public.branches b where b.gym_id = g)
    when 'staff' then (select count(*) from public.staff s where s.gym_id = g and s.status <> 'disabled') end::int
$$;

-- tg_argv[0]: 'limit' or 'feature'; tg_argv[1]: limit kind (members|branches|staff) or feature key.
create or replace function public.guard_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g uuid; lim int;
begin
  if current_setting('gp.system', true) = '1' or nullif(current_setting('request.jwt.claims', true), '') is null then return new; end if;
  g := (to_jsonb(new) ->> 'gym_id')::uuid;
  if g is null then return new; end if;
  if tg_argv[0] = 'feature' then
    if not public.gym_feature(g, tg_argv[1]) then raise exception 'feature_off:%', tg_argv[1] using errcode = '22023'; end if;
    return new;
  end if;
  -- limits: count new rows only (and staff coming back from disabled)
  if tg_table_name = 'staff' then
    if to_jsonb(new) ->> 'status' = 'disabled' then return new; end if;
    if tg_op = 'UPDATE' and to_jsonb(old) ->> 'status' <> 'disabled' then return new; end if;
  elsif tg_op = 'UPDATE' then
    return new;
  end if;
  lim := public.gym_limit(g, tg_argv[1]);
  if public.gym_usage(g, tg_argv[1]) >= lim then
    raise exception 'plan_limit:%:%', tg_argv[1], lim using errcode = '22023';
  end if;
  return new;
end $$;

create trigger guard_plan_members before insert on public.members for each row execute function public.guard_plan('limit', 'members');
create trigger guard_plan_branches before insert on public.branches for each row execute function public.guard_plan('limit', 'branches');
create trigger guard_plan_staff before insert or update of status on public.staff for each row execute function public.guard_plan('limit', 'staff');
create trigger guard_plan_leads before insert or update on public.leads for each row execute function public.guard_plan('feature', 'leads');
create trigger guard_plan_events before insert or update on public.events for each row execute function public.guard_plan('feature', 'events');
create trigger guard_plan_diet before insert or update on public.diet_plans for each row execute function public.guard_plan('feature', 'diet');
create trigger guard_plan_schedules before insert or update on public.report_schedules for each row execute function public.guard_plan('feature', 'scheduled_reports');

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('gym_limit', 'gym_feature', 'gym_features', 'gym_usage', 'guard_plan', 'my_gym_features')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.my_gym_features(text) to authenticated;
