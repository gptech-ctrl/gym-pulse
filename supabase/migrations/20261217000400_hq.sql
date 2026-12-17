-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2): the HQ console's functions, billing jobs and the gym side of it.
-- Every HQ function checks hq_can() (§2.7) and writes platform_audit in the same transaction. Jobs act as System.

-- Audit actor: the HQ admin calling; else one named by a trusted caller (gp.actor, set by service-only functions);
-- else the gym admin calling (tickets); else System.
create or replace function public.platform_log(p_action text, p_gym uuid, p_target text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := coalesce((select auth.uid()), nullif(current_setting('gp.actor', true), '')::uuid);
  a public.hq_admins; s public.staff; nm text; rl text; ip inet;
  h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
begin
  select * into a from public.hq_admins where user_id = uid;
  if a.user_id is not null then nm := a.name; rl := a.role::text;
  else
    select * into s from public.staff where user_id = uid and (p_gym is null or gym_id = p_gym) limit 1;
    if s.id is not null then nm := s.name; rl := 'Gym admin'; else nm := 'System'; rl := 'System'; uid := null; end if;
  end if;
  begin ip := nullif(trim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), '')::inet;
  exception when others then ip := null; end;
  insert into public.platform_audit (actor_user, actor_name, actor_role, action, gym_id, target, details, ip, user_agent)
  values (uid, nm, rl, p_action, p_gym, p_target, coalesce(p_details, '{}'), ip, left(h ->> 'user-agent', 300));
end $$;

create or replace function public.hq_require(p text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.hq_can(p) then raise exception 'hq_denied' using errcode = '42501'; end if;
end $$;

-- Monthly value of a subscription (yearly ÷ 12).
create or replace function public.sub_mrr(s public.gym_subscriptions) returns int
language sql immutable set search_path = '' as $$
  select case when s.cycle = 'yearly' then round(s.price_paise / 12.0)::int else s.price_paise end
$$;

create or replace function public.platform_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- ---------- HQ sessions ----------
-- After the two-step check: opens the HQ session (12 h, 30 min idle) and activates an invited admin.
create or replace function public.hq_session_begin() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a public.hq_admins; sid uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  select * into a from public.hq_admins where user_id = (select auth.uid());
  if a.user_id is null or a.status = 'disabled' then raise exception 'hq_denied' using errcode = '42501'; end if;
  if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' then raise exception 'mfa_required' using errcode = '42501'; end if;
  if sid is null then raise exception 'no_session' using errcode = '22023'; end if;
  insert into public.hq_sessions (session_id, admin_id) values (sid, a.user_id)
  on conflict (session_id) do update set last_seen = now() where public.hq_sessions.ended_at is null;
  update public.hq_admins set status = 'active', last_sign_in_at = now() where user_id = a.user_id;
  if not exists (select 1 from public.platform_audit where action = 'sign_in' and actor_user = a.user_id and details ->> 'session' = sid::text) then
    perform public.platform_log('sign_in', null, a.email, jsonb_build_object('session', sid));
  end if;
  return jsonb_build_object('role', a.role, 'name', a.name, 'email', a.email,
    'expires_at', (select started_at + interval '12 hours' from public.hq_sessions where session_id = sid));
end $$;

create or replace function public.hq_touch() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sid uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid; r public.hq_role := public.hq_role();
begin
  if r is null then return jsonb_build_object('ok', false); end if;
  update public.hq_sessions set last_seen = now() where session_id = sid;
  return jsonb_build_object('ok', true, 'role', r,
    'expires_at', (select started_at + interval '12 hours' from public.hq_sessions where session_id = sid));
end $$;

create or replace function public.hq_session_end() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare sid uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  update public.hq_sessions set ended_at = now() where session_id = sid and admin_id = (select auth.uid()) and ended_at is null;
  if found then perform public.platform_log('sign_out', null, null, '{}'); end if;
  update public.hq_support_sessions set ended_at = now() where admin_id = (select auth.uid()) and ended_at is null;
end $$;

-- Failed HQ sign-ins (callable signed out). Only real admin emails are logged, at most 20 an hour each.
create or replace function public.hq_log_signin_failed(p_email text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.hq_admins;
begin
  select * into a from public.hq_admins where email = lower(trim(p_email));
  if a.user_id is null then return; end if;
  if (select count(*) from public.platform_audit where action = 'sign_in.failed' and target = a.email and at > now() - interval '1 hour') >= 20 then return; end if;
  perform public.platform_log('sign_in.failed', null, a.email, '{}');
end $$;

-- ---------- Overview, gyms, usage ----------
create or replace function public.hq_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := public.platform_today(); r jsonb;
begin
  perform public.hq_require('gyms.view');
  select jsonb_build_object(
    'kpis', jsonb_build_object(
      'active', (select count(*) from public.gyms where status_v2 = 'active'),
      'trial', (select count(*) from public.gyms where status_v2 = 'trial'),
      'mrr_paise', (select coalesce(sum(public.sub_mrr(s)), 0) from public.gym_subscriptions s join public.gyms g on g.id = s.gym_id
                    where g.status_v2 in ('active', 'overdue', 'read_only')),
      'overdue_paise', (select coalesce(sum(amount_paise + gst_paise), 0) from public.platform_invoices where status = 'overdue'
                        or (status = 'open' and due_on < today)),
      'members', (select count(*) from public.members),
      'branches', (select count(*) from public.branches),
      'checkins_30d', (select count(*) from public.checkins where day > today - 30),
      'open_tickets', (select count(*) from public.support_tickets where status <> 'solved')),
    'mrr_6m', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'mrr_paise',
                 (select coalesce(sum(public.sub_mrr(s)), 0) from public.gym_subscriptions s join public.gyms g on g.id = s.gym_id
                  where g.created_at < m + interval '1 month' and g.status_v2 <> 'trial')) order by m)
               from generate_series(date_trunc('month', today) - interval '5 months', date_trunc('month', today), interval '1 month') m),
    'by_plan', (select coalesce(jsonb_agg(jsonb_build_object('plan', p.name, 'gyms', (select count(*) from public.gym_subscriptions s where s.plan_id = p.id)) order by p.sort), '[]')
                from public.platform_plans p),
    'attention', (select coalesce(jsonb_agg(x order by x ->> 'kind', x ->> 'name'), '[]') from (
        select jsonb_build_object('kind', 'overdue', 'gym_id', g.id, 'name', g.name, 'gym_code', g.gym_code, 'status', g.status_v2) x
        from public.gyms g where g.status_v2 in ('overdue', 'read_only')
        union all
        select jsonb_build_object('kind', 'trial_ending', 'gym_id', g.id, 'name', g.name, 'gym_code', g.gym_code, 'date', s.trial_ends_on)
        from public.gyms g join public.gym_subscriptions s on s.gym_id = g.id where g.status_v2 = 'trial' and s.trial_ends_on <= today + 3
        union all
        select jsonb_build_object('kind', 'disabled', 'gym_id', g.id, 'name', g.name, 'gym_code', g.gym_code, 'reason', g.status_reason)
        from public.gyms g where g.status_v2 = 'disabled'
        union all
        select jsonb_build_object('kind', 'low_use', 'gym_id', g.id, 'name', g.name, 'gym_code', g.gym_code,
                                  'checkins', (select count(*) from public.checkins c where c.gym_id = g.id and c.day > today - 30))
        from public.gyms g where g.status_v2 in ('active', 'trial')
          and (select count(*) from public.checkins c where c.gym_id = g.id and c.day > today - 30) < 100) t),
    'latest', (select coalesce(jsonb_agg(to_jsonb(a) - 'ip' - 'user_agent' order by a.at desc), '[]')
               from (select * from public.platform_audit order by at desc limit 8) a)
  ) into r;
  return r;
