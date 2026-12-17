-- Phase 8 review fixes.
-- 1. Register rate limit: count and record each IP's try under a lock, so simultaneous requests cannot all pass.
-- 2. Forget: also remove her name and phone from the activity log, staff inboxes and sign-in records.

create or replace function public.auth_register_attempt(p_ip inet) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  perform public.require_service();
  perform pg_advisory_xact_lock(hashtext('register:' || coalesce(host(p_ip), '')));
  select count(*) into n from public.signin_attempts a
  where a.reason = 'register' and a.ip is not distinct from p_ip and a.created_at > now() - interval '1 hour';
  insert into public.signin_attempts (gym_id, phone, ip, ok, reason) values (null, null, p_ip, n < 5, 'register');
  return n < 5;
end $$;

create or replace function public.member_forget(p_member uuid, p_pin text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pin_ok text; nm text; nmt text; ph10 text;
begin
  select * into m from public.members where id = p_member for update;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  pin_ok := public.check_owner_pin(m.gym_id, p_pin);
  if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;

  delete from public.member_codes where member_id = m.id;
  delete from public.member_devices where member_id = m.id;
  delete from public.code_requests where member_id = m.id;
  delete from public.approvals where member_id = m.id;
  delete from public.body_metrics where member_id = m.id;
  delete from public.workout_logs where member_id = m.id;
  delete from public.meal_logs where member_id = m.id;
  delete from public.water_logs where member_id = m.id;
  delete from public.workout_plans where member_id = m.id;
  delete from public.diet_plans where member_id = m.id;
  delete from public.member_calls where member_id = m.id;
  delete from public.automation_sent where member_id = m.id;
  delete from public.leads where member_id = m.id;
  update public.ratings set text = null, reply = null where member_id = m.id;
  update public.issues set member_id = null, photo_path = null where member_id = m.id;
  update public.pt_sessions set note = null where member_id = m.id;
  update public.activity_log set details = details - array['name', 'phone'] where entity = 'member' and entity_id = m.id;
  -- Her name and phone wherever else the gym's records quote them: her own actions in the log, log lines about a
  -- lead or code request for her, staff inbox lines, sign-in records. Names under 3 letters are left (too likely to
  -- match other words); her own log lines are relabelled whatever the name.
  update public.activity_log set actor_label = 'Deleted member' where gym_id = m.gym_id and actor_user = m.user_id;
  nmt := case when length(m.name) >= 3 then m.name end;
  nm := trim(both '"' from to_jsonb(nmt)::text);  -- as it appears inside JSON text
  ph10 := right(regexp_replace(m.phone, '\D', '', 'g'), 10);
  update public.activity_log a set details = replace(replace(a.details::text, coalesce(nm, chr(1)), 'Deleted member'), ph10, 'deleted')::jsonb
  where a.gym_id = m.gym_id and (a.details::text like '%' || ph10 || '%' or (nm is not null and a.details::text like '%' || nm || '%'));
  update public.notifications n set
    title = replace(replace(n.title, coalesce(nmt, chr(1)), 'Deleted member'), ph10, 'deleted'),
    body = replace(replace(n.body, coalesce(nmt, chr(1)), 'Deleted member'), ph10, 'deleted')
  where n.gym_id = m.gym_id
    and ((n.title || coalesce(n.body, '')) like '%' || ph10 || '%' or (nmt is not null and (n.title || coalesce(n.body, '')) like '%' || nmt || '%'));
  delete from public.signin_attempts where phone = m.phone;

  update public.members set
    name = 'Deleted member', phone = 'deleted-' || m.id, email = null, gender = null, dob = null, height_cm = null, weight_kg = null,
    goal = null, level = null, health_notes = '{}', emergency_contact = null, preferred_time = null, days_per_week = null,
    trainer_id = null, on_leaderboard = false, notify = '{}', theme = null, notes = null, photo_path = null, user_id = null, lead_id = null
  where id = m.id;
  -- Their app account (a member-only account; never one a staff row also uses). Inbox and push go with it.
  if m.user_id is not null and not exists (select 1 from public.staff s where s.user_id = m.user_id) then
    delete from auth.users where id = m.user_id;
  end if;

  perform public.log_activity(m.gym_id, 'member.forget', 'member', m.id, jsonb_build_object('member_no', m.member_no));
  return jsonb_build_object('ok', true);
end $$;
