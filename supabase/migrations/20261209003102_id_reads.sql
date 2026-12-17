-- Phase 9: ID numbers in the read RPCs (branch codes, staff IDs, home branch).

create or replace function public.portal_branches() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null or not public.has_perm(g, 'settings') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'code', b.code, 'area', b.area, 'audience', b.audience, 'hours', b.hours,
        'active', b.active, 'manager_id', b.manager_staff_id, 'manager', (select t.name from public.staff_directory t where t.id = b.manager_staff_id),
        'members', (select count(*) from public.member_status_v s where s.branch_id = b.id and s.status not in ('inactive', 'frozen'))) order by b.active desc, b.name)
        from public.branches b where b.gym_id = g), '[]'),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', t.role) order by t.name)
        from public.staff_directory t where t.gym_id = g and t.role in ('owner', 'manager', 'front_desk')), '[]'));
end $$;

create or replace function public.portal_staff() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; owner boolean;
begin
  s := public.require_perm('staff');
  owner := public.is_owner(s.gym_id);
  return jsonb_build_object('is_owner', owner, 'my_id', s.id, 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'role', x.role, 'staff_no', x.staff_no, 'home_branch_id', x.home_branch_id,
      'phone', x.phone, 'email', x.email, 'status', x.status, 'shift', x.shift,
      'pay_type', case when owner then x.pay_type end, 'pay_amount_paise', case when owner then x.pay_amount_paise end,
      'pt_commission_pct', case when owner then x.pt_commission_pct end,
      'certifications', x.certifications, 'permissions', to_jsonb(public.staff_perms(x)),
      'branch_ids', (select coalesce(jsonb_agg(sb.branch_id), '[]') from public.staff_branches sb where sb.staff_id = x.id),
      'branches', (select coalesce(jsonb_agg(b.name order by b.name), '[]') from public.staff_branches sb join public.branches b on b.id = sb.branch_id where sb.staff_id = x.id),
      'has_account', x.user_id is not null, 'last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = x.user_id),
      'clients', (select count(*) from public.members m where m.trainer_id = x.id)) order by x.role, x.name)
    from public.staff x where x.gym_id = s.gym_id
      and (owner or x.id = s.id or exists (select 1 from public.staff_branches sb where sb.staff_id = x.id and sb.branch_id = any(public.my_branch_ids())))), '[]'));
end $$;

create or replace function public.trainer_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  return jsonb_build_object('id', s.id, 'name', s.name, 'staff_no', s.staff_no, 'phone', s.phone, 'email', s.email, 'role', s.role,
    'certifications', s.certifications, 'specialities', s.specialities, 'languages', s.languages, 'bio', s.bio,
    'taking_clients', s.taking_clients, 'notify', s.notify, 'theme', s.theme,
    'branches', coalesce((select jsonb_agg(b.name order by b.name) from public.branches b where b.id = any(public.my_branch_ids())), '[]'),
    'covers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name) from public.staff x
        where x.gym_id = s.gym_id and x.id <> s.id and x.status = 'active' and x.role = 'trainer'), '[]'),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'from', a.payload->>'from', 'to', a.payload->>'to', 'reason', a.payload->>'reason',
        'cover', (select x.name from public.staff x where x.id = (a.payload->>'cover_staff_id')::uuid), 'status', a.status, 'note', a.decision_note)
        order by a.created_at desc) from public.approvals a where a.staff_id = s.id and a.kind = 'leave'), '[]'));
end $$;

create or replace function public.member_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := public.require_member();
  return jsonb_build_object('id', m.id, 'no', m.member_no, 'name', m.name, 'phone', m.phone, 'email', m.email, 'dob', m.dob, 'gender', m.gender,
    'height_cm', m.height_cm, 'weight_kg', m.weight_kg, 'goal', m.goal, 'level', m.level, 'health_notes', to_jsonb(m.health_notes),
    'emergency_contact', m.emergency_contact, 'preferred_time', m.preferred_time, 'days_per_week', m.days_per_week,
    'language', m.language, 'theme', m.theme, 'notify', m.notify, 'on_leaderboard', m.on_leaderboard, 'first_time', m.onboarded_at is null,
    'trainer', (select jsonb_build_object('id', s.id, 'name', s.name, 'staff_no', s.staff_no) from public.staff s where s.id = m.trainer_id),
    'trainers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'specialities', s.specialities) order by s.name)
                 from public.staff s where s.gym_id = m.gym_id and s.role = 'trainer' and s.status = 'active'
                   and exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = m.branch_id)), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'device_id', d.device_id, 'label', d.label, 'last_seen', d.last_seen) order by d.last_seen desc)
                 from public.member_devices d where d.member_id = m.id and d.revoked_at is null), '[]'));
end $$;

create or replace function public.report_trainers(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; tz text;
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('trainer', x.name, 'staff_no', x.staff_no, 'members', x.members, 'pt_done', x.done, 'pt_missed', x.missed, 'plans_sent', x.plans) order by x.name) from (
        select t.name, t.staff_no,
          (select count(*) from public.members m where m.trainer_id = t.id and m.branch_id = any(sc)) as members,
          (select count(*) from public.pt_sessions p where p.trainer_id = t.id and p.status = 'done' and (p.starts_at at time zone tz)::date between p_from and p_to) as done,
          (select count(*) from public.pt_sessions p where p.trainer_id = t.id and p.status = 'missed' and (p.starts_at at time zone tz)::date between p_from and p_to) as missed,
          (select count(*) from public.workout_plans w where w.created_by_staff = t.id and (w.created_at at time zone tz)::date between p_from and p_to) as plans
        from public.staff t where t.gym_id = s.gym_id and t.role = 'trainer' and t.status = 'active'
          and exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = any(sc))) x), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select count(*) from public.pt_sessions p join public.staff t on t.id = p.trainer_id
        where p.gym_id = s.gym_id and p.status = 'done' and exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = any(sc))
          and (p.starts_at at time zone tz)::date >= x.m0 and (p.starts_at at time zone tz)::date < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;
