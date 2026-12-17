-- Phase 9: no trial. GymPulse is sold to gyms directly. A gym signs up (pending), GymPulse activates it after the
-- sale (active), and can pause it (paused). While pending, the owner can sign in and set up; members and other staff
-- are told the gym isn't open on GymPulse yet. Only GymPulse changes the status (set_gym_status, service only).

alter table public.gyms drop constraint if exists gyms_status_check;
update public.gyms set status = 'active' where status = 'trial';
alter table public.gyms add constraint gyms_status_check check (status in ('pending', 'active', 'paused'));
alter table public.gyms alter column status set default 'active';
alter table public.gyms alter column trial_ends_at drop default;

create or replace function public.gym_access(g uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case gy.status when 'paused' then 'paused' when 'pending' then 'pending' else 'ok' end
  from public.gyms gy where gy.id = g
$$;

create or replace function public.get_gym_public(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', g.slug, 'name', g.name, 'short_name', g.short_name, 'tagline', g.tagline, 'logo_path', g.logo_path,
    'member_color', g.member_color, 'trainer_color', g.trainer_color, 'member_theme', g.member_theme, 'trainer_theme', g.trainer_theme,
    'weekly_off', to_jsonb(g.weekly_off), 'devices_per_code', g.devices_per_code, 'timezone', g.timezone, 'status', g.status,
    'phone', g.phone, 'whatsapp', g.whatsapp,
    'access', public.gym_access(g.id))
  from public.gyms g where g.slug = p_slug
$$;

-- For staff-signin: null = may sign in; 'paused' / 'pending' = only the owner may (to reach billing or set up).
create or replace function public.auth_staff_access(p_staff uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when s.role = 'owner' or public.gym_access(s.gym_id) = 'ok' then null else public.gym_access(s.gym_id) end
  from public.staff s where s.id = p_staff
$$;

-- GymPulse staff only (pnpm gym:status <slug> active|paused|pending, with the service key).
create or replace function public.set_gym_status(p_slug text, p_status text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms;
begin
  perform public.require_service();
  if p_status is null or p_status not in ('pending', 'active', 'paused') then perform public.bad_input('bad_status'); end if;
  select * into g from public.gyms where slug = lower(trim(p_slug)) for update;
  if g.id is null then perform public.bad_input('unknown_gym'); end if;
  update public.gyms set status = p_status where id = g.id;
  insert into public.activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details)
  values (g.id, null, 'GymPulse', 'gym.status', 'gym', g.id, jsonb_build_object('from', g.status, 'to', p_status));
  return jsonb_build_object('slug', g.slug, 'status', p_status);
end $$;

create or replace function public.auth_register_gym(p jsonb, p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_slug text := lower(trim(coalesce(p->>'slug', '')));
  v_name text := trim(coalesce(p->>'gym_name', ''));
  v_city text := trim(coalesce(p->>'city', ''));
  v_owner text := trim(coalesce(p->>'owner_name', ''));
  v_phone text := public.try_normalize_phone(p->>'phone');
  v_email text := nullif(lower(trim(coalesce(p->>'email', ''))), '');
  v_prefix text; g uuid; b uuid; s uuid;
begin
  perform public.require_service();
  if p_user is null then perform public.bad_input('user_required'); end if;
  if length(v_name) < 2 or length(v_name) > 60 then perform public.bad_input('gym_name'); end if;
  if length(v_city) < 2 or length(v_city) > 40 then perform public.bad_input('city'); end if;
  if length(v_owner) < 2 or length(v_owner) > 60 then perform public.bad_input('owner_name'); end if;
  if v_phone is null then perform public.bad_input('phone'); end if;
  if not public.slug_available(v_slug) then
    if v_slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' then raise exception 'slug_taken'; end if;
    perform public.bad_input('slug');
  end if;

  -- Member numbers start with the gym's initials: "Flex Zone Fitness" → FZF, "Muscleworks" → MU.
  v_prefix := upper(left(array_to_string(array(
                select left(w, 1) from regexp_split_to_table(regexp_replace(v_name, '[^A-Za-z0-9 ]', '', 'g'), '\s+') w where w <> ''), ''), 3));
  if length(v_prefix) < 2 then v_prefix := upper(left(regexp_replace(v_name, '[^A-Za-z0-9]', '', 'g'), 2)); end if;
  if length(v_prefix) < 2 then v_prefix := 'GP'; end if;

  begin
    insert into public.gyms (slug, name, short_name, phone, whatsapp, address, member_no_prefix, status, trial_ends_at)
    values (v_slug, v_name, left(v_name, 20), v_phone, v_phone, v_city, v_prefix, 'pending', null)
    returning id into g;
  exception when unique_violation then
    raise exception 'slug_taken';
  end;

  insert into public.branches (gym_id, name, area) values (g, v_name, v_city) returning id into b;
  insert into public.staff (gym_id, user_id, name, phone, email, role, permissions, status)
  values (g, p_user, v_owner, v_phone, v_email, 'owner', '{}', 'active') returning id into s;
  insert into public.staff_branches (staff_id, branch_id) values (s, b);
  update public.branches set manager_staff_id = s where id = b;

  insert into public.plans (gym_id, name, kind, price_paise, duration_months, sort) values
    (g, 'Monthly', 'membership', 150000, 1, 1),
    (g, 'Quarterly', 'membership', 399900, 3, 2),
    (g, 'Half-yearly', 'membership', 749900, 6, 3),
    (g, 'Yearly', 'membership', 1299900, 12, 4);

  insert into public.checklist_tasks (gym_id, branch_id, name, slot, assignee_role, proof, sort) values
    (g, b, 'Lights, AC and music on', 'opening', 'trainer', 'none', 1),
    (g, b, 'Cables, pins and benches safe', 'opening', 'trainer', 'none', 2),
    (g, b, 'Washrooms clean and stocked', 'opening', 'housekeeping', 'photo', 3),
    (g, b, 'Dumbbells racked', 'closing', 'trainer', 'none', 4),
    (g, b, 'Lights, AC off and doors locked', 'closing', 'trainer', 'none', 5);

  insert into public.activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details)
  values (g, p_user, v_owner, 'gym.registered', 'gym', g, jsonb_build_object('slug', v_slug));
  return jsonb_build_object('gym_id', g, 'slug', v_slug);
end $$;

create or replace function public.my_app_session(p_app text, p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid; m public.members; s public.staff; all_perms text[] := array[
  'members','collect','codes','checkin','workouts','checklists','leads','announce','events','reports','expenses','staff','settings'];
  my_branches uuid[];
begin
  select id into g from public.gyms where slug = p_slug;
  if g is null or auth.uid() is null then return null; end if;

  if p_app = 'member' then
    select * into m from public.members where gym_id = g and user_id = auth.uid();
    if m.id is null then return null; end if;
    return jsonb_build_object('kind', 'member', 'member_id', m.id, 'name', m.name, 'first_time', m.onboarded_at is null,
                              'paused', public.gym_access(g) = 'paused', 'pending', public.gym_access(g) = 'pending');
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
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                          from public.branches b where b.id = any(my_branches)), '[]'),
    'counts', jsonb_build_object(
      'approvals', (select count(*) from public.approvals a where a.gym_id = g and a.status = 'open'
                    and (s.role = 'owner' or a.branch_id is null or a.branch_id = any(my_branches))),
      'feedback', (select count(*) from public.issues i where i.gym_id = g and i.status = 'open'
                   and (s.role = 'owner' or i.branch_id is null or i.branch_id = any(my_branches)))),
    'paused', public.gym_access(g) = 'paused',
    'pending', public.gym_access(g) = 'pending');
end $$;
