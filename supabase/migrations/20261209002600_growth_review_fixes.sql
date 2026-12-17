-- Phase 6 review fixes.
-- 1. Activity log rows carry the branch they are about (derived from the entity on insert), so non-owners see only their
--    branches' activity; gym-wide rows (gym settings, staff, holidays, gym-wide money) stay owner-only.
-- 2. "Plan ends in 7 days" also covers members who owe money (fee_due outranks expiring in status_for).
-- 3. A trainer or an issue assignee must work in the member's / issue's branch.
-- 4. A manager editing staff who also work in branches she doesn't manage keeps those branches instead of being refused.

-- ======================================================================= 1. Activity branch
alter table public.activity_log add column branch_id uuid references public.branches on delete set null;

create or replace function public.activity_branch(p_entity text, p_id uuid, p_details jsonb) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    case p_entity
      when 'member' then (select x.branch_id from public.members x where x.id = p_id)
      when 'payment' then (select x.branch_id from public.payments x where x.id = p_id)
      when 'expense' then (select x.branch_id from public.expenses x where x.id = p_id)
      when 'event' then (select x.branch_id from public.events x where x.id = p_id)
      when 'lead' then (select x.branch_id from public.leads x where x.id = p_id)
      when 'issue' then (select x.branch_id from public.issues x where x.id = p_id)
      when 'checklist_task' then (select x.branch_id from public.checklist_tasks x where x.id = p_id)
      when 'announcement' then (select x.branch_id from public.announcements x where x.id = p_id)
      when 'approval' then (select x.branch_id from public.approvals x where x.id = p_id)
      when 'staff_shift' then (select x.branch_id from public.staff_shifts x where x.id = p_id)
      when 'holiday' then (select x.branch_id from public.holidays x where x.id = p_id)
      when 'rating' then (select m.branch_id from public.ratings x join public.members m on m.id = x.member_id where x.id = p_id)
      when 'workout_plan' then (select m.branch_id from public.workout_plans x join public.members m on m.id = x.member_id where x.id = p_id)
    end,
    -- deleted rows: fall back to a branch the log line names; otherwise the row is owner-only
    case when p_entity in ('staff_shift', 'holiday', 'checklist_task') and p_details->>'branch_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         then (select b.id from public.branches b where b.id = (p_details->>'branch_id')::uuid) end)
$$;

create or replace function public.activity_log_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.branch_id is null then new.branch_id := public.activity_branch(new.entity, new.entity_id, new.details); end if;
  return new;
end $$;
create trigger activity_log_branch before insert on public.activity_log for each row execute function public.activity_log_branch();
update public.activity_log set branch_id = public.activity_branch(entity, entity_id, details) where branch_id is null;
create index on public.activity_log (branch_id, at desc);

create or replace function public.portal_activity(p_q text default null, p_action text default null, p_from date default null, p_to date default null, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; owner boolean; tz text; q text := nullif(trim(coalesce(p_q, '')), ''); rows jsonb;
begin
  s := public.require_perm('reports');
  owner := public.is_owner(s.gym_id);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'actor', coalesce(a.actor_label, 'System'), 'action', a.action, 'entity', a.entity, 'details', a.details) order by a.at desc, a.id desc), '[]')
  into rows from (
    select * from public.activity_log a0
    where a0.gym_id = s.gym_id
      and (p_action is null or a0.action = p_action)
      and (p_from is null or (a0.at at time zone tz)::date >= p_from) and (p_to is null or (a0.at at time zone tz)::date <= p_to)
      and (q is null or a0.actor_label ilike '%' || q || '%' or a0.action ilike '%' || q || '%' or a0.details::text ilike '%' || q || '%')
      and (owner or a0.actor_user = s.user_id or a0.branch_id = any(public.my_branch_ids()))
    order by a0.at desc, a0.id desc offset greatest(coalesce(p_offset, 0), 0) limit 51) a;
  return jsonb_build_object('rows', (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(rows) with ordinality t(x, i) where i <= 50) y),
    'more', jsonb_array_length(rows) > 50,
    'actions', coalesce((select jsonb_agg(x.action order by x.action) from (select distinct a.action from public.activity_log a where a.gym_id = s.gym_id
      and (owner or a.actor_user = s.user_id or a.branch_id = any(public.my_branch_ids()))) x), '[]'));
end $$;

