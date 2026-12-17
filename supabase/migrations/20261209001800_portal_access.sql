-- Owner portal: app codes (rules, requests, sign-in alerts, log) and approvals.

-- Who may give codes: `codes` in the branch, and (unless owner) a role listed in gyms.rules.code_givers when that is set.
create or replace function public.can_give_codes(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm_in_branch(b, 'codes') and exists (
    select 1 from public.branches br join public.gyms g on g.id = br.gym_id
    join public.staff s on s.gym_id = g.id and s.user_id = (select auth.uid()) and s.status = 'active'
    where br.id = b and (s.role = 'owner' or not (g.rules ? 'code_givers') or (g.rules->'code_givers') ? s.role::text))
$$;

create or replace function public.issue_member_code(p_member uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; code text;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.can_give_codes(m.branch_id) then perform public.forbid(); end if;
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  update public.member_codes set revoked_at = now() where member_id = m.id and revoked_at is null;
  insert into public.member_codes (gym_id, member_id, code_hash, last2, created_by)
  values (m.gym_id, m.id, extensions.crypt(code, extensions.gen_salt('bf')), right(code, 2), public.my_staff_id(m.gym_id));
  update public.code_requests set status = 'issued', handled_by = public.my_staff_id(m.gym_id)
  where member_id = m.id and status in ('open','verified');
  perform public.log_activity(m.gym_id, 'code.issued', 'member', m.id, jsonb_build_object('last2', right(code, 2)));
  return code;
end $$;

create or replace function public.reset_member_devices(p_member uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.can_give_codes(m.branch_id) then perform public.forbid(); end if;
  update public.member_devices set revoked_at = now() where member_id = m.id and revoked_at is null;
  perform public.log_activity(m.gym_id, 'code.devices_reset', 'member', m.id, '{}');
end $$;

-- Owner/settings: phones per code (1–3) and which roles may give codes.
create or replace function public.set_code_rules(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); n int; givers jsonb;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if p ? 'devices_per_code' then
    n := (p->>'devices_per_code')::int;
    if n is null or n not between 1 and 3 then perform public.bad_input('devices_per_code'); end if;
    update public.gyms set devices_per_code = n where id = g;
  end if;
  if p ? 'code_givers' then
    givers := p->'code_givers';
    if jsonb_typeof(givers) <> 'array' or exists (select 1 from jsonb_array_elements_text(givers) r where r not in ('manager', 'front_desk', 'trainer')) then
      perform public.bad_input('code_givers');
    end if;
    update public.gyms set rules = rules || jsonb_build_object('code_givers', givers) where id = g;
  end if;
  perform public.log_activity(g, 'settings.code_rules', 'gym', g, p);
end $$;

-- verified (called them) | rejected | sent (code shared). Needs `codes` for the member's branch, or the gym for non-members.
create or replace function public.code_request_handle(p_request uuid, p_action text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r public.code_requests; b uuid;
begin
  select * into r from public.code_requests where id = p_request for update;
  if r.id is null then perform public.forbid(); end if;
  select branch_id into b from public.members where id = r.member_id;
  if (b is not null and not public.can_give_codes(b)) or (b is null and not public.has_perm(r.gym_id, 'codes')) then perform public.forbid(); end if;
  if not (p_action = 'verified' and r.status = 'open' or p_action = 'rejected' and r.status in ('open', 'verified') or p_action = 'sent' and r.status = 'issued') then
    perform public.bad_input('bad_action');
  end if;
  update public.code_requests set status = p_action, handled_by = public.my_staff_id(r.gym_id) where id = r.id;
  perform public.log_activity(r.gym_id, 'code.request_' || p_action, 'code_request', r.id, jsonb_build_object('phone', r.phone));
end $$;

-- "Reset code" on a sign-in alert: new code, every phone signed out, the alert closed. Returns the new code (shown once).
create or replace function public.device_alert_reset(p_approval uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare a public.approvals; code text;
begin
  select * into a from public.approvals where id = p_approval for update;
  if a.id is null or a.kind <> 'device' or a.member_id is null then perform public.forbid(); end if;
  if a.status <> 'open' then raise exception 'already_decided'; end if;
  code := public.issue_member_code(a.member_id);
  perform public.reset_member_devices(a.member_id);
  update public.approvals set status = 'rejected', decided_by = public.my_staff_id(a.gym_id), decided_at = now(), decision_note = 'Code reset'
   where id = a.id;
  perform public.log_activity(a.gym_id, 'approval.code_reset', 'approval', a.id, '{}');
  return code;
end $$;

create or replace function public.portal_codes(p_branch uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym(); br uuid[] := public.portal_scope(p_branch); gy public.gyms;
begin
  if g is null or not public.has_perm(g, 'codes') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into gy from public.gyms where id = g;
  return jsonb_build_object(
    'rules', jsonb_build_object('devices_per_code', gy.devices_per_code,
      'code_givers', coalesce(gy.rules->'code_givers', '["manager","front_desk","trainer"]'::jsonb)),
    'can_edit_rules', public.has_perm(g, 'settings'),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'member_id', m.id, 'name', m.name, 'no', m.member_no, 'phone', m.phone,
          'device_label', a.payload->>'device_label', 'created_at', a.created_at,
          'devices', (select count(*) from public.member_devices d where d.member_id = m.id and d.revoked_at is null)) order by a.created_at desc)
        from public.approvals a join public.members m on m.id = a.member_id
        where a.gym_id = g and a.kind = 'device' and a.status = 'open' and m.branch_id = any(br)), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'member_id', r.member_id, 'name', coalesce(m.name, r.name), 'no', m.member_no,
          'phone', r.phone, 'status', r.status, 'created_at', r.created_at) order by r.created_at desc)
        from public.code_requests r left join public.members m on m.id = r.member_id
        where r.gym_id = g and r.status in ('open', 'verified', 'issued') and r.created_at > now() - interval '14 days'
          and (m.id is null or m.branch_id = any(br))), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'who', l.actor_label, 'action', l.action, 'member', m.name,
          'last2', l.details->>'last2') order by l.at desc)
        from (select * from public.activity_log l0 where l0.gym_id = g and l0.action like 'code.%' order by l0.at desc limit 30) l
        left join public.members m on m.id = l.entity_id
        where m.id is null or m.branch_id = any(br)), '[]'));