end $$;

create or replace function public.hq_gyms(p_q text, p_status text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(trim(coalesce(p_q, '')));
begin
  perform public.hq_require('gyms.view');
  return coalesce((select jsonb_agg(x order by x ->> 'gym_code') from (
    select jsonb_build_object(
      'id', g.id, 'gym_code', g.gym_code, 'slug', g.slug, 'name', g.name, 'city', g.city, 'status', g.status_v2,
      'status_reason', g.status_reason,
      'owner', (select jsonb_build_object('name', s.name, 'phone', s.phone, 'email', s.email) from public.staff s
                where s.gym_id = g.id and s.role = 'owner' order by s.created_at limit 1),
      'plan', p.name, 'cycle', sub.cycle, 'price_paise', sub.price_paise, 'paid_till', sub.paid_till,
      'trial_ends_on', sub.trial_ends_on, 'next_invoice_on', sub.next_invoice_on,
      'members', (select count(*) from public.members m where m.gym_id = g.id),
      'last_active', (select max(al.at) from public.activity_log al where al.gym_id = g.id)) x
    from public.gyms g left join public.gym_subscriptions sub on sub.gym_id = g.id left join public.platform_plans p on p.id = sub.plan_id
    where (p_status is null or p_status = '' or p_status = 'all' or g.status_v2::text = p_status)
      and (q = '' or lower(g.name) like '%' || q || '%' or lower(coalesce(g.city, '')) like '%' || q || '%'
           or lower(g.gym_code) like '%' || q || '%' or lower(g.slug) like '%' || q || '%'
           or exists (select 1 from public.staff s where s.gym_id = g.id and s.role = 'owner'
                      and (lower(s.name) like '%' || q || '%' or s.phone like '%' || q || '%' or lower(coalesce(s.email, '')) like '%' || q || '%')))
  ) t), '[]');
end $$;

create or replace function public.hq_gym(p_gym uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.gyms; sub public.gym_subscriptions; p public.platform_plans;
begin
  perform public.hq_require('gyms.view');
  select * into g from public.gyms where id = p_gym;
  if g.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  select * into sub from public.gym_subscriptions where gym_id = g.id;
  select * into p from public.platform_plans where id = sub.plan_id;
  return jsonb_build_object(
    'id', g.id, 'gym_code', g.gym_code, 'slug', g.slug, 'name', g.name, 'city', g.city, 'status', g.status_v2,
    'status_reason', g.status_reason, 'note', g.hq_note, 'customer_since', g.created_at,
    'owner', (select jsonb_build_object('name', s.name, 'phone', s.phone, 'email', s.email) from public.staff s
              where s.gym_id = g.id and s.role = 'owner' order by s.created_at limit 1),
    'subscription', jsonb_build_object('plan_id', p.id, 'plan', p.name, 'cycle', sub.cycle, 'price_paise', sub.price_paise,
       'mrr_paise', public.sub_mrr(sub), 'trial_ends_on', sub.trial_ends_on, 'paid_till', sub.paid_till, 'next_invoice_on', sub.next_invoice_on,
       'pending_plan', (select pp.name from public.platform_plans pp where pp.id = sub.pending_plan_id), 'pending_cycle', sub.pending_cycle),
    'usage', jsonb_build_object(
       'members', jsonb_build_object('used', public.gym_usage(g.id, 'members'), 'limit', public.gym_limit(g.id, 'members')),
       'branches', jsonb_build_object('used', public.gym_usage(g.id, 'branches'), 'limit', public.gym_limit(g.id, 'branches')),
       'staff', jsonb_build_object('used', public.gym_usage(g.id, 'staff'), 'limit', public.gym_limit(g.id, 'staff'))),
    'features', public.gym_features(g.id), 'feature_overrides', g.feature_overrides, 'plan_features', p.features,
    'last_active', (select max(al.at) from public.activity_log al where al.gym_id = g.id),
    'invoices', (select coalesce(jsonb_agg(to_jsonb(i) order by i.issued_on desc), '[]') from public.platform_invoices i where i.gym_id = g.id));
end $$;

create or replace function public.hq_set_gym_status(p_gym uuid, p_status public.gym_status, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; reason text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  perform public.hq_require('gyms.status');
  select * into g from public.gyms where id = p_gym for update;
  if g.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if p_status = 'disabled' and reason is null then raise exception 'reason_required' using errcode = '22023'; end if;
  if g.status_v2 = p_status then return jsonb_build_object('status', p_status); end if;
  perform public.system_mode();
  update public.gyms set status_v2 = p_status, status_reason = case when p_status in ('active', 'trial') then null else reason end where id = g.id;
  perform public.platform_log(case p_status when 'disabled' then 'gym.disabled' when 'active' then 'gym.enabled'
                                            when 'read_only' then 'gym.read_only' else 'gym.status' end,
                              g.id, g.name, jsonb_build_object('from', g.status_v2, 'to', p_status, 'reason', reason));
  return jsonb_build_object('status', p_status);
end $$;

create or replace function public.hq_extend_trial(p_gym uuid, p_days int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sub public.gym_subscriptions; g public.gyms; new_end date;
begin
  perform public.hq_require('billing');
  if p_days is null or p_days not between 1 and 60 then raise exception 'bad_days' using errcode = '22023'; end if;
  select * into g from public.gyms where id = p_gym for update;
  select * into sub from public.gym_subscriptions where gym_id = p_gym for update;
  if sub.gym_id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if sub.paid_till is not null and sub.paid_till >= public.platform_today() then raise exception 'not_on_trial' using errcode = '22023'; end if;
  new_end := greatest(coalesce(sub.trial_ends_on, public.platform_today()), public.platform_today()) + p_days;
  perform public.system_mode();
  update public.gym_subscriptions set trial_ends_on = new_end, next_invoice_on = new_end, updated_at = now() where gym_id = p_gym;
  -- Unpaid trial invoices are withdrawn; the gym is back on trial.
  update public.platform_invoices set status = 'written_off' where gym_id = p_gym and status in ('open', 'overdue') and plan_id is not null and sub.paid_till is null;
  update public.gyms set status_v2 = 'trial', status_reason = null where id = p_gym and status_v2 <> 'trial';
  perform public.platform_log('trial.extended', p_gym, g.name, jsonb_build_object('days', p_days, 'trial_ends_on', new_end));
  return jsonb_build_object('trial_ends_on', new_end);
end $$;

create or replace function public.hq_set_features(p_gym uuid, p_features jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; k text; before jsonb; after jsonb := '{}';
begin
  perform public.hq_require('plans');
  select * into g from public.gyms where id = p_gym for update;
  if g.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  before := public.gym_features(g.id);
  for k in select jsonb_object_keys(coalesce(p_features, '{}')) loop
    if k not in ('events', 'diet', 'leads', 'multi_branch', 'scheduled_reports') or jsonb_typeof(p_features -> k) <> 'boolean' then
      raise exception 'bad_feature' using errcode = '22023';
    end if;
    after := after || jsonb_build_object(k, p_features -> k);
  end loop;
  perform public.system_mode();
  update public.gyms set feature_overrides = after where id = g.id;
  for k in select key from jsonb_each(public.gym_features(g.id)) loop
    if (public.gym_features(g.id) -> k) is distinct from (before -> k) then
      perform public.platform_log(case when (public.gym_features(g.id) ->> k)::boolean then 'feature.on' else 'feature.off' end, g.id, k, '{}');
    end if;
  end loop;
  return public.gym_features(g.id);
end $$;

create or replace function public.hq_set_note(p_gym uuid, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not (public.hq_can('support') or public.hq_can('billing')) then raise exception 'hq_denied' using errcode = '42501'; end if;
  perform public.system_mode();
  update public.gyms set hq_note = nullif(left(trim(coalesce(p_note, '')), 2000), '') where id = p_gym;
  if not found then raise exception 'not_found' using errcode = '22023'; end if;
  perform public.platform_log('note.updated', p_gym, null, '{}');
end $$;

create or replace function public.hq_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := public.platform_today();
begin
  perform public.hq_require('gyms.view');
  return jsonb_build_object(
    'gyms', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'gym_code', g.gym_code, 'name', g.name, 'status', g.status_v2,
        'members', public.gym_usage(g.id, 'members'), 'members_limit', public.gym_limit(g.id, 'members'),
        'branches', public.gym_usage(g.id, 'branches'), 'branches_limit', public.gym_limit(g.id, 'branches'),
        'staff', public.gym_usage(g.id, 'staff'), 'staff_limit', public.gym_limit(g.id, 'staff'),
        'checkins_30d', (select count(*) from public.checkins c where c.gym_id = g.id and c.day > today - 30),
        'storage_mb', null,
        'last_active', (select max(al.at) from public.activity_log al where al.gym_id = g.id)) order by g.gym_code)
      from public.gyms g), '[]'),
    'platform', (select to_jsonb(m) from public.platform_metrics_daily m order by day desc limit 1),
    'push_today', (select count(*) from public.notifications n where n.created_at >= today::timestamptz));
end $$;

-- ---------- Subscriptions, invoices, payments ----------
create or replace function public.hq_subscriptions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('gyms.view');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'gym_id', g.id, 'gym_code', g.gym_code, 'name', g.name, 'status', g.status_v2,
      'plan_id', p.id, 'plan', p.name, 'cycle', s.cycle, 'price_paise', s.price_paise, 'mrr_paise', public.sub_mrr(s),
      'trial_ends_on', s.trial_ends_on, 'paid_till', s.paid_till, 'next_invoice_on', s.next_invoice_on,
      'pending_plan', (select pp.name from public.platform_plans pp where pp.id = s.pending_plan_id), 'pending_cycle', s.pending_cycle,
      'due_paise', (select coalesce(sum(i.amount_paise + i.gst_paise), 0) from public.platform_invoices i where i.gym_id = g.id and i.status in ('open', 'overdue')))
    order by g.gym_code)
    from public.gym_subscriptions s join public.gyms g on g.id = s.gym_id join public.platform_plans p on p.id = s.plan_id), '[]');