-- ======================================================================= 2. Ends in 7 days, owing or not
create or replace function public.retention_rows(g uuid, sc uuid[]) returns table (kind text, j jsonb)
language sql stable security definer set search_path = '' as $$
  with base as (
    select m.id, m.name, m.member_no, m.phone, m.branch_id, m.trainer_id, st.status, st.days_left, st.ends_on, st.balance_paise,
           coalesce((st.last_visit_at at time zone gy.timezone)::date, cm.starts_on, m.joined_on) as seen_on, gy.grace_days, public.gym_today(g) as today
    from public.members m join public.member_status_v st on st.member_id = m.id join public.gyms gy on gy.id = m.gym_id
    left join public.memberships cm on cm.id = st.current_membership_id
    where m.gym_id = g and m.branch_id = any(sc)
  ), tagged as (
    select b.*, case
        when b.status = 'in_grace' then 'grace'
        when b.status = 'expiring' or (b.status = 'fee_due' and b.days_left <= 7) then 'expiring'
        when b.status = 'inactive' and b.ends_on + b.grace_days + 1 >= date_trunc('month', b.today)::date then 'inactive'
        when b.status in ('active', 'fee_due') and b.seen_on < b.today - 5 and public.open_days_between(g, b.branch_id, b.seen_on, b.today) >= 5 then 'absent'
      end as kind
    from base b
  )
  select t.kind, jsonb_build_object('id', t.id, 'name', t.name, 'no', t.member_no, 'phone', t.phone, 'trainer_id', t.trainer_id,
      'trainer', (select x.name from public.staff x where x.id = t.trainer_id), 'ends_on', t.ends_on,
      'days', case t.kind when 'absent' then t.today - t.seen_on when 'expiring' then t.days_left else t.today - t.ends_on end,
      'action', case t.kind when 'absent' then 'Call — check in on them' when 'expiring' then 'Remind to renew'
                            when 'grace' then 'Collect the fee' else 'Win back with an offer' end)
  from tagged t where t.kind is not null
$$;

create or replace function public.announcement_audience(a public.announcements) returns table (user_id uuid, app public.app_kind)
language sql stable security definer set search_path = '' as $$
  select m.user_id, 'member'::public.app_kind
  from public.members m join public.member_status_v st on st.member_id = m.id
  where a.audience <> 'staff' and m.gym_id = a.gym_id and m.user_id is not null and (a.branch_id is null or m.branch_id = a.branch_id)
    and case a.audience
      when 'all_members' then st.status <> 'inactive'
      when 'active' then st.status in ('active', 'expiring', 'fee_due', 'in_grace')
      when 'expiring' then st.status = 'expiring' or (st.status = 'fee_due' and st.days_left <= 7)
      when 'fee_due' then st.status = 'fee_due' or coalesce(st.balance_paise, 0) > 0
      when 'women' then m.gender = 'female' and st.status <> 'inactive'
      when 'pt' then exists (select 1 from public.memberships ms join public.plans p on p.id = ms.plan_id
                             where ms.member_id = m.id and ms.state <> 'cancelled' and ms.ends_on >= public.gym_today(m.gym_id) and (p.kind = 'pt' or p.includes_pt))
      else false end
  union
  select s.user_id, (case when s.role in ('owner','manager','front_desk') then 'admin' else 'trainer' end)::public.app_kind
  from public.staff s
  where a.audience = 'staff' and s.gym_id = a.gym_id and s.status = 'active' and s.user_id is not null
    and (a.branch_id is null or s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = a.branch_id))
$$;

