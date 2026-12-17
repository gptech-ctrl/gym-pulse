-- Update 1.1: database side of the HQ Edge Functions (hq-create-gym, hq-invite-admin, send-reports).
-- All service-only: the functions verify the caller's token and two-step level, then pass the ids in.

-- An HQ admin's role for a given console session (no token here: the Edge Function checked aal2).
create or replace function public.hq_role_for(p_user uuid, p_session uuid) returns public.hq_role
language sql stable security definer set search_path = '' as $$
  select a.role from public.hq_admins a join public.hq_sessions s on s.admin_id = a.user_id
  where a.user_id = p_user and a.status = 'active' and s.session_id = p_session
    and s.ended_at is null and s.started_at > now() - interval '12 hours' and s.last_seen > now() - interval '30 minutes'
$$;

create or replace function public.hq_caller_can(p_user uuid, p_session uuid, p_perm text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_service();
  if not public.hq_can_role(public.hq_role_for(p_user, p_session), p_perm) then return false; end if;
  update public.hq_sessions set last_seen = now() where session_id = p_session;
  return true;
end $$;

-- Gym, first branch, default plans and checklist, gym admin (invited), subscription and audit, in one go.
create or replace function public.hq_create_gym_rows(p_actor uuid, p_session uuid, p_user uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_slug text := lower(trim(coalesce(p ->> 'slug', '')));
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_city text := trim(coalesce(p ->> 'city', ''));
  v_owner text := trim(coalesce(p -> 'owner' ->> 'name', ''));
  v_phone text := public.try_normalize_phone(p -> 'owner' ->> 'phone');
  v_email text := nullif(lower(trim(coalesce(p -> 'owner' ->> 'email', ''))), '');
  v_cycle text := p ->> 'cycle';
  v_trial boolean := coalesce((p ->> 'trial')::boolean, true);
  pl public.platform_plans; v_prefix text; g public.gyms; b uuid; s uuid; today date := public.platform_today();
begin
  perform public.require_service();
  if not public.hq_can_role(public.hq_role_for(p_actor, p_session), 'gyms.add') then raise exception 'hq_denied' using errcode = '42501'; end if;
  if p_user is null then perform public.bad_input('user_required'); end if;
  if length(v_name) not between 2 and 60 then perform public.bad_input('gym_name'); end if;
  if length(v_city) not between 2 and 40 then perform public.bad_input('city'); end if;
  if length(v_owner) not between 2 and 60 then perform public.bad_input('owner_name'); end if;
  if v_phone is null then perform public.bad_input('phone'); end if;
  if v_cycle not in ('monthly', 'yearly') then perform public.bad_input('cycle'); end if;
  select * into pl from public.platform_plans where id = nullif(p ->> 'plan_id', '')::uuid and on_sale;
  if pl.id is null then perform public.bad_input('bad_plan'); end if;
  if not public.slug_available(v_slug) then
    if v_slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' then raise exception 'slug_taken'; end if;
    perform public.bad_input('slug');
  end if;

  v_prefix := upper(left(array_to_string(array(
                select left(w, 1) from regexp_split_to_table(regexp_replace(v_name, '[^A-Za-z0-9 ]', '', 'g'), '\s+') w where w <> ''), ''), 3));
  if length(v_prefix) < 2 then v_prefix := upper(left(regexp_replace(v_name, '[^A-Za-z0-9]', '', 'g'), 2)); end if;
  if length(v_prefix) < 2 then v_prefix := 'GP'; end if;

  perform set_config('gp.actor', p_actor::text, true);
  perform public.system_mode();
  begin
    insert into public.gyms (slug, name, short_name, phone, whatsapp, address, city, member_no_prefix, status_v2, trial_ends_at)
    values (v_slug, v_name, left(v_name, 20), v_phone, v_phone, v_city, v_city, v_prefix,
            case when v_trial then 'trial' else 'active' end::public.gym_status, null)
    returning * into g;
  exception when unique_violation then
    raise exception 'slug_taken';
  end;

  insert into public.branches (gym_id, name, area) values (g.id, v_name, v_city) returning id into b;
  insert into public.staff (gym_id, user_id, name, phone, email, role, permissions, status)
  values (g.id, p_user, v_owner, v_phone, v_email, 'owner', '{}', 'invited') returning id into s;
  insert into public.staff_branches (staff_id, branch_id) values (s, b);
  update public.branches set manager_staff_id = s where id = b;

  insert into public.plans (gym_id, name, kind, price_paise, duration_months, sort) values
    (g.id, 'Monthly', 'membership', 150000, 1, 1), (g.id, 'Quarterly', 'membership', 399900, 3, 2),
    (g.id, 'Half-yearly', 'membership', 749900, 6, 3), (g.id, 'Yearly', 'membership', 1299900, 12, 4);
  insert into public.checklist_tasks (gym_id, branch_id, name, slot, assignee_role, proof, sort) values
    (g.id, b, 'Lights, AC and music on', 'opening', 'trainer', 'none', 1),
    (g.id, b, 'Cables, pins and benches safe', 'opening', 'trainer', 'none', 2),
    (g.id, b, 'Washrooms clean and stocked', 'opening', 'housekeeping', 'photo', 3),
    (g.id, b, 'Dumbbells racked', 'closing', 'trainer', 'none', 4),
    (g.id, b, 'Lights, AC off and doors locked', 'closing', 'trainer', 'none', 5);

  -- The insert trigger made a Growth subscription; set the chosen plan. On trial: invoice on the trial's last day.
  -- Paid from day one: the first invoice is raised today.
  update public.gym_subscriptions set plan_id = pl.id, cycle = v_cycle,
    price_paise = case when v_cycle = 'yearly' then pl.yearly_paise else pl.monthly_paise end,
    trial_ends_on = case when v_trial then today + pl.trial_days end, paid_till = null,
    next_invoice_on = case when v_trial then today + pl.trial_days else today end, updated_at = now()
  where gym_id = g.id;

  perform public.platform_log('gym.added', g.id, g.name, jsonb_build_object('via', 'hq', 'slug', v_slug, 'plan', pl.name, 'cycle', v_cycle, 'trial', v_trial));
  perform set_config('gp.actor', '', true);
  return jsonb_build_object('gym_id', g.id, 'slug', v_slug, 'gym_code', g.gym_code, 'staff_id', s);
end $$;

-- Self sign-up (/register/) shows up in the audit too.
create or replace function public.gyms_init_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.platform_init_gym(new.id, false);
  if coalesce(current_setting('gp.actor', true), '') = '' then
    perform public.platform_log('gym.added', new.id, new.name, jsonb_build_object('via', 'signup', 'slug', new.slug));
  end if;
  return null;
end $$;

-- ---------- Scheduled report emails (send-reports) ----------
create or replace function public.report_schedules_all() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_service();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'gym_id', r.gym_id, 'gym', g.name, 'timezone', g.timezone,
      'report', r.report, 'frequency', r.frequency, 'branch_id', r.branch_id, 'emails', to_jsonb(r.emails),
      'staff_email', s.email, 'staff_name', s.name, 'last_sent_on', r.last_sent_on) order by r.created_at)
    from public.report_schedules r join public.staff s on s.id = r.staff_id join public.gyms g on g.id = r.gym_id
    where s.status = 'active' and public.gym_is_usable(g.id) and public.gym_feature(g.id, 'scheduled_reports')), '[]');