end $$;

create or replace function public.hq_invoices(p_status text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('gyms.view');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'invoice_no', i.invoice_no, 'gym_id', g.id, 'gym', g.name, 'gym_code', g.gym_code,
      'issued_on', i.issued_on, 'due_on', i.due_on, 'period_from', i.period_from, 'period_to', i.period_to,
      'amount_paise', i.amount_paise, 'gst_paise', i.gst_paise, 'status', i.status, 'paid_on', i.paid_on,
      'plan', (select p.name from public.platform_plans p where p.id = i.plan_id),
      'paid_by', (select string_agg(pp.method || coalesce(' ' || pp.reference, ''), ', ') from public.platform_payments pp where pp.invoice_id = i.id),
      'owner_email', (select s.email from public.staff s where s.gym_id = g.id and s.role = 'owner' order by s.created_at limit 1),
      'owner_phone', (select s.phone from public.staff s where s.gym_id = g.id and s.role = 'owner' order by s.created_at limit 1))
    order by i.issued_on desc, i.invoice_no desc)
    from public.platform_invoices i join public.gyms g on g.id = i.gym_id
    where p_status is null or p_status in ('', 'all') or i.status = p_status), '[]');
end $$;

-- Change a gym's plan from its next invoice (immediately while it is on trial).
create or replace function public.hq_change_plan(p_gym uuid, p_plan uuid, p_cycle text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare sub public.gym_subscriptions; p public.platform_plans; g public.gyms;
begin
  perform public.hq_require('billing');
  if p_cycle not in ('monthly', 'yearly') then raise exception 'bad_cycle' using errcode = '22023'; end if;
  select * into sub from public.gym_subscriptions where gym_id = p_gym for update;
  select * into p from public.platform_plans where id = p_plan;
  select * into g from public.gyms where id = p_gym;
  if sub.gym_id is null or p.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if not p.on_sale and p.id <> sub.plan_id then raise exception 'plan_not_on_sale' using errcode = '22023'; end if;
  if g.status_v2 = 'trial' and sub.paid_till is null then
    update public.gym_subscriptions set plan_id = p.id, cycle = p_cycle,
      price_paise = case when p_cycle = 'yearly' then p.yearly_paise else p.monthly_paise end,
      pending_plan_id = null, pending_cycle = null, updated_at = now() where gym_id = p_gym;
  else
    update public.gym_subscriptions set pending_plan_id = p.id, pending_cycle = p_cycle, updated_at = now() where gym_id = p_gym;
  end if;
  perform public.platform_log('plan.changed', p_gym, g.name, jsonb_build_object('plan', p.name, 'cycle', p_cycle,
    'from_plan', (select pp.name from public.platform_plans pp where pp.id = sub.plan_id), 'from_cycle', sub.cycle,
    'effective', case when g.status_v2 = 'trial' and sub.paid_till is null then 'now' else 'next_invoice' end));
  return jsonb_build_object('plan', p.name, 'cycle', p_cycle);
end $$;

create or replace function public.next_invoice_no() returns text
language sql volatile security definer set search_path = '' as $$
  select (select ps.invoice_prefix from public.platform_settings ps where ps.id = 1) || lpad(nextval('public.platform_invoice_seq')::text, 4, '0')
$$;

create unique index platform_payments_reference_uq on public.platform_payments (gym_id, lower(reference)) where reference is not null;

-- Record a payment: pays open/overdue invoices oldest first, re-enables the gym and moves the dates.
create or replace function public.hq_record_payment(p_gym uuid, p_amount_paise int, p_method text, p_reference text, p_received_on date)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; sub public.gym_subscriptions; inv public.platform_invoices; left_paise int := p_amount_paise;
  paid_count int := 0; pay_id uuid; till date; ref text := nullif(trim(coalesce(p_reference, '')), '');
begin
  perform public.hq_require('billing');
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if p_method not in ('upi', 'bank', 'cheque', 'cash', 'online') then raise exception 'bad_method' using errcode = '22023'; end if;
  if p_received_on is null or p_received_on > public.platform_today() then raise exception 'bad_date' using errcode = '22023'; end if;
  select * into g from public.gyms where id = p_gym for update;
  select * into sub from public.gym_subscriptions where gym_id = p_gym for update;
  if g.id is null or sub.gym_id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if ref is not null and exists (select 1 from public.platform_payments where gym_id = p_gym and lower(reference) = lower(ref)) then
    raise exception 'duplicate_payment' using errcode = '22023';
  end if;
  perform public.system_mode();

  insert into public.platform_payments (gym_id, amount_paise, method, reference, received_on, recorded_by)
  values (p_gym, p_amount_paise, p_method, ref, p_received_on, (select auth.uid())) returning id into pay_id;

  till := sub.paid_till;
  for inv in select * from public.platform_invoices where gym_id = p_gym and status in ('open', 'overdue') order by due_on, invoice_no loop
    exit when left_paise < inv.amount_paise + inv.gst_paise;
    update public.platform_invoices set status = 'paid', paid_on = p_received_on where id = inv.id;
    update public.platform_payments set invoice_id = coalesce(invoice_id, inv.id) where id = pay_id;
    left_paise := left_paise - inv.amount_paise - inv.gst_paise;
    paid_count := paid_count + 1;
    till := greatest(coalesce(till, inv.period_to), inv.period_to);
  end loop;
  if paid_count = 0 then
    -- Paid ahead with nothing open: one more cycle from paid-till (or today).
    till := coalesce(greatest(sub.paid_till, public.platform_today() - 1), public.platform_today() - 1)
            + case when sub.cycle = 'yearly' then interval '1 year' else interval '1 month' end;
  end if;
  update public.gym_subscriptions set paid_till = till, next_invoice_on = till + 1, trial_ends_on = null, updated_at = now() where gym_id = p_gym;

  perform public.platform_log('payment.recorded', p_gym, g.name,
    jsonb_build_object('amount_paise', p_amount_paise, 'method', p_method, 'reference', ref, 'invoices_paid', paid_count));
  if g.status_v2 <> 'active' and not exists (select 1 from public.platform_invoices where gym_id = p_gym and status in ('open', 'overdue') and due_on < public.platform_today()) then
    update public.gyms set status_v2 = 'active', status_reason = null where id = p_gym;
    perform public.platform_log('gym.enabled', p_gym, g.name, jsonb_build_object('from', g.status_v2, 'to', 'active', 'reason', 'payment'));
  end if;
  return jsonb_build_object('payment_id', pay_id, 'invoices_paid', paid_count, 'paid_till', till);
end $$;

create or replace function public.hq_send_reminder(p_invoice uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare i public.platform_invoices; g public.gyms; o public.staff;
begin
  perform public.hq_require('billing');
  select * into i from public.platform_invoices where id = p_invoice;
  if i.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  select * into g from public.gyms where id = i.gym_id;
  select * into o from public.staff where gym_id = g.id and role = 'owner' order by created_at limit 1;
  perform public.platform_log('reminder.sent', g.id, i.invoice_no, jsonb_build_object('by', 'admin'));
  return jsonb_build_object('invoice_no', i.invoice_no, 'amount_paise', i.amount_paise + i.gst_paise, 'due_on', i.due_on,
                            'gym', g.name, 'email', o.email, 'phone', o.phone);
end $$;

create or replace function public.hq_write_off(p_invoice uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare i public.platform_invoices;
begin
  perform public.hq_require('billing');
  update public.platform_invoices set status = 'written_off' where id = p_invoice and status in ('open', 'overdue') returning * into i;
  if i.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  perform public.platform_log('invoice.written_off', i.gym_id, i.invoice_no, '{}');
end $$;

-- ---------- Plans ----------
create or replace function public.hq_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('gyms.view');
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'gyms', (select count(*) from public.gym_subscriptions s where s.plan_id = p.id),
      'used', exists (select 1 from public.gym_plan_history h where h.plan_id = p.id)
              or exists (select 1 from public.platform_invoices i where i.plan_id = p.id)) order by p.sort, p.name)
    from public.platform_plans p), '[]');