create or replace function public.refresh_statuses() returns int
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; r record; today date; n int := 0; c_exp int; c_grace int; c_inactive int;
begin
  for g in select * from public.gyms loop
    today := public.gym_today(g.id);
    c_exp := 0; c_grace := 0; c_inactive := 0;
    for r in select m.id, m.user_id, m.name, m.trainer_id, st.status, st.days_left, st.ends_on
             from public.members m join public.member_status_v st on st.member_id = m.id where m.gym_id = g.id loop
      if r.status in ('expiring', 'fee_due') and r.days_left = 7 and coalesce((g.automations->>'renew7')::boolean, true) and public.automation_once('renew7', r.id, today) then
        perform public.notify(r.user_id, g.id, 'member', 'fees', 'Your plan ends in 7 days', 'Renew at the desk or tap Renew in the app.', '/m/membership/');
        perform public.notify((select x.user_id from public.staff x where x.id = r.trainer_id), g.id, 'trainer', 'members', r.name || '''s plan ends in 7 days', null, '/t/member/?id=' || r.id);
        n := n + 1; c_exp := c_exp + 1;
      elsif r.status = 'in_grace' and today - r.ends_on in (1, 3) and coalesce((g.automations->>'grace3')::boolean, true) and public.automation_once('grace', r.id, today) then
        perform public.notify(r.user_id, g.id, 'member', 'fees', 'Your plan has ended',
          'You have ' || (g.grace_days - (today - r.ends_on)) || ' days of grace left. Renew at the desk to keep coming.', '/m/membership/');
        perform public.notify((select x.user_id from public.staff x where x.id = r.trainer_id), g.id, 'trainer', 'members', r.name || ' is in grace', 'Plan ended ' || to_char(r.ends_on, 'DD Mon'), '/t/member/?id=' || r.id);
        n := n + 1; c_grace := c_grace + 1;
      elsif r.status = 'inactive' and r.ends_on + g.grace_days + 1 = today and public.automation_once('inactive', r.id, today) then
        perform public.notify(r.user_id, g.id, 'member', 'fees', 'Your membership is inactive', 'Renew at the desk — your app code works again once you pay.', '/m/membership/');
        if r.user_id is not null then perform public.auth_revoke_sessions(r.user_id); end if;
        n := n + 1; c_inactive := c_inactive + 1;
      end if;
    end loop;
    if c_exp + c_grace + c_inactive > 0 and public.automation_once('summary', g.id, today) then
      perform public.notify_desk(g.id, null, 'members', 'Today: ' || c_exp || ' renewing soon · ' || c_grace || ' in grace · ' || c_inactive || ' inactive',
                                 'See Retention for who to call.', '/admin/retention/');
    end if;
  end loop;
  return n;
end $$;

-- ======================================================================= 3. Assignees work in the branch
create or replace function public.assign_trainer(p_member uuid, p_trainer uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; m public.members; t public.staff;
begin
  s := public.require_perm('members');
  select * into m from public.members where id = p_member and gym_id = s.gym_id;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'members') then perform public.forbid(); end if;
  select * into t from public.staff where id = p_trainer and gym_id = s.gym_id and status = 'active' and role = 'trainer'
    and exists (select 1 from public.staff_branches sb where sb.staff_id = staff.id and sb.branch_id = m.branch_id);
  if t.id is null then perform public.bad_input('unknown_trainer'); end if;
  update public.members set trainer_id = t.id where id = m.id;
  perform public.notify(t.user_id, s.gym_id, 'trainer', 'members', 'Please call ' || m.name, 'Assigned to you from Retention.', '/t/member/?id=' || m.id);
  perform public.log_activity(s.gym_id, 'member.trainer_assigned', 'member', m.id, jsonb_build_object('trainer', t.name));
end $$;

create or replace function public.assign_issue(p_id uuid, p_staff uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; i public.issues; t public.staff;
begin
  s := public.require_perm('members');
  i := public.feedback_issue(s, p_id);
  if i.status = 'fixed' then perform public.bad_input('already_fixed'); end if;
  select * into t from public.staff where id = p_staff and gym_id = s.gym_id and status = 'active'
    and (i.branch_id is null or role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = staff.id and sb.branch_id = i.branch_id));
  if t.id is null then perform public.bad_input('unknown_staff'); end if;
  update public.issues set assigned_to = t.id, status = 'assigned' where id = i.id;
  perform public.notify(t.user_id, s.gym_id, (case when t.role in ('owner','manager','front_desk') then 'admin' else 'trainer' end)::public.app_kind,
                        'tasks', 'Issue for you · ' || initcap(i.area), left(i.text, 120), case when t.role in ('trainer','housekeeping') then '/t/issues/' else '/admin/feedback/' end);
  if i.member_id is not null then
    perform public.notify((select user_id from public.members where id = i.member_id), i.gym_id, 'member', 'gym', 'We''re on it: ' || left(i.text, 60), t.name || ' is looking into it.', '/m/feedback/');
  end if;
  perform public.log_activity(s.gym_id, 'issue.assigned', 'issue', i.id, jsonb_build_object('to', t.name));
end $$;

-- ======================================================================= 4. Staff in branches the manager can't see
create or replace function public.update_staff(p_staff uuid, p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.staff; me public.staff; owner boolean; v_phone text; br uuid[];
begin
  select * into t from public.staff where id = p_staff for update;
  if t.id is null then perform public.forbid(); end if;
  select * into me from public.staff where gym_id = t.gym_id and user_id = (select auth.uid()) and status = 'active';
  if me.id is null then perform public.forbid(); end if;
  owner := me.role = 'owner';
  if p ? 'branch_ids' then br := array(select jsonb_array_elements_text(p->'branch_ids'))::uuid[]; end if;

  if owner then
    if t.id = me.id and (p ? 'role' or p ? 'status') then perform public.forbid(); end if; -- no self-lockout
  else
    if not public.has_perm(t.gym_id, 'staff') or t.role in ('owner', 'manager')
       or not exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and public.has_perm_in_branch(sb.branch_id, 'staff'))
       or (p ? 'role' and p->>'role' in ('owner', 'manager'))
       or p ?| array['pay_type', 'pay_amount_paise', 'pt_commission_pct']
       or (p ? 'permissions' and exists (
             select 1 from jsonb_array_elements_text(p->'permissions') x(k) where not (x.k = any(me.permissions) or x.k = any(t.permissions))))
       -- a branch outside her scope may be sent only if the staff member already works there (the form sends it back unchanged)
       or (br is not null and exists (select 1 from unnest(br) b where not public.has_perm_in_branch(b, 'staff')
                                        and not exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = b)))
    then perform public.forbid(); end if;
    if br is not null then -- branches she can't manage are kept whether or not they were sent
      br := array(select distinct x from unnest(br || array(select sb.branch_id from public.staff_branches sb
                                                             where sb.staff_id = t.id and not public.has_perm_in_branch(sb.branch_id, 'staff'))) x);
    end if;
  end if;

  if br is not null and exists (select 1 from unnest(br) b where not exists (select 1 from public.branches x where x.id = b and x.gym_id = t.gym_id)) then
    perform public.bad_input('unknown_branch');
  end if;
  if p ? 'phone' then
    v_phone := public.normalize_phone(p->>'phone');
    if v_phone is null then perform public.bad_input('phone_required'); end if;
    if exists (select 1 from public.staff s where s.gym_id = t.gym_id and s.phone = v_phone and s.id <> t.id) then raise exception 'phone_exists'; end if;
  end if;
  if p ? 'status' and p->>'status' not in ('active', 'disabled') then perform public.bad_input('bad_status'); end if;

  update public.staff set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    phone = coalesce(v_phone, phone),
    email = case when p ? 'email' then nullif(lower(trim(p->>'email')), '') else email end,
    role = case when p ? 'role' then (p->>'role')::public.staff_role else role end,
    permissions = case when p ? 'permissions' then array(select jsonb_array_elements_text(p->'permissions')) else permissions end,
    status = case when p ? 'status' then (p->>'status')::public.staff_status else status end,
    shift = case when p ? 'shift' then p->>'shift' else shift end,
    pay_type = case when p ? 'pay_type' then nullif(p->>'pay_type', '') else pay_type end,
    pay_amount_paise = case when p ? 'pay_amount_paise' then (p->>'pay_amount_paise')::int else pay_amount_paise end,
    pt_commission_pct = case when p ? 'pt_commission_pct' then (p->>'pt_commission_pct')::numeric else pt_commission_pct end,
    certifications = case when p ? 'certifications' then p->>'certifications' else certifications end,
    specialities = case when p ? 'specialities' then p->>'specialities' else specialities end,
    languages = case when p ? 'languages' then p->>'languages' else languages end,
    bio = case when p ? 'bio' then p->>'bio' else bio end,
    taking_clients = case when p ? 'taking_clients' then (p->>'taking_clients')::boolean else taking_clients end
  where id = t.id;
  if br is not null then
    delete from public.staff_branches where staff_id = t.id;
    insert into public.staff_branches (staff_id, branch_id) select t.id, b from unnest(br) b;
  end if;
  perform public.log_activity(t.gym_id, 'staff.updated', 'staff', t.id, jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p) k)));
end $$;

-- ======================================================================= 5. Stable feedback order (ties on created_at no longer reshuffle cards on reload)
create or replace function public.portal_feedback(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.require_perm('members');
  sc := public.portal_scope(p_branch);
  return jsonb_build_object(
    'issues', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'area', i.area, 'text', i.text, 'status', i.status, 'photo_path', i.photo_path,
        'created_at', i.created_at, 'fixed_at', i.fixed_at, 'assigned_to', i.assigned_to, 'assigned_name', (select x.name from public.staff x where x.id = i.assigned_to),
        'branch', (select b.name from public.branches b where b.id = i.branch_id),
        'reporter', coalesce((select m.name from public.members m where m.id = i.member_id), (select x.name from public.staff x where x.id = i.reported_by_staff), '—'))
        order by (i.status = 'fixed'), i.created_at desc, i.id)
      from (select * from public.issues i0 where i0.gym_id = s.gym_id and public.in_scope(i0.branch_id, sc, s.gym_id)
            and (i0.status <> 'fixed' or i0.fixed_at > now() - interval '30 days') order by i0.created_at desc, i0.id limit 200) i), '[]'),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.stars, 'text', r.text, 'reply', r.reply, 'created_at', r.created_at,
        'member', m.name, 'no', m.member_no) order by r.created_at desc, r.id)
      from (select * from public.ratings r0 where r0.gym_id = s.gym_id order by r0.created_at desc, r0.id limit 200) r
      join public.members m on m.id = r.member_id where m.branch_id = any(sc)), '[]'),
    'average', (select round(avg(r.stars)::numeric, 1) from public.ratings r join public.members m on m.id = r.member_id where r.gym_id = s.gym_id and m.branch_id = any(sc)),
    'count', (select count(*) from public.ratings r join public.members m on m.id = r.member_id where r.gym_id = s.gym_id and m.branch_id = any(sc)),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'role', public.role_label(x.role)) order by x.name) from public.staff x
      where x.gym_id = s.gym_id and x.status = 'active' and x.role <> 'owner'), '[]'));
end $$;
