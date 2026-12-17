-- Owner portal: plans & offers, branches. Writes need `settings` (owners always have it).

create or replace function public.portal_plans() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null or not public.has_perm(g, 'settings') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise,
        'duration_months', p.duration_months, 'sessions', p.sessions, 'per_month', p.per_month, 'active', p.active,
        'members', (select count(*) from public.member_status_v s where s.gym_id = g and s.plan_name = p.name and s.status <> 'inactive'))
        order by p.kind, p.sort, p.price_paise) from public.plans p where p.gym_id = g), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'description', o.description, 'kind', o.kind, 'value', o.value,
        'active', o.active, 'starts_on', o.starts_on, 'ends_on', o.ends_on, 'applies_to', to_jsonb(o.applies_to)) order by o.created_at)
        from public.offers o where o.gym_id = g), '[]'));
end $$;

-- p: {id?, name, kind, price_paise, duration_months?, sessions?, per_month?, active?}. With id, only the keys given change.
create or replace function public.upsert_plan(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); cur public.plans; v public.plans; pid uuid;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if p ? 'id' then
    select * into cur from public.plans where id = (p->>'id')::uuid and gym_id = g;
    if cur.id is null then perform public.forbid(); end if;
  end if;
  v.name := coalesce(trim(p->>'name'), cur.name);
  v.kind := coalesce((p->>'kind')::public.plan_kind, cur.kind);
  v.price_paise := case when p ? 'price_paise' then (p->>'price_paise')::int else cur.price_paise end;
  v.duration_months := case when p ? 'duration_months' then nullif(p->>'duration_months', '')::int else cur.duration_months end;
  v.sessions := case when p ? 'sessions' then nullif(p->>'sessions', '')::int else cur.sessions end;
  v.per_month := coalesce((p->>'per_month')::boolean, cur.per_month, false);
  v.active := coalesce((p->>'active')::boolean, cur.active, true);
  if v.name is null or length(v.name) not between 2 and 60 then perform public.bad_input('plan_name'); end if;
  if v.kind is null then perform public.bad_input('plan_kind'); end if;
  if v.price_paise is null or v.price_paise < 0 or v.price_paise > 100000000 then perform public.bad_input('plan_price'); end if;
  if v.kind = 'membership' and (v.duration_months is null or v.duration_months not between 1 and 36) then perform public.bad_input('plan_months'); end if;
  if v.kind = 'pt' and (v.sessions is null or v.sessions not between 1 and 200) then perform public.bad_input('plan_sessions'); end if;
  if cur.id is null then
    insert into public.plans (gym_id, name, kind, price_paise, duration_months, sessions, per_month, active, sort)
    values (g, v.name, v.kind, v.price_paise, v.duration_months, v.sessions, v.per_month, v.active,
            coalesce((select max(sort) + 1 from public.plans where gym_id = g), 1))
    returning id into pid;
  else
    update public.plans set name = v.name, kind = v.kind, price_paise = v.price_paise, duration_months = v.duration_months,
      sessions = v.sessions, per_month = v.per_month, active = v.active where id = cur.id;
    pid := cur.id;
  end if;
  perform public.log_activity(g, case when cur.id is null then 'plan.created' else 'plan.updated' end, 'plan', pid, p - 'id');
  return pid;
end $$;

-- p: {id?, name, description?, kind percent|flat|free_days, value, active?, starts_on?, ends_on?, applies_to?[]}. With id, only the keys given change.
create or replace function public.set_offer(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); cur public.offers; v public.offers; oid uuid;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if p ? 'id' then
    select * into cur from public.offers where id = (p->>'id')::uuid and gym_id = g;
    if cur.id is null then perform public.forbid(); end if;
  end if;
  v.name := coalesce(trim(p->>'name'), cur.name);
  v.description := case when p ? 'description' then nullif(trim(p->>'description'), '') else cur.description end;
  v.kind := coalesce(p->>'kind', cur.kind);
  v.value := case when p ? 'value' then (p->>'value')::numeric else cur.value end;
  v.active := coalesce((p->>'active')::boolean, cur.active, true);
  v.starts_on := case when p ? 'starts_on' then nullif(p->>'starts_on', '')::date else cur.starts_on end;
  v.ends_on := case when p ? 'ends_on' then nullif(p->>'ends_on', '')::date else cur.ends_on end;
  v.applies_to := case when p ? 'applies_to' then (select array_agg(x::uuid) from jsonb_array_elements_text(nullif(p->'applies_to', 'null')) x) else cur.applies_to end;
  if v.name is null or length(v.name) not between 2 and 60 then perform public.bad_input('offer_name'); end if;
  if v.kind not in ('percent', 'flat', 'free_days') or v.value is null
     or (v.kind = 'percent' and v.value not between 1 and 100) or (v.kind = 'flat' and v.value < 0) or (v.kind = 'free_days' and v.value not between 1 and 90) then
    perform public.bad_input('offer_value');
  end if;
  if v.starts_on is not null and v.ends_on is not null and v.ends_on < v.starts_on then perform public.bad_input('offer_dates'); end if;
  if cur.id is null then
    insert into public.offers (gym_id, name, description, kind, value, active, starts_on, ends_on, applies_to)
    values (g, v.name, v.description, v.kind, v.value, v.active, v.starts_on, v.ends_on, v.applies_to) returning id into oid;
  else
    update public.offers set name = v.name, description = v.description, kind = v.kind, value = v.value, active = v.active,
      starts_on = v.starts_on, ends_on = v.ends_on, applies_to = v.applies_to where id = cur.id;
    oid := cur.id;
  end if;
  perform public.log_activity(g, case when cur.id is null then 'offer.created' else 'offer.updated' end, 'offer', oid, p - 'id');
  return oid;
