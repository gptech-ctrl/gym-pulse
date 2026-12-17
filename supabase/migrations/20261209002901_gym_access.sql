-- Phase 8: trial and paused gyms (BUILD-SPEC §4). A gym is paused when GymPulse paused it, or its trial ran out
-- before it became active. Members and staff then see a friendly "Gym account paused" page; the owner can still
-- sign in and sees the billing page. Enforced at sign-in (Edge Functions) and in every app shell.

create or replace function public.gym_access(g uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when gy.status = 'paused' or (gy.status = 'trial' and gy.trial_ends_at < now()) then 'paused' else 'ok' end
  from public.gyms gy where gy.id = g
$$;

create or replace function public.get_gym_public(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', g.slug, 'name', g.name, 'short_name', g.short_name, 'tagline', g.tagline, 'logo_path', g.logo_path,
    'member_color', g.member_color, 'trainer_color', g.trainer_color, 'member_theme', g.member_theme, 'trainer_theme', g.trainer_theme,
    'weekly_off', to_jsonb(g.weekly_off), 'devices_per_code', g.devices_per_code, 'timezone', g.timezone, 'status', g.status,
    'phone', g.phone, 'whatsapp', g.whatsapp,
    'access', public.gym_access(g.id),
    'trial_days_left', case when g.status = 'trial' then greatest(0, ceil(extract(epoch from g.trial_ends_at - now()) / 86400))::int end)
  from public.gyms g where g.slug = p_slug
$$;

-- For the sign-in functions.
create or replace function public.auth_gym_access(p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  select public.gym_access(g.id) from public.gyms g where g.slug = lower(p_slug)
$$;

create or replace function public.auth_staff_paused(p_staff uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.role <> 'owner' and public.gym_access(s.gym_id) = 'paused' from public.staff s where s.id = p_staff), false)
$$;

-- Live paused state for signed-in users (get_gym_public is cached by the web server for 5 minutes).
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
                              'paused', public.gym_access(g) = 'paused');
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
    'trial_days_left', (select case when gy.status = 'trial' then greatest(0, ceil(extract(epoch from gy.trial_ends_at - now()) / 86400))::int end
                        from public.gyms gy where gy.id = g));
end $$;