end $$;

create or replace function public.hq_save_plan(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare pid uuid := nullif(p ->> 'id', '')::uuid; cur public.platform_plans; nm text := left(trim(coalesce(p ->> 'name', '')), 40);
  mo int; yr int; mb int; mm int; ms int; td int; feats jsonb := '{}'; k text; saved public.platform_plans;
begin
  perform public.hq_require('plans');
  begin
    mo := (p ->> 'monthly_paise')::int; yr := (p ->> 'yearly_paise')::int;
    mb := (p ->> 'max_branches')::int; mm := (p ->> 'max_members')::int; ms := (p ->> 'max_staff')::int;
    td := coalesce((p ->> 'trial_days')::int, 14);
  exception when others then raise exception 'bad_plan' using errcode = '22023';
  end;
  if nm = '' or mo is null or yr is null or mo <= 0 or yr <= 0 or coalesce(mb, 0) < 1 or coalesce(mm, 0) < 1 or coalesce(ms, 0) < 1
     or td not between 0 and 90 then
    raise exception 'bad_plan' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(coalesce(p -> 'features', '{}')) loop
    if k in ('events', 'diet', 'leads', 'multi_branch', 'scheduled_reports', 'priority_support', 'own_domain') then
      feats := feats || jsonb_build_object(k, coalesce((p -> 'features' ->> k)::boolean, false));
    end if;
  end loop;
  if exists (select 1 from public.platform_plans x where lower(x.name) = lower(nm) and x.id is distinct from pid) then
    raise exception 'plan_name_taken' using errcode = '22023';
  end if;
  if pid is null then
    insert into public.platform_plans (name, monthly_paise, yearly_paise, max_branches, max_members, max_staff, features, description, trial_days, on_sale, sort)
    values (nm, mo, yr, mb, mm, ms, feats, nullif(left(trim(coalesce(p ->> 'description', '')), 300), ''), td,
            coalesce((p ->> 'on_sale')::boolean, true), coalesce((select max(sort) + 1 from public.platform_plans), 1))
    returning * into saved;
    perform public.platform_log('plan.added', null, nm, to_jsonb(saved));
  else
    select * into cur from public.platform_plans where id = pid for update;
    if cur.id is null then raise exception 'not_found' using errcode = '22023'; end if;
    update public.platform_plans set name = nm, monthly_paise = mo, yearly_paise = yr, max_branches = mb, max_members = mm, max_staff = ms,
      features = case when p ? 'features' then feats else features end,
      description = case when p ? 'description' then nullif(left(trim(coalesce(p ->> 'description', '')), 300), '') else description end,
      trial_days = td
    where id = pid returning * into saved;
    perform public.platform_log('plan.edited', null, nm, jsonb_build_object('before', to_jsonb(cur), 'after', to_jsonb(saved)));
    if cur.monthly_paise <> mo or cur.yearly_paise <> yr then
      perform public.platform_log('price.changed', null, nm, jsonb_build_object('monthly', jsonb_build_array(cur.monthly_paise, mo), 'yearly', jsonb_build_array(cur.yearly_paise, yr)));
    end if;
  end if;
  return to_jsonb(saved);
end $$;

create or replace function public.hq_set_plan_on_sale(p_plan uuid, p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare nm text;
begin
  perform public.hq_require('plans');
  update public.platform_plans set on_sale = p_on where id = p_plan returning name into nm;
  if nm is null then raise exception 'not_found' using errcode = '22023'; end if;
  perform public.platform_log(case when p_on then 'plan.on_sale' else 'plan.hidden' end, null, nm, '{}');
end $$;

create or replace function public.hq_delete_plan(p_plan uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare nm text;
begin
  perform public.hq_require('plans');
  if exists (select 1 from public.gym_plan_history where plan_id = p_plan) or exists (select 1 from public.gym_subscriptions where plan_id = p_plan or pending_plan_id = p_plan)
     or exists (select 1 from public.platform_invoices where plan_id = p_plan) then
    raise exception 'plan_in_use' using errcode = '22023';
  end if;
  delete from public.platform_plans where id = p_plan returning name into nm;
  if nm is null then raise exception 'not_found' using errcode = '22023'; end if;
  perform public.platform_log('plan.deleted', null, nm, '{}');
end $$;

-- ---------- Jobs (System) ----------
-- Raises the invoice due on each gym's next invoice date (once per period). Applies a pending plan change and
-- locks the plan's current price for the new period. GST is added only when GymPulse's GSTIN is set.
create or replace function public.hq_raise_invoices(p_today date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare today date := coalesce(p_today, public.platform_today()); s public.gym_subscriptions; p public.platform_plans;
  price int; n int := 0; gst boolean := (select ps.gstin is not null from public.platform_settings ps where ps.id = 1); inv_no text;
  period_to date;
begin
  perform public.system_mode();
  for s in select sub.* from public.gym_subscriptions sub join public.gyms g on g.id = sub.gym_id
           where sub.next_invoice_on <= today and g.status_v2 <> 'disabled'
             and not exists (select 1 from public.platform_invoices i where i.gym_id = sub.gym_id and i.period_from = sub.next_invoice_on)
           for update of sub loop
    if s.pending_plan_id is not null then
      update public.gym_subscriptions set plan_id = s.pending_plan_id, cycle = coalesce(s.pending_cycle, s.cycle), pending_plan_id = null, pending_cycle = null
      where gym_id = s.gym_id returning * into s;
    end if;
    select * into p from public.platform_plans where id = s.plan_id;
    price := case when s.cycle = 'yearly' then p.yearly_paise else p.monthly_paise end;
    update public.gym_subscriptions set price_paise = price, updated_at = now() where gym_id = s.gym_id;
    period_to := (s.next_invoice_on + case when s.cycle = 'yearly' then interval '1 year' else interval '1 month' end)::date - 1;
    inv_no := public.next_invoice_no();
    insert into public.platform_invoices (invoice_no, gym_id, plan_id, period_from, period_to, issued_on, due_on, amount_paise, gst_paise)
    values (inv_no, s.gym_id, p.id, s.next_invoice_on, period_to, today, s.next_invoice_on, price, case when gst then round(price * 0.18)::int else 0 end);
    perform public.platform_log('invoice.raised', s.gym_id, inv_no, jsonb_build_object('amount_paise', price, 'plan', p.name, 'cycle', s.cycle));
    n := n + 1;
  end loop;
  return jsonb_build_object('raised', n);
end $$;

-- Reminders 7, 3 and 1 day before the due date (logged; the email/WhatsApp goes from the console or the send job).
create or replace function public.hq_send_reminders(p_today date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare today date := coalesce(p_today, public.platform_today()); i public.platform_invoices; n int := 0;
begin
  if not (select reminders from public.platform_settings where id = 1) then return jsonb_build_object('sent', 0); end if;
  for i in select * from public.platform_invoices where status = 'open' and due_on - today in (7, 3, 1) loop
    if not exists (select 1 from public.platform_audit a where a.action = 'reminder.sent' and a.target = i.invoice_no and a.at::date = today) then
      perform public.platform_log('reminder.sent', i.gym_id, i.invoice_no, jsonb_build_object('days_before', i.due_on - today, 'by', 'System'));
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('sent', n);
end $$;

-- Nightly: unpaid after the due date → overdue; N days → read-only; M days → disabled (platform settings).
-- With enforce_dry_run on, only logs what it would do.
create or replace function public.hq_enforce_overdue(p_today date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare today date := coalesce(p_today, public.platform_today()); st public.platform_settings; r record; target public.gym_status;
  dry boolean; n int := 0; act text;
begin
  select * into st from public.platform_settings where id = 1;
  dry := st.enforce_dry_run;
  perform public.system_mode();
  if not dry then
    update public.platform_invoices set status = 'overdue' where status = 'open' and due_on < today;
  end if;
  for r in select g.id, g.name, g.status_v2, today - min(i.due_on) as days
           from public.gyms g join public.platform_invoices i on i.gym_id = g.id
           where i.status in ('open', 'overdue') and i.due_on < today and g.status_v2 <> 'disabled'
           group by g.id, g.name, g.status_v2 loop
    target := case when r.days >= st.disable_after then 'disabled' when r.days >= st.read_only_after then 'read_only' else 'overdue' end;
    if target = r.status_v2 or (target = 'overdue' and r.status_v2 = 'read_only') then continue; end if;
    act := case target when 'disabled' then 'disable' when 'read_only' then 'read_only' else 'overdue' end;
    if dry then
      perform public.platform_log('would.' || act, r.id, r.name, jsonb_build_object('days_overdue', r.days));
    else
      update public.gyms set status_v2 = target, status_reason = case when target = 'disabled' then 'Subscription unpaid' else status_reason end where id = r.id;
      perform public.platform_log('gym.' || case target when 'disabled' then 'disabled' when 'read_only' then 'read_only' else 'overdue' end,
                                  r.id, r.name, jsonb_build_object('days_overdue', r.days, 'from', r.status_v2, 'to', target));
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('changed', n, 'dry_run', dry);
end $$;

-- ---------- Admin users ----------
create or replace function public.hq_admins_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('admins');
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.name, 'email', a.email, 'role', a.role,
      'status', a.status, 'is_first', a.is_first, 'last_sign_in_at', a.last_sign_in_at,
      'two_step', exists (select 1 from public.hq_sessions s where s.admin_id = a.user_id)) order by a.created_at)
    from public.hq_admins a), '[]');
end $$;

-- Service only (Edge Function hq-invite-admin, after Auth sent the invite): p_actor is the inviting super admin.
create or replace function public.hq_add_admin(p_actor uuid, p_user uuid, p_name text, p_email text, p_role public.hq_role) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.hq_admins where user_id = p_actor and role = 'super_admin' and status = 'active') then
    raise exception 'hq_denied' using errcode = '42501';
  end if;
  insert into public.hq_admins (user_id, name, email, role, status) values (p_user, left(trim(p_name), 80), lower(trim(p_email)), p_role, 'invited');
  perform set_config('gp.actor', p_actor::text, true);
  perform public.platform_log('admin.added', null, lower(trim(p_email)), jsonb_build_object('role', p_role));
  perform set_config('gp.actor', '', true);
end $$;

create or replace function public.hq_set_admin_role(p_user uuid, p_role public.hq_role) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.hq_admins;
begin
  perform public.hq_require('admins');
  select * into a from public.hq_admins where user_id = p_user for update;
  if a.user_id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if a.is_first and p_role <> 'super_admin' then raise exception 'first_admin_protected' using errcode = '22023'; end if;
  update public.hq_admins set role = p_role where user_id = p_user;
  perform public.platform_log('admin.role_changed', null, a.email, jsonb_build_object('from', a.role, 'to', p_role));
end $$;

create or replace function public.hq_set_admin_status(p_user uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.hq_admins;
begin
  perform public.hq_require('admins');
  if p_status not in ('active', 'disabled') then raise exception 'bad_status' using errcode = '22023'; end if;
  select * into a from public.hq_admins where user_id = p_user for update;
  if a.user_id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if a.is_first and p_status = 'disabled' then raise exception 'first_admin_protected' using errcode = '22023'; end if;
  if p_user = (select auth.uid()) and p_status = 'disabled' then raise exception 'cannot_disable_self' using errcode = '22023'; end if;
  update public.hq_admins set status = p_status where user_id = p_user;
  if p_status = 'disabled' then update public.hq_sessions set ended_at = now() where admin_id = p_user and ended_at is null; end if;
  perform public.platform_log(case when p_status = 'disabled' then 'admin.disabled' else 'admin.enabled' end, null, a.email, '{}');
end $$;

-- ---------- Support: tickets, view as support, owner password ----------
create or replace function public.hq_tickets(p_status text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('support');
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'ticket_no', t.ticket_no, 'gym_id', g.id, 'gym', g.name, 'gym_code', g.gym_code,
      'subject', t.subject, 'priority', t.priority, 'status', t.status, 'created_at', t.created_at, 'updated_at', t.updated_at,
      'assigned_to', (select a.name from public.hq_admins a where a.user_id = t.assigned_to),
      'raised_by', (select s.name from public.staff s where s.id = t.raised_by)) order by t.status = 'solved', t.priority = 'normal', t.updated_at desc)
    from public.support_tickets t join public.gyms g on g.id = t.gym_id
    where p_status is null or p_status in ('', 'all') or t.status = p_status), '[]');