end $$;

create or replace function public.portal_branches() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null or not public.has_perm(g, 'settings') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'area', b.area, 'audience', b.audience, 'hours', b.hours,
        'active', b.active, 'manager_id', b.manager_staff_id, 'manager', (select t.name from public.staff_directory t where t.id = b.manager_staff_id),
        'members', (select count(*) from public.member_status_v s where s.branch_id = b.id and s.status not in ('inactive', 'frozen'))) order by b.active desc, b.name)
        from public.branches b where b.gym_id = g), '[]'),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', t.role) order by t.name)
        from public.staff_directory t where t.gym_id = g and t.role in ('owner', 'manager', 'front_desk')), '[]'));
end $$;

-- p: {id?, name, area?, audience unisex|women|men, hours?, manager_staff_id?}
create or replace function public.upsert_branch(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); cur public.branches; bid uuid; mgr uuid;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if p ? 'id' then
    select * into cur from public.branches where id = (p->>'id')::uuid and gym_id = g;
    if cur.id is null then perform public.forbid(); end if;
  end if;
  if length(coalesce(trim(coalesce(p->>'name', cur.name)), '')) not between 2 and 60 then perform public.bad_input('branch_name'); end if;
  if coalesce(p->>'audience', cur.audience, 'unisex') not in ('unisex', 'women', 'men') then perform public.bad_input('branch_audience'); end if;
  mgr := case when p ? 'manager_staff_id' then nullif(p->>'manager_staff_id', '')::uuid else cur.manager_staff_id end;
  if mgr is not null and not exists (select 1 from public.staff s where s.id = mgr and s.gym_id = g and s.status = 'active') then perform public.bad_input('branch_manager'); end if;
  if cur.id is null then
    insert into public.branches (gym_id, name, area, audience, hours, manager_staff_id)
    values (g, trim(p->>'name'), nullif(trim(p->>'area'), ''), coalesce(p->>'audience', 'unisex'), nullif(trim(p->>'hours'), ''), mgr) returning id into bid;
  else
    update public.branches set name = coalesce(trim(p->>'name'), name),
      area = case when p ? 'area' then nullif(trim(p->>'area'), '') else area end,
      audience = coalesce(p->>'audience', audience),
      hours = case when p ? 'hours' then nullif(trim(p->>'hours'), '') else hours end,
      manager_staff_id = mgr where id = cur.id;
    bid := cur.id;
  end if;
  perform public.log_activity(g, case when cur.id is null then 'branch.created' else 'branch.updated' end, 'branch', bid, p - 'id');
  return bid;
end $$;

create or replace function public.set_branch_active(p_branch uuid, p_active boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b public.branches;
begin
  select * into b from public.branches where id = p_branch for update;
  if b.id is null or not public.has_perm(b.gym_id, 'settings') then perform public.forbid(); end if;
  if not p_active and b.active and (select count(*) from public.branches x where x.gym_id = b.gym_id and x.active) <= 1 then
    perform public.bad_input('last_branch');
  end if;
  -- Members of a closed branch would drop out of every list: move them (or let them lapse) first.
  if not p_active and exists (select 1 from public.member_status_v s where s.branch_id = b.id and (s.status <> 'inactive' or coalesce(s.balance_paise, 0) > 0)) then
    perform public.bad_input('branch_has_members');
  end if;
  update public.branches set active = p_active where id = b.id;
  perform public.log_activity(b.gym_id, case when p_active then 'branch.activated' else 'branch.deactivated' end, 'branch', b.id, '{}');
end $$;