end $$;

-- Runs one report as the staff member who scheduled it (their permissions and branches apply).
create or replace function public.report_run_service(p_schedule uuid, p_from date, p_to date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.report_schedules; s public.staff; out jsonb;
begin
  perform public.require_service();
  select * into r from public.report_schedules where id = p_schedule;
  if r.id is null or not (r.report = any(public.report_names())) then perform public.bad_input('bad_report'); end if;
  select * into s from public.staff where id = r.staff_id;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', s.user_id, 'role', 'authenticated')::text, true);
  if r.report in ('attendance_daily', 'attendance_weekly', 'attendance_monthly') then
    execute format('select public.report_%s($1, $2, $3)', r.report) into out using r.gym_id, r.branch_id, p_from;
  else
    execute format('select public.report_%s($1, $2, $3, $4)', r.report) into out using r.gym_id, r.branch_id, p_from, p_to;
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);
  return out;
end $$;

create or replace function public.report_mark_sent(p_schedule uuid, p_day date) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_service();
  update public.report_schedules set last_sent_on = p_day where id = p_schedule;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'hq_role_for', 'hq_caller_can', 'hq_create_gym_rows', 'gyms_init_subscription', 'report_schedules_all', 'report_run_service', 'report_mark_sent')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;

-- Hosted: pg_cron + pg_net call send-reports every hour (URL in Vault as 'send_reports_url', key 'service_role_key';
-- docs/DEPLOY.md). It sends nothing until RESEND_API_KEY is set on the function.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') or not exists (select from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net not available: report emails not scheduled';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule('gympulse-send-reports', '5 * * * *', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_reports_url'),
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
      body := '{}'::jsonb)
    where exists (select 1 from public.report_schedules)
      and exists (select 1 from vault.decrypted_secrets where name = 'send_reports_url')
  $job$);
end $$;