end $$;

create or replace function public.hq_ticket(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.support_tickets;
begin
  perform public.hq_require('support');
  select * into t from public.support_tickets where id = p_id;
  if t.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  return to_jsonb(t) || jsonb_build_object('gym', (select name from public.gyms where id = t.gym_id),
    'gym_slug', (select slug from public.gyms where id = t.gym_id),
    'raised_by_name', (select name from public.staff where id = t.raised_by),
    'messages', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]') from public.support_messages m where m.ticket_id = t.id));
end $$;

create or replace function public.hq_reply_ticket(p_id uuid, p_body text, p_status text, p_assign uuid default null, p_priority text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.support_tickets; a public.hq_admins;
begin
  perform public.hq_require('support');
  if p_status is not null and p_status not in ('open', 'waiting', 'solved') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_priority is not null and p_priority not in ('normal', 'high') then raise exception 'bad_priority' using errcode = '22023'; end if;
  select * into t from public.support_tickets where id = p_id for update;
  if t.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  select * into a from public.hq_admins where user_id = (select auth.uid());
  if nullif(trim(coalesce(p_body, '')), '') is not null then
    insert into public.support_messages (ticket_id, from_hq, author, author_name, body) values (t.id, true, a.user_id, a.name, left(trim(p_body), 4000));
  end if;
  update public.support_tickets set status = coalesce(p_status, status), assigned_to = coalesce(p_assign, assigned_to),
    priority = coalesce(p_priority, priority), updated_at = now() where id = t.id;
  perform public.platform_log('ticket.replied', t.gym_id, t.ticket_no, jsonb_build_object('status', coalesce(p_status, t.status)));
end $$;

create or replace function public.hq_start_support(p_gym uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; ss public.hq_support_sessions;
begin
  perform public.hq_require('support');
  select * into g from public.gyms where id = p_gym;
  if g.id is null then raise exception 'not_found' using errcode = '22023'; end if;
  update public.hq_support_sessions set ended_at = now() where admin_id = (select auth.uid()) and ended_at is null;
  insert into public.hq_support_sessions (admin_id, gym_id) values ((select auth.uid()), g.id) returning * into ss;
  perform public.platform_log('support.view_started', g.id, g.name, jsonb_build_object('expires_at', ss.expires_at));
  return jsonb_build_object('slug', g.slug, 'expires_at', ss.expires_at);
end $$;

create or replace function public.hq_end_support() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare ss public.hq_support_sessions;
begin
  update public.hq_support_sessions set ended_at = now() where admin_id = (select auth.uid()) and ended_at is null returning * into ss;
  if ss.id is not null then perform public.platform_log('support.view_ended', ss.gym_id, null, '{}'); end if;
end $$;

create or replace function public.hq_support_page(p_path text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.support_gym();
begin
  if g is null then return; end if;
  perform public.platform_log('support.page', g, left(coalesce(p_path, ''), 200), '{}');
end $$;

-- Returns where to send the owner's reset link; the Edge Function hq-reset-owner sends it.
create or replace function public.hq_reset_owner_password(p_gym uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare o public.staff; g public.gyms;
begin
  perform public.hq_require('support');
  select * into g from public.gyms where id = p_gym;
  select * into o from public.staff where gym_id = p_gym and role = 'owner' and status <> 'disabled' order by created_at limit 1;
  if o.id is null or o.email is null then raise exception 'no_owner_email' using errcode = '22023'; end if;
  perform public.platform_log('owner.password_reset', p_gym, o.email, '{}');
  return jsonb_build_object('email', o.email, 'slug', g.slug);
end $$;

-- ---------- Announcements ----------
create or replace function public.announcement_matches(p_audience text, g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_audience
    when 'all' then true
    when 'active' then gy.status_v2 = 'active'
    when 'trial' then gy.status_v2 = 'trial'
    when 'overdue' then gy.status_v2 in ('overdue', 'read_only')
    when 'growth_pro' then exists (select 1 from public.gym_subscriptions s join public.platform_plans p on p.id = s.plan_id
                                   where s.gym_id = g and p.name in ('Growth', 'Pro'))
    else false end
  from public.gyms gy where gy.id = g
$$;

create or replace function public.hq_send_announcement(p_title text, p_body text, p_audience text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a public.hq_announcements; reach int;
begin
  perform public.hq_require('announce');
  if p_audience not in ('all', 'active', 'trial', 'overdue', 'growth_pro') then raise exception 'bad_audience' using errcode = '22023'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'title_required' using errcode = '22023'; end if;
  select count(*) into reach from public.gyms g where g.status_v2 <> 'disabled' and public.announcement_matches(p_audience, g.id);
  insert into public.hq_announcements (title, body, audience, reach, created_by)
  values (left(trim(p_title), 120), nullif(left(trim(coalesce(p_body, '')), 2000), ''), p_audience, reach, (select auth.uid())) returning * into a;
  perform public.platform_log('announcement.sent', null, a.title, jsonb_build_object('audience', p_audience, 'reach', reach));
  return to_jsonb(a);
end $$;

create or replace function public.hq_announcements_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('gyms.view');
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('by', (select h.name from public.hq_admins h where h.user_id = a.created_by),
      'dismissed', (select count(*) from public.hq_announcement_dismissals d where d.announcement_id = a.id)) order by a.sent_at desc)
    from public.hq_announcements a), '[]');
end $$;

-- ---------- Platform settings ----------
create or replace function public.hq_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('gyms.view');
  return (select to_jsonb(s) from public.platform_settings s where id = 1);
end $$;

create or replace function public.hq_save_settings(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare before public.platform_settings; after public.platform_settings;
begin
  perform public.hq_require('plans');
  select * into before from public.platform_settings where id = 1 for update;
  begin
    update public.platform_settings set
      trial_days = coalesce((p ->> 'trial_days')::int, trial_days),
      member_grace_days = coalesce((p ->> 'member_grace_days')::int, member_grace_days),
      read_only_after = coalesce((p ->> 'read_only_after')::int, read_only_after),
      disable_after = coalesce((p ->> 'disable_after')::int, disable_after),
      gstin = case when p ? 'gstin' then nullif(upper(trim(p ->> 'gstin')), '') else gstin end,
      invoice_prefix = coalesce(nullif(trim(p ->> 'invoice_prefix'), ''), invoice_prefix),
      support_phone = case when p ? 'support_phone' then nullif(trim(p ->> 'support_phone'), '') else support_phone end,
      support_email = case when p ? 'support_email' then nullif(lower(trim(p ->> 'support_email')), '') else support_email end,
      reminders = coalesce((p ->> 'reminders')::boolean, reminders),
      allow_signups = coalesce((p ->> 'allow_signups')::boolean, allow_signups),
      enforce_dry_run = coalesce((p ->> 'enforce_dry_run')::boolean, enforce_dry_run)
    where id = 1 returning * into after;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'bad_settings' using errcode = '22023';
  end;
  if after.gstin is not null and after.gstin !~ '^[0-9]{2}[A-Z0-9]{13}$' then raise exception 'bad_gstin' using errcode = '22023'; end if;
  perform public.platform_log('settings.changed', null, null, jsonb_build_object('before', to_jsonb(before), 'after', to_jsonb(after)));
  return to_jsonb(after);
end $$;

-- ---------- Audit report ----------
create or replace function public.hq_audit_monthly(p_month date, p_who text, p_action text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 timestamptz := date_trunc('month', coalesce(p_month, public.platform_today()))::timestamptz;
  m1 timestamptz := m0 + interval '1 month';
begin
  perform public.hq_require('audit');
  return jsonb_build_object(
    'month', to_char(m0, 'YYYY-MM'),
    'kpis', (select jsonb_build_object(
        'gyms_added', count(*) filter (where action = 'gym.added'),
        'disabled', count(*) filter (where action = 'gym.disabled'),
        'enabled', count(*) filter (where action = 'gym.enabled'),
        'payments', count(*) filter (where action = 'payment.recorded'),
        'payments_paise', coalesce(sum((details ->> 'amount_paise')::bigint) filter (where action = 'payment.recorded'), 0),
        'plan_changes', count(*) filter (where action in ('plan.changed', 'price.changed', 'plan.added', 'plan.edited', 'plan.hidden', 'plan.on_sale', 'plan.deleted')),
        'admin_actions', count(*) filter (where actor_role <> 'System'),
        'support_access', count(*) filter (where action = 'support.view_started'),
        'total', count(*))
      from public.platform_audit where at >= m0 and at < m1),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'actor', a.actor_name, 'role', a.actor_role, 'action', a.action,
                        'gym', (select g.name from public.gyms g where g.id = a.gym_id), 'target', a.target, 'details', a.details,
                        'ip', host(a.ip), 'user_agent', a.user_agent) order by a.at desc, a.id desc)
              from public.platform_audit a where a.at >= m0 and a.at < m1
                and (p_who is null or p_who = '' or a.actor_name = p_who)
                and (p_action is null or p_action = '' or a.action = p_action)), '[]'),
    'actors', coalesce((select jsonb_agg(distinct actor_name) from public.platform_audit where at >= m0 and at < m1), '[]'),
    'actions', coalesce((select jsonb_agg(distinct action) from public.platform_audit where at >= m0 and at < m1), '[]'));
end $$;

create or replace function public.hq_audit_yearly(p_year int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y0 timestamptz := make_date(p_year, 1, 1)::timestamptz; y1 timestamptz := make_date(p_year + 1, 1, 1)::timestamptz;
begin
  perform public.hq_require('audit');
  return jsonb_build_object(
    'year', p_year,
    'kpis', (select jsonb_build_object(
        'gyms_added', count(*) filter (where action = 'gym.added'),
        'disabled', count(*) filter (where action = 'gym.disabled'),
        'payments', count(*) filter (where action = 'payment.recorded'),
        'revenue_paise', coalesce(sum((details ->> 'amount_paise')::bigint) filter (where action = 'payment.recorded'), 0),
        'plan_changes', count(*) filter (where action in ('plan.changed', 'price.changed', 'plan.added', 'plan.edited', 'plan.hidden', 'plan.on_sale', 'plan.deleted')),
        'total', count(*))
      from public.platform_audit where at >= y0 and at < y1),
    'by_month', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
                   'count', (select count(*) from public.platform_audit a where a.at >= m and a.at < m + interval '1 month'),
                   'gyms_added', (select count(*) from public.platform_audit a where a.at >= m and a.at < m + interval '1 month' and a.action = 'gym.added'),
                   'payments', (select count(*) from public.platform_audit a where a.at >= m and a.at < m + interval '1 month' and a.action = 'payment.recorded'))
                 order by m)
                 from generate_series(y0, y1 - interval '1 month', interval '1 month') m),
    'top_actions', coalesce((select jsonb_agg(jsonb_build_object('action', action, 'count', c) order by c desc, action)
                    from (select action, count(*) c from public.platform_audit where at >= y0 and at < y1 group by action order by c desc, action limit 8) t), '[]'));