end $$;

create or replace function public.portal_approvals(p_branch uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym(); br uuid[] := public.portal_scope(p_branch); desk boolean;
begin
  if g is null or not public.is_desk_staff(g) then raise exception 'forbidden' using errcode = '42501'; end if;
  desk := public.my_staff_role(g) = 'front_desk';
  return (with items as (
      select a.*, coalesce(m.name, st.name) as who, m.member_no
      from public.approvals a
      left join public.members m on m.id = a.member_id
      left join public.staff_directory st on st.id = a.staff_id
      where a.gym_id = g and a.status = 'open' and (a.branch_id is null or a.branch_id = any(br)))
    select jsonb_build_object(
      'counts', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) as n from items group by kind) c), '{}'),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'member_id', i.member_id, 'staff_id', i.staff_id,
            'name', i.who, 'no', i.member_no, 'created_at', i.created_at,
            'plan_id', i.payload->>'plan_id', 'plan_name', i.payload->>'plan_name', 'price_paise', (i.payload->>'price_paise')::int,
            'from', i.payload->>'from', 'to', i.payload->>'to', 'reason', i.payload->>'reason', 'device_label', i.payload->>'device_label',
            'cover', (select t.name from public.staff_directory t where t.id = (i.payload->>'cover_staff_id')::uuid),
            'can_decide', not (desk and i.kind = 'leave')) order by i.created_at) from items i), '[]')));
end $$;
