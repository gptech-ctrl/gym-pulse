-- Owner portal: members list, member profile, freeze at the desk.

-- App-code summary for one member; null unless the caller may manage codes in that branch.
create or replace function public.portal_code_info(p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.has_perm_in_branch(m.branch_id, 'codes') then jsonb_build_object(
    'last2', (select c.last2 from public.member_codes c where c.member_id = m.id and c.revoked_at is null),
    'devices', (select count(*) from public.member_devices d where d.member_id = m.id and d.revoked_at is null),
    'limit', g.devices_per_code) end
  from public.members m join public.gyms g on g.id = m.gym_id where m.id = p_member
$$;

-- filter: all|active|expiring|due|grace|inactive|frozen (member_status_v statuses). q matches name, member no or ≥3 phone digits.
create or replace function public.portal_members(p_branch uuid default null, p_filter text default 'all', p_q text default null,
                                                 p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  g uuid := public.my_staff_gym();
  br uuid[] := public.portal_scope(p_branch);
  st text; q text; digits text; res jsonb;
begin
  if g is null then raise exception 'not staff' using errcode = '42501'; end if;
  st := case coalesce(p_filter, 'all') when 'all' then '' when 'active' then 'active' when 'expiring' then 'expiring' when 'due' then 'fee_due'
          when 'grace' then 'in_grace' when 'inactive' then 'inactive' when 'frozen' then 'frozen' end;
  if st is null then raise exception 'unknown filter' using errcode = '22023'; end if;
  q := nullif(trim(p_q), '');
  digits := regexp_replace(coalesce(q, ''), '\D', '', 'g');
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  with base as (
    select m.id, m.member_no, m.name, m.phone, m.branch_id, b.name as branch, s.plan_name, s.ends_on, s.status, s.balance_paise, t.name as trainer
    from public.members m
    join public.member_status_v s on s.member_id = m.id
    join public.branches b on b.id = m.branch_id
    left join public.staff_directory t on t.id = m.trainer_id
    where m.branch_id = any(br)
      and (st = '' or s.status = st)
      and (q is null or m.name ilike '%' || q || '%' or m.member_no ilike '%' || q || '%' or (length(digits) >= 3 and m.phone like '%' || digits || '%'))
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'no', x.member_no, 'name', x.name, 'phone', x.phone, 'branch_id', x.branch_id, 'branch', x.branch, 'plan', x.plan_name, 'ends_on', x.ends_on,
        'status', x.status, 'balance_paise', x.balance_paise, 'trainer', x.trainer,
        'code_last2', ci->>'last2', 'devices', (ci->>'devices')::int) order by x.name)
      from (select *, public.portal_code_info(base.id) as ci from base order by name
            limit least(greatest(coalesce(p_limit, 50), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'))
  into res;
  return res;
end $$;

create or replace function public.portal_member(p_member uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare m public.members; s public.member_status_v; today date; ms record; money boolean;
begin
  select * into m from public.members where id = p_member;  -- RLS: only members the caller may see
  if m.id is null or m.gym_id is distinct from public.my_staff_gym() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into s from public.member_status_v where member_id = m.id;
  select ms2.starts_on, ms2.state, ms2.frozen_from, ms2.frozen_to into ms from public.memberships ms2 where ms2.id = s.current_membership_id;
  today := public.gym_today(m.gym_id);
  money := public.has_perm_in_branch(m.branch_id, 'collect') or public.has_perm_in_branch(m.branch_id, 'reports');
  return jsonb_build_object(
    'today', today, 'id', m.id, 'no', m.member_no, 'name', m.name, 'phone', m.phone, 'email', m.email, 'gender', m.gender, 'dob', m.dob,
    'branch_id', m.branch_id, 'branch', (select b.name from public.branches b where b.id = m.branch_id),
    'trainer_id', m.trainer_id, 'trainer', (select t.name from public.staff_directory t where t.id = m.trainer_id),
    'goal', m.goal, 'health_notes', to_jsonb(m.health_notes), 'joined_on', m.joined_on, 'notes', m.notes, 'signed_in', m.user_id is not null,
    'membership', jsonb_build_object('plan', s.plan_name, 'starts_on', ms.starts_on, 'ends_on', s.ends_on, 'status', s.status,
      'days_left', s.days_left, 'balance_paise', s.balance_paise, 'frozen_from', ms.frozen_from, 'frozen_to', ms.frozen_to),
    'visits_14d', s.visits_14d, 'last_visit_at', s.last_visit_at,
    'last14', (select jsonb_agg(jsonb_build_object('d', d::date, 'in', exists (select 1 from public.checkins c where c.member_id = m.id and c.day = d::date)) order by d)
               from generate_series(today - 13, today, interval '1 day') d),
    'payments', case when money then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'receipt_no', p.receipt_no, 'received_on', p.received_on,
        'amount_paise', p.amount_paise, 'method', p.method, 'voided', p.voided_at is not null) order by p.received_on desc, p.created_at desc)
      from (select * from public.payments p0 where p0.member_id = m.id order by p0.received_on desc, p0.created_at desc limit 20) p), '[]') end,
    'code', public.portal_code_info(m.id));
end $$;

-- Desk freeze: an approved freeze approval, applied through decide_approval (same extension and member notice).
create or replace function public.staff_freeze(p_member uuid, p_from date, p_days int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; maxd int; aid uuid;
begin
  select * into m from public.members mm where mm.id = p_member for update; -- two quick submits must not both extend
  if m.id is null or not public.is_desk_staff(m.gym_id) or not public.has_perm_in_branch(m.branch_id, 'members') then perform public.forbid(); end if;
  if exists (select 1 from public.memberships ms where ms.member_id = m.id and ms.state = 'frozen' and coalesce(ms.frozen_to, ms.frozen_from) >= p_from) then
    perform public.bad_input('already_frozen');
  end if;
  select coalesce((g.rules->>'max_freeze_days')::int, 30) into maxd from public.gyms g where g.id = m.gym_id;
  if p_days is null or p_days < 7 or p_days > maxd then perform public.bad_input('freeze_days'); end if;
  if p_from is null or p_from < public.gym_today(m.gym_id) then perform public.bad_input('bad_dates'); end if;
  update public.approvals set status = 'rejected', decided_by = public.my_staff_id(m.gym_id), decided_at = now(), decision_note = 'Frozen at the desk instead'
   where member_id = m.id and kind = 'freeze' and status = 'open';
  insert into public.approvals (gym_id, branch_id, kind, member_id, payload)
  values (m.gym_id, m.branch_id, 'freeze', m.id, jsonb_build_object('from', p_from, 'to', p_from + p_days - 1, 'reason', 'At the desk'))
  returning approvals.id into aid;
  perform public.decide_approval(aid, true, 'Frozen at the desk');
  return jsonb_build_object('approval_id', aid, 'ends_on', (select s.ends_on from public.member_status_v s where s.member_id = m.id));
end $$;

-- Pickers for the add/edit member form: trainers (with their branches) and active membership plans.
create or replace function public.portal_member_options() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null then raise exception 'not staff' using errcode = '42501'; end if;
  return jsonb_build_object(
    'trainers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'branch_ids', to_jsonb(t.branch_ids)) order by t.name)
                          from public.staff_directory t where t.gym_id = g and t.role = 'trainer'), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_paise', p.price_paise, 'duration_months', p.duration_months) order by p.sort, p.price_paise)
                       from public.plans p where p.gym_id = g and p.active and p.kind = 'membership'), '[]'));
end $$;