end $$;

-- ---------- The gym side ----------
create or replace function public.gym_plans_on_sale() returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'monthly_paise', p.monthly_paise, 'yearly_paise', p.yearly_paise,
    'max_branches', p.max_branches, 'max_members', p.max_members, 'max_staff', p.max_staff, 'features', p.features,
    'description', p.description, 'trial_days', p.trial_days)
  from public.platform_plans p where p.on_sale order by p.sort, p.name
$$;

create or replace function public.gym_subscription(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.gyms; sub public.gym_subscriptions; p public.platform_plans;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null or not (public.is_gym_admin(g.id) or public.support_here(g.id)) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into sub from public.gym_subscriptions where gym_id = g.id;
  select * into p from public.platform_plans where id = sub.plan_id;
  return jsonb_build_object(
    'plan', p.name, 'plan_id', p.id, 'cycle', sub.cycle, 'price_paise', sub.price_paise, 'status', g.status_v2,
    'trial_ends_on', sub.trial_ends_on, 'paid_till', sub.paid_till, 'next_invoice_on', sub.next_invoice_on,
    'pending_plan', (select pp.name from public.platform_plans pp where pp.id = sub.pending_plan_id),
    'usage', jsonb_build_object(
       'members', jsonb_build_object('used', public.gym_usage(g.id, 'members'), 'limit', public.gym_limit(g.id, 'members')),
       'branches', jsonb_build_object('used', public.gym_usage(g.id, 'branches'), 'limit', public.gym_limit(g.id, 'branches')),
       'staff', jsonb_build_object('used', public.gym_usage(g.id, 'staff'), 'limit', public.gym_limit(g.id, 'staff'))),
    'features', public.gym_features(g.id),
    'invoices', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'invoice_no', i.invoice_no, 'issued_on', i.issued_on, 'due_on', i.due_on,
                   'amount_paise', i.amount_paise, 'gst_paise', i.gst_paise, 'status', i.status, 'paid_on', i.paid_on,
                   'period_from', i.period_from, 'period_to', i.period_to) order by i.issued_on desc), '[]')
                 from public.platform_invoices i where i.gym_id = g.id),
    'plans', (select coalesce(jsonb_agg(x), '[]') from public.gym_plans_on_sale() x),
    'support_phone', (select support_phone from public.platform_settings where id = 1),
    'support_email', (select support_email from public.platform_settings where id = 1),
    'gstin', (select gstin from public.platform_settings where id = 1));
end $$;

create or replace function public.gym_raise_ticket(p_slug text, p_subject text, p_body text, p_screenshot text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; t public.support_tickets; s public.staff;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null or not public.is_gym_admin(g.id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(trim(coalesce(p_subject, ''))) < 3 then raise exception 'subject_required' using errcode = '22023'; end if;
  if p_screenshot is not null and p_screenshot !~ ('^' || g.id::text || '/support/[A-Za-z0-9._-]+$') then raise exception 'bad_screenshot' using errcode = '22023'; end if;
  select * into s from public.staff where gym_id = g.id and user_id = (select auth.uid());
  if (select count(*) from public.support_tickets where gym_id = g.id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too_many_tickets' using errcode = '22023';
  end if;
  insert into public.support_tickets (gym_id, raised_by, subject, body, screenshot_path)
  values (g.id, s.id, left(trim(p_subject), 140), nullif(left(trim(coalesce(p_body, '')), 4000), ''), p_screenshot) returning * into t;
  if t.body is not null then
    insert into public.support_messages (ticket_id, from_hq, author, author_name, body) values (t.id, false, s.user_id, s.name, t.body);
  end if;
  perform public.platform_log('ticket.raised', g.id, t.ticket_no, jsonb_build_object('subject', t.subject));
  return jsonb_build_object('id', t.id, 'ticket_no', t.ticket_no);
end $$;

create or replace function public.gym_tickets(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.gyms;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null or not (public.is_gym_admin(g.id) or public.support_here(g.id)) then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'ticket_no', t.ticket_no, 'subject', t.subject, 'status', t.status,
      'created_at', t.created_at, 'updated_at', t.updated_at,
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('from_hq', m.from_hq, 'author', m.author_name, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]')
                   from public.support_messages m where m.ticket_id = t.id)) order by t.updated_at desc)
    from public.support_tickets t where t.gym_id = g.id), '[]');
end $$;

create or replace function public.gym_reply_ticket(p_id uuid, p_body text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t public.support_tickets; s public.staff;
begin
  select * into t from public.support_tickets where id = p_id for update;
  if t.id is null or not public.is_gym_admin(t.gym_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'body_required' using errcode = '22023'; end if;
  select * into s from public.staff where gym_id = t.gym_id and user_id = (select auth.uid());
  insert into public.support_messages (ticket_id, from_hq, author, author_name, body) values (t.id, false, s.user_id, s.name, left(trim(p_body), 4000));
  update public.support_tickets set status = 'open', updated_at = now() where id = t.id;
end $$;

-- GymPulse announcements for this gym's admin portal: last 60 days, not dismissed.
create or replace function public.gym_announcements(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.gyms;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null or not public.is_gym_admin(g.id) then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'sent_at', a.sent_at) order by a.sent_at desc)
    from public.hq_announcements a
    where a.sent_at > now() - interval '60 days' and public.announcement_matches(a.audience, g.id)
      and not exists (select 1 from public.hq_announcement_dismissals d where d.announcement_id = a.id and d.user_id = (select auth.uid()))), '[]');
end $$;

create or replace function public.dismiss_announcement(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.hq_announcement_dismissals (announcement_id, user_id) values (p_id, (select auth.uid())) on conflict do nothing;
end $$;

-- "GymPulse support viewed your account on …" for the gym's Activity page.
create or replace function public.gym_support_views(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.gyms;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null or not public.has_perm(g.id, 'settings') then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', a.at, 'action', a.action) order by a.at desc)
    from public.platform_audit a where a.gym_id = g.id and a.action in ('support.view_started', 'owner.password_reset') and a.at > now() - interval '1 year'), '[]');
end $$;

-- ---------- Jobs on pg_cron (when available) ----------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gympulse-hq-invoices', '15 0 * * *', 'select public.hq_raise_invoices()');
    perform cron.schedule('gympulse-hq-reminders', '30 3 * * *', 'select public.hq_send_reminders()');
    perform cron.schedule('gympulse-hq-overdue', '45 18 * * *', 'select public.hq_enforce_overdue()');
  else
    raise notice 'pg_cron not available: HQ billing jobs not scheduled';
  end if;
end $$;

-- ---------- Grants ----------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'hq\_%' or p.proname in (
    'platform_log', 'sub_mrr', 'platform_today', 'next_invoice_no', 'announcement_matches', 'gym_plans_on_sale', 'gym_subscription',
    'gym_raise_ticket', 'gym_tickets', 'gym_reply_ticket', 'gym_announcements', 'dismiss_announcement', 'gym_support_views'))
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function
  public.hq_role(), public.hq_can(text),
  public.hq_session_begin(), public.hq_touch(), public.hq_session_end(),
  public.hq_overview(), public.hq_gyms(text, text), public.hq_gym(uuid), public.hq_set_gym_status(uuid, public.gym_status, text),
  public.hq_extend_trial(uuid, int), public.hq_set_features(uuid, jsonb), public.hq_set_note(uuid, text), public.hq_usage(),
  public.hq_subscriptions(), public.hq_invoices(text), public.hq_change_plan(uuid, uuid, text),
  public.hq_record_payment(uuid, int, text, text, date), public.hq_send_reminder(uuid), public.hq_write_off(uuid),
  public.hq_plans(), public.hq_save_plan(jsonb), public.hq_set_plan_on_sale(uuid, boolean), public.hq_delete_plan(uuid),
  public.hq_admins_list(), public.hq_set_admin_role(uuid, public.hq_role), public.hq_set_admin_status(uuid, text),
  public.hq_tickets(text), public.hq_ticket(uuid), public.hq_reply_ticket(uuid, text, text, uuid, text),
  public.hq_start_support(uuid), public.hq_end_support(), public.hq_support_page(text), public.hq_reset_owner_password(uuid),
  public.hq_send_announcement(text, text, text), public.hq_announcements_list(), public.hq_settings(), public.hq_save_settings(jsonb),
  public.hq_audit_monthly(date, text, text), public.hq_audit_yearly(int),
  public.gym_plans_on_sale(), public.gym_subscription(text), public.gym_raise_ticket(text, text, text, text), public.gym_tickets(text),
  public.gym_reply_ticket(uuid, text), public.gym_announcements(text), public.dismiss_announcement(uuid), public.gym_support_views(text)
to authenticated;
grant execute on function public.hq_log_signin_failed(text) to anon, authenticated;
