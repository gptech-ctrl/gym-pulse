-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §4): the rebuilt Reports page. One function per report, each returning
-- {kpis: [{key,label,value,kind}], chart: {kind, points: [{label, value, closed?}]}, rows: [...]}.
-- KPIs are worked out from the same rows the table shows, so tiles and tables always agree.
-- The older 3-argument report_* functions stay (no drops in this release).

-- ---------- Indexes (real column names: payments.received_on, memberships.ends_on, leads.created_at) ----------
create index if not exists checkins_gym_branch_day_idx on public.checkins (gym_id, branch_id, day);
create index if not exists payments_gym_received_idx on public.payments (gym_id, received_on);
create index if not exists memberships_gym_ends_idx on public.memberships (gym_id, ends_on);
create index if not exists leads_gym_created_idx on public.leads (gym_id, created_at);
create index if not exists members_gym_joined_idx on public.members (gym_id, joined_on);

-- ---------- Daily check-in summary (gym time zone hours) ----------
create materialized view public.checkins_daily as
  select c.gym_id, c.branch_id, c.day, extract(hour from c.at at time zone g.timezone)::int as hour, count(*)::int as count
  from public.checkins c join public.gyms g on g.id = c.gym_id
  group by 1, 2, 3, 4;
create unique index checkins_daily_uq on public.checkins_daily (gym_id, branch_id, day, hour);
-- A materialised view has no row security: only the report functions read it.
revoke all on public.checkins_daily from public, anon, authenticated;

create or replace function public.refresh_checkins_daily() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  refresh materialized view concurrently public.checkins_daily;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gympulse-checkins-daily', '*/15 * * * *', 'select public.refresh_checkins_daily()');
  else
    raise notice 'pg_cron not available: checkins_daily refresh not scheduled';
  end if;
end $$;

-- ---------- Shared helpers ----------
-- Checks the caller may run reports for this gym and branch; returns the branches in scope.
create or replace function public.report_scope(p_gym uuid, p_branch uuid, p_from date, p_to date) returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_gym is null or public.my_staff_gym() is distinct from p_gym or not public.has_perm(p_gym, 'reports') then perform public.forbid(); end if;
  if p_from is not null and p_to is not null and (p_to < p_from or p_to - p_from > 400) then perform public.bad_input('bad_range'); end if;
  if p_branch is not null and not (p_branch = any(public.my_branch_ids())) then perform public.forbid(); end if;
  return public.portal_scope(p_branch);
end $$;

create or replace function public.rk(p_key text, p_label text, p_value anyelement, p_kind text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('key', p_key, 'label', p_label, 'value', to_jsonb(p_value), 'kind', p_kind)
$$;

create or replace function public.report_out(p_kpis jsonb, p_chart_kind text, p_points jsonb, p_rows jsonb, p_extra jsonb default '{}')
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('kpis', p_kpis, 'chart', jsonb_build_object('kind', p_chart_kind, 'points', coalesce(p_points, '[]')),
                            'rows', coalesce(p_rows, '[]')) || coalesce(p_extra, '{}')
$$;

create or replace function public.pct(a numeric, b numeric) returns numeric
language sql immutable set search_path = '' as $$ select case when coalesce(b, 0) = 0 then 0 else round(100.0 * a / b, 1) end $$;

create or replace function public.hour_label(h int) returns text
language sql immutable set search_path = '' as $$ select case when h is null then null else lpad(h::text, 2, '0') || ':00' end $$;

-- Open (not closed) days of a branch scope: a day is closed for "All branches" only if every branch in scope is closed.
create or replace function public.scope_closed(g uuid, sc uuid[], d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_and(public.is_closed_day(g, b, d)), public.is_closed_day(g, null, d)) from unnest(sc) b
$$;

-- Points by category from rows: [{label, value}] sorted by value.
create or replace function public.rows_by(p_rows jsonb, p_key text, p_val text default null) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', l, 'value', v) order by v desc, l), '[]') from (
    select coalesce(r ->> p_key, '—') l, case when p_val is null then count(*)::numeric else sum((r ->> p_val)::numeric) end v
    from jsonb_array_elements(coalesce(p_rows, '[]')) r group by 1) t
$$;

create or replace function public.rows_sum(p_rows jsonb, p_key text) returns bigint
language sql immutable set search_path = '' as $$
  select coalesce(sum((r ->> p_key)::bigint), 0)::bigint from jsonb_array_elements(coalesce(p_rows, '[]')) r
$$;

create or replace function public.member_active_on(p_member uuid, g int, d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships ms where ms.member_id = p_member and ms.state <> 'cancelled'
                 and ms.starts_on <= d and ms.ends_on + g >= d)
$$;

-- ======================================================================= Membership
create or replace function public.report_new_joins(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('date', m.joined_on, 'member_no', m.member_no, 'name', m.name, 'plan', p.name,
           'trainer', t.name, 'source', coalesce(l.source, 'Walk-in'), 'paid_paise', coalesce(paid.total, 0), 'member_id', m.id)
         order by m.joined_on desc, m.member_no desc), '[]')
  into r
  from public.members m
  left join lateral (select ms.* from public.memberships ms where ms.member_id = m.id order by ms.starts_on, ms.created_at limit 1) fm on true
  left join public.plans p on p.id = fm.plan_id
  left join public.staff t on t.id = m.trainer_id
  left join public.leads l on l.id = m.lead_id
  left join lateral (select sum(pa.amount_paise) total from public.payments pa where pa.membership_id = fm.id and pa.voided_at is null) paid on true
  where m.gym_id = p_gym and m.branch_id = any(sc) and m.joined_on between p_from and p_to;
  return public.report_out(jsonb_build_array(
      public.rk('new_members', 'New members', jsonb_array_length(r), 'count'),
      public.rk('revenue', 'Joining revenue', public.rows_sum(r, 'paid_paise'), 'money'),
      public.rk('top_source', 'Top source', public.rows_by(r, 'source') -> 0 ->> 'label', 'text'),
      public.rk('with_trainer', 'With a trainer', public.pct((select count(*) from jsonb_array_elements(r) x where x ->> 'trainer' is not null), jsonb_array_length(r)), 'pct')),
    'pie', public.rows_by(r, 'source'), r);
end $$;

-- A renewal: a membership ending in the period followed by another starting within the grace period (§4.3).
create or replace function public.report_renewals(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); grace int; due int; pending int; r jsonb;
begin
  select g.grace_days into grace from public.gyms g where g.id = p_gym;
  with ren as (
    select ms.id old_id, ms.member_id, ms.ends_on, ms.price_paise - ms.discount_paise old_price, ms.plan_id old_plan,
           (select ns.id from public.memberships ns where ns.member_id = ms.member_id and ns.id <> ms.id and ns.state <> 'cancelled'
              and ns.starts_on > ms.starts_on and ns.starts_on <= ms.ends_on + grace + 1 order by ns.starts_on, ns.created_at limit 1) new_id
    from public.memberships ms join public.members m on m.id = ms.member_id
    where ms.gym_id = p_gym and ms.state <> 'cancelled' and m.branch_id = any(sc) and ms.ends_on between p_from and p_to)
  select count(*)::int, (count(*) filter (where ren.new_id is null))::int,
         coalesce(jsonb_agg(jsonb_build_object('date', ns.starts_on, 'member_no', m.member_no, 'name', m.name,
           'old_plan', op.name, 'plan', np.name, 'days_late', greatest(ns.starts_on - ren.ends_on - 1, 0),
           'on_time', ns.starts_on <= ren.ends_on + 1, 'amount_paise', ns.price_paise - ns.discount_paise,
           'upgrade', ns.price_paise - ns.discount_paise > ren.old_price,
           'collected_by', (select s.name from public.payments pa join public.staff s on s.id = pa.received_by
                            where pa.membership_id = ns.id and pa.voided_at is null order by pa.created_at limit 1),
           'member_id', m.id) order by ns.starts_on desc, m.member_no) filter (where ns.id is not null), '[]')
  into due, pending, r
  from ren left join public.memberships ns on ns.id = ren.new_id left join public.members m on m.id = ren.member_id
  left join public.plans op on op.id = ren.old_plan left join public.plans np on np.id = ns.plan_id;
  return public.report_out(jsonb_build_array(
      public.rk('renewed', 'Renewed', jsonb_array_length(r), 'count'),
      public.rk('due', 'Due to renew', due, 'count'),
      public.rk('rate', 'Renewal rate', public.pct(jsonb_array_length(r), due), 'pct'),
      public.rk('not_renewed', 'Not renewed yet', pending, 'count'),
      public.rk('upgrades', 'Upgrades', (select count(*) from jsonb_array_elements(r) y where (y ->> 'upgrade')::boolean), 'count'),
      public.rk('amount', 'Renewal value', public.rows_sum(r, 'amount_paise'), 'money')),
    'bar', public.rows_by(r, 'plan'), r);
end $$;

create or replace function public.report_pt(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; today date := public.gym_today(p_gym); r jsonb; done int;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'trainer', coalesce(t.name, 'No trainer'),
           'package', p.name, 'used', ms.pt_sessions_used, 'total', ms.pt_sessions_total, 'ends_on', ms.ends_on,
           'value_paise', ms.price_paise - ms.discount_paise,
           'to_renew', ms.pt_sessions_total - ms.pt_sessions_used <= 2 or ms.ends_on <= today + 7, 'member_id', m.id)
         order by t.name nulls last, m.name), '[]')
  into r
  from public.memberships ms join public.members m on m.id = ms.member_id join public.plans p on p.id = ms.plan_id
  left join public.staff t on t.id = m.trainer_id
  where ms.gym_id = p_gym and ms.state <> 'cancelled' and ms.pt_sessions_total > 0 and m.branch_id = any(sc)
    and ms.starts_on <= p_to and ms.ends_on >= p_from;
  select count(*) into done from public.pt_sessions s join public.members m on m.id = s.member_id
  where s.gym_id = p_gym and s.status = 'done' and m.branch_id = any(sc) and (s.starts_at at time zone tz)::date between p_from and p_to;
  return public.report_out(jsonb_build_array(
      public.rk('clients', 'PT clients', jsonb_array_length(r), 'count'),
      public.rk('sessions', 'Sessions done', done, 'count'),
      public.rk('revenue', 'PT revenue', public.rows_sum(r, 'value_paise'), 'money'),
      public.rk('to_renew', 'Packages to renew', (select count(*) from jsonb_array_elements(r) y where (y ->> 'to_renew')::boolean), 'count')),
    'bar', public.rows_by(r, 'trainer'), r);
end $$;

-- A snapshot as of today (the period does not apply): expiring in 7 days, fee due, in grace, inactive in the last 90 days.
create or replace function public.report_expiring(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); today date := public.gym_today(p_gym); r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'plan', v.plan_name, 'ends_on', v.ends_on,
           'status', v.status, 'phone', m.phone, 'last_visit', v.last_visit_at, 'due_paise', greatest(coalesce(v.balance_paise, 0), 0), 'member_id', m.id)
         order by v.ends_on, m.name), '[]')
  into r
  from public.members m join public.member_status_v v on v.member_id = m.id
  where m.gym_id = p_gym and m.branch_id = any(sc)
    and (v.status in ('expiring', 'fee_due', 'in_grace') or (v.status = 'inactive' and v.ends_on >= today - 90));
  return public.report_out(jsonb_build_array(
      public.rk('listed', 'Members listed', jsonb_array_length(r), 'count'),
      public.rk('expiring', 'Expiring in 7 days', (select count(*) from jsonb_array_elements(r) y where y ->> 'status' = 'expiring'), 'count'),
      public.rk('in_grace', 'In grace', (select count(*) from jsonb_array_elements(r) y where y ->> 'status' = 'in_grace'), 'count'),
      public.rk('inactive', 'Inactive', (select count(*) from jsonb_array_elements(r) y where y ->> 'status' = 'inactive'), 'count'),
      public.rk('fee_due', 'Fee due', (select count(*) from jsonb_array_elements(r) y where y ->> 'status' = 'fee_due'), 'count')),
    'pie', public.rows_by(r, 'status'), r);
end $$;

create or replace function public.report_freezes(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; r jsonb;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'from', a.payload ->> 'from', 'to', a.payload ->> 'to',
           'days', (a.payload ->> 'to')::date - (a.payload ->> 'from')::date + 1, 'reason', coalesce(nullif(a.payload ->> 'reason', ''), 'Not given'),
           'status', a.status, 'member_id', m.id) order by a.created_at desc), '[]')
  into r
  from public.approvals a join public.members m on m.id = a.member_id
  where a.gym_id = p_gym and a.kind = 'freeze' and m.branch_id = any(sc) and (a.created_at at time zone tz)::date between p_from and p_to;
  return public.report_out(jsonb_build_array(
      public.rk('freezes', 'Freeze requests', jsonb_array_length(r), 'count'),
      public.rk('days_added', 'Days added', (select coalesce(sum((y ->> 'days')::int), 0) from jsonb_array_elements(r) y where y ->> 'status' = 'approved'), 'count'),
      public.rk('waiting', 'Waiting', (select count(*) from jsonb_array_elements(r) y where y ->> 'status' = 'open'), 'count')),
    'pie', public.rows_by(r, 'reason'), r);
end $$;

create or replace function public.report_dues(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'plan', v.plan_name, 'ends_on', v.ends_on,
           'status', v.status, 'due_paise', v.balance_paise, 'phone', m.phone, 'member_id', m.id) order by v.balance_paise desc, m.name), '[]')
  into r
  from public.members m join public.member_status_v v on v.member_id = m.id
  where m.gym_id = p_gym and m.branch_id = any(sc) and v.balance_paise > 0;
  return public.report_out(jsonb_build_array(
      public.rk('members', 'Members with dues', jsonb_array_length(r), 'count'),
      public.rk('total', 'Total due', public.rows_sum(r, 'due_paise'), 'money'),
      public.rk('oldest', 'Oldest due', (select min((y ->> 'ends_on')::date) from jsonb_array_elements(r) y), 'date')),
    'bar', public.rows_by(r, 'plan', 'due_paise'), r);
end $$;

-- ======================================================================= Attendance
create or replace function public.report_attendance_daily(p_gym uuid, p_branch uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_day, p_day); tz text; r jsonb; pts jsonb; closed boolean;
begin
  if p_day is null then perform public.bad_input('bad_range'); end if;
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  closed := public.scope_closed(p_gym, sc, p_day);
  select coalesce(jsonb_agg(jsonb_build_object('time', to_char(c.at at time zone tz, 'HH24:MI'), 'hour', extract(hour from c.at at time zone tz)::int,
           'member_no', m.member_no, 'name', m.name, 'branch', b.name, 'how', c.method, 'member_id', m.id) order by c.at), '[]')
  into r
  from public.checkins c join public.members m on m.id = c.member_id join public.branches b on b.id = c.branch_id
  where c.gym_id = p_gym and c.branch_id = any(sc) and c.day = p_day;
  select jsonb_agg(jsonb_build_object('label', public.hour_label(h), 'value',
           (select count(*) from jsonb_array_elements(r) y where (y ->> 'hour')::int = h)) order by h)
  into pts from generate_series(5, 22) h;
  return public.report_out(jsonb_build_array(
      public.rk('checkins', 'Check-ins', jsonb_array_length(r), 'count'),
      public.rk('unique', 'Unique members', (select count(distinct y ->> 'member_id') from jsonb_array_elements(r) y), 'count'),
      public.rk('busiest', 'Busiest hour', (select public.hour_label((y ->> 'hour')::int) from jsonb_array_elements(r) y group by y ->> 'hour' order by count(*) desc, (y ->> 'hour')::int limit 1), 'text'),
      public.rk('qr', 'By QR', public.pct((select count(*) from jsonb_array_elements(r) y where y ->> 'how' = 'qr'), jsonb_array_length(r)), 'pct')),
    'bar', pts, r, jsonb_build_object('closed', closed, 'day', p_day));
end $$;

create or replace function public.report_attendance_weekly(p_gym uuid, p_branch uuid, p_week_start date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w0 date := date_trunc('week', p_week_start)::date; sc uuid[] := public.report_scope(p_gym, p_branch, w0, w0 + 6);
  tz text; r jsonb; prev bigint; total bigint; open_days int;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select jsonb_agg(jsonb_build_object('day', to_char(d, 'Dy'), 'date', d::date, 'checkins', coalesce(x.n, 0), 'unique', coalesce(x.u, 0),
           'busiest_hour', public.hour_label(x.h), 'vs_last_week', coalesce(x.n, 0) - coalesce(y.n, 0),
           'closed', public.scope_closed(p_gym, sc, d::date)) order by d)
  into r
  from generate_series(w0, w0 + 6, interval '1 day') d
  left join lateral (select count(*) n, count(distinct c.member_id) u,
                       (select extract(hour from c2.at at time zone tz)::int from public.checkins c2 where c2.gym_id = p_gym and c2.branch_id = any(sc) and c2.day = d::date
                        group by 1 order by count(*) desc, 1 limit 1) h
                     from public.checkins c where c.gym_id = p_gym and c.branch_id = any(sc) and c.day = d::date) x on true
  left join lateral (select count(*) n from public.checkins c where c.gym_id = p_gym and c.branch_id = any(sc) and c.day = d::date - 7) y on true;
  total := public.rows_sum(r, 'checkins');
  select count(*) into prev from public.checkins c where c.gym_id = p_gym and c.branch_id = any(sc) and c.day between w0 - 7 and w0 - 1;
  select count(*) into open_days from jsonb_array_elements(r) z where not (z ->> 'closed')::boolean;
  return public.report_out(jsonb_build_array(
      public.rk('checkins', 'Check-ins', total, 'count'),
      public.rk('daily_avg', 'Daily average', case when open_days = 0 then 0 else round(total::numeric / open_days, 1) end, 'count'),
      public.rk('busiest_day', 'Busiest day', (select z ->> 'day' from jsonb_array_elements(r) z where (z ->> 'checkins')::int > 0 order by (z ->> 'checkins')::int desc limit 1), 'text'),
      public.rk('vs_prev', 'vs week before', case when prev = 0 then null else round(100.0 * (total - prev) / prev, 1) end, 'pct')),
    'bar', (select jsonb_agg(jsonb_build_object('label', z ->> 'day', 'value', (z ->> 'checkins')::int, 'closed', (z ->> 'closed')::boolean)) from jsonb_array_elements(r) z),
    r, jsonb_build_object('week_start', w0));
end $$;

create or replace function public.report_attendance_monthly(p_gym uuid, p_branch uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  sc uuid[] := public.report_scope(p_gym, p_branch, m0, m1); grace int; weeks numeric := ((m1 - m0 + 1) / 7.0); r jsonb; pts jsonb; total bigint; open_days int;
begin
  select g.grace_days into grace from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'plan', v.plan_name, 'visits', coalesce(x.n, 0),
           'per_week', round(coalesce(x.n, 0) / weeks, 1), 'last_visit', x.last, 'member_id', m.id) order by coalesce(x.n, 0) desc, m.name), '[]')
  into r
  from public.members m join public.member_status_v v on v.member_id = m.id
  left join lateral (select count(*) n, max(c.day) last from public.checkins c where c.member_id = m.id and c.day between m0 and m1) x on true
  where m.gym_id = p_gym and m.branch_id = any(sc)
    and (x.n > 0 or exists (select 1 from public.memberships ms where ms.member_id = m.id and ms.state <> 'cancelled' and ms.starts_on <= m1 and ms.ends_on + grace >= m0));
  select jsonb_agg(jsonb_build_object('label', extract(day from d)::int, 'value',
           (select count(*) from public.checkins c where c.gym_id = p_gym and c.branch_id = any(sc) and c.day = d::date),
           'closed', public.scope_closed(p_gym, sc, d::date)) order by d)
  into pts from generate_series(m0, m1, interval '1 day') d;
  total := public.rows_sum(r, 'visits');
  select count(*) into open_days from jsonb_array_elements(pts) z where not (z ->> 'closed')::boolean;
  return public.report_out(jsonb_build_array(
      public.rk('checkins', 'Check-ins', total, 'count'),
      public.rk('daily_avg', 'Daily average', case when open_days = 0 then 0 else round(total::numeric / open_days, 1) end, 'count'),
      public.rk('came', 'Members who came', public.pct((select count(*) from jsonb_array_elements(r) y where (y ->> 'visits')::int > 0), jsonb_array_length(r)), 'pct'),
      public.rk('regulars', 'Regulars (3+ a week)', (select count(*) from jsonb_array_elements(r) y where (y ->> 'per_week')::numeric >= 3), 'count')),
    'bar', pts, r, jsonb_build_object('month', m0));
end $$;

-- Hours in the gym's time zone. Past days over long ranges come from checkins_daily; today and later from checkins.
create or replace function public.report_peak_hours(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; today date := public.gym_today(p_gym);
  open_days int; r jsonb; total bigint; avg_h numeric;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select count(*) into open_days from generate_series(p_from, least(p_to, today), interval '1 day') d where not public.scope_closed(p_gym, sc, d::date);
  with ph as (
    select hour, sum(count)::bigint n from public.checkins_daily
      where p_to - p_from > 31 and gym_id = p_gym and branch_id = any(sc) and day between p_from and least(p_to, today - 1) group by hour
    union all
    select extract(hour from c.at at time zone tz)::int, count(*) from public.checkins c
      where c.gym_id = p_gym and c.branch_id = any(sc)
        and c.day between case when p_to - p_from > 31 then greatest(p_from, today) else p_from end and p_to group by 1)
  select sum(n) into total from ph;
  avg_h := coalesce(total, 0) / 18.0;
  with ph as (
    select hour, sum(count)::bigint n from public.checkins_daily
      where p_to - p_from > 31 and gym_id = p_gym and branch_id = any(sc) and day between p_from and least(p_to, today - 1) group by hour
    union all
    select extract(hour from c.at at time zone tz)::int, count(*) from public.checkins c
      where c.gym_id = p_gym and c.branch_id = any(sc)
        and c.day between case when p_to - p_from > 31 then greatest(p_from, today) else p_from end and p_to group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('hour', public.hour_label(h), 'h', h, 'checkins', coalesce(x.n, 0),
           'per_day', case when open_days = 0 then 0 else round(coalesce(x.n, 0)::numeric / open_days, 1) end,
           'note', case when coalesce(x.n, 0) >= avg_h * 1.5 and coalesce(x.n, 0) > 0 then 'busy' when coalesce(x.n, 0) <= avg_h * 0.5 then 'quiet' else 'normal' end)
         order by h), '[]')
  into r
  from generate_series(0, 23) h left join (select hour, sum(n) n from ph group by hour) x on x.hour = h
  where h between 5 and 22 or coalesce(x.n, 0) > 0;
  return public.report_out(jsonb_build_array(
      public.rk('checkins', 'Check-ins', public.rows_sum(r, 'checkins'), 'count'),
      public.rk('busiest', 'Busiest hour', (select y ->> 'hour' from jsonb_array_elements(r) y where (y ->> 'checkins')::int > 0 order by (y ->> 'checkins')::int desc, (y ->> 'h')::int limit 1), 'text'),
      public.rk('morning', 'Morning peak', (select y ->> 'hour' from jsonb_array_elements(r) y where (y ->> 'h')::int < 12 and (y ->> 'checkins')::int > 0 order by (y ->> 'checkins')::int desc, (y ->> 'h')::int limit 1), 'text'),
      public.rk('quietest', 'Quietest hour', (select y ->> 'hour' from jsonb_array_elements(r) y where (y ->> 'h')::int between 5 and 22 order by (y ->> 'checkins')::int, (y ->> 'h')::int limit 1), 'text')),
    'bar', (select jsonb_agg(jsonb_build_object('label', y ->> 'hour', 'value', (y ->> 'checkins')::int)) from jsonb_array_elements(r) y), r);
end $$;

-- Members on an active plan not seen for 5+ open days (closed days never count). A snapshot as of today.
create or replace function public.report_absentees(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); today date := public.gym_today(p_gym); r jsonb;
begin
  with od as (select b branch_id, d::date as day from unnest(sc) b, generate_series(today - 120, today - 1, interval '1 day') d
              where not public.is_closed_day(p_gym, b, d::date))
  select coalesce(jsonb_agg(jsonb_build_object('member_no', x.member_no, 'name', x.name, 'last_visit', x.last, 'days_away', x.away,
           'plan', x.plan_name, 'trainer', x.trainer, 'phone', x.phone, 'member_id', x.id) order by x.away desc, x.name), '[]')
  into r
  from (select m.id, m.member_no, m.name, m.phone, v.plan_name, t.name trainer, lv.last,
               (select count(*) from od o where o.branch_id = m.branch_id and o.day > coalesce(lv.last, m.joined_on - 1))::int away
        from public.members m join public.member_status_v v on v.member_id = m.id
        left join public.staff t on t.id = m.trainer_id
        left join lateral (select max(c.day) last from public.checkins c where c.member_id = m.id) lv on true
        where m.gym_id = p_gym and m.branch_id = any(sc) and v.status in ('active', 'expiring', 'fee_due')
          and not exists (select 1 from public.checkins c where c.member_id = m.id and c.day = today)) x
  where x.away >= 5;
  return public.report_out(jsonb_build_array(
      public.rk('away5', 'Away 5+ days', jsonb_array_length(r), 'count'),
      public.rk('away10', 'Away 10+ days', (select count(*) from jsonb_array_elements(r) y where (y ->> 'days_away')::int >= 10), 'count'),
      public.rk('with_trainer', 'With a trainer', (select count(*) from jsonb_array_elements(r) y where y ->> 'trainer' is not null), 'count')),
    'bar', (select jsonb_agg(jsonb_build_object('label', b.l, 'value', (select count(*) from jsonb_array_elements(r) y where (y ->> 'days_away')::int between b.lo and b.hi)) order by b.lo)
            from (values ('5–9', 5, 9), ('10–19', 10, 19), ('20–29', 20, 29), ('30+', 30, 100000)) b(l, lo, hi)),
    r);
end $$;

-- ======================================================================= Money
create or replace function public.report_collections(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); r jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('date', pa.received_on, 'receipt', pa.receipt_no, 'member_no', m.member_no, 'member', m.name,
           'plan', coalesce(pl.name, case when pa.event_registration_id is not null then 'Event fee' end), 'method', pa.method,
           'collected_by', s.name, 'amount_paise', pa.amount_paise, 'branch', b.name,
           'part', ms.id is not null and pa.amount_paise < ms.price_paise - ms.discount_paise) order by pa.received_on desc, pa.created_at desc), '[]')
  into r
  from public.payments pa join public.members m on m.id = pa.member_id join public.branches b on b.id = pa.branch_id
  left join public.memberships ms on ms.id = pa.membership_id left join public.plans pl on pl.id = ms.plan_id
  left join public.staff s on s.id = pa.received_by
  where pa.gym_id = p_gym and pa.voided_at is null and pa.branch_id = any(sc) and pa.received_on between p_from and p_to;
  return public.report_out(jsonb_build_array(
      public.rk('collected', 'Collected', public.rows_sum(r, 'amount_paise'), 'money'),
      public.rk('payments', 'Payments', jsonb_array_length(r), 'count'),
      public.rk('average', 'Average', case when jsonb_array_length(r) = 0 then 0 else round(public.rows_sum(r, 'amount_paise')::numeric / jsonb_array_length(r)) end, 'money'),
      public.rk('part', 'Part payments', (select count(*) from jsonb_array_elements(r) y where (y ->> 'part')::boolean), 'count')),
    'pie', public.rows_by(r, 'method', 'amount_paise'), r);
end $$;

create or replace function public.report_payment_methods(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); r jsonb; total bigint;
begin
  select coalesce(sum(pa.amount_paise), 0) into total from public.payments pa
  where pa.gym_id = p_gym and pa.voided_at is null and pa.branch_id = any(sc) and pa.received_on between p_from and p_to;
  select coalesce(jsonb_agg(jsonb_build_object('method', x.method, 'share', public.pct(x.amt, total), 'amount_paise', x.amt, 'payments', x.n) order by x.amt desc), '[]')
  into r
  from (select pa.method::text method, sum(pa.amount_paise) amt, count(*) n from public.payments pa
        where pa.gym_id = p_gym and pa.voided_at is null and pa.branch_id = any(sc) and pa.received_on between p_from and p_to group by 1) x;
  return public.report_out(jsonb_build_array(
      public.rk('total', 'Collected', public.rows_sum(r, 'amount_paise'), 'money'),
      public.rk('upi', 'UPI', coalesce((select (y ->> 'share')::numeric from jsonb_array_elements(r) y where y ->> 'method' = 'upi'), 0), 'pct'),
      public.rk('cash', 'Cash', coalesce((select (y ->> 'share')::numeric from jsonb_array_elements(r) y where y ->> 'method' = 'cash'), 0), 'pct'),
      public.rk('card', 'Card', coalesce((select (y ->> 'share')::numeric from jsonb_array_elements(r) y where y ->> 'method' = 'card'), 0), 'pct')),
    'pie', public.rows_by(r, 'method', 'amount_paise'), r);
end $$;

-- Gym-wide expenses (no branch) count only for "All branches" and only for gym admins (in_scope).
create or replace function public.report_profit(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); r jsonb; coll bigint; exp bigint;
begin
  select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'label', to_char(m, 'Mon YYYY'), 'collected_paise', x.c, 'expenses_paise', y.e,
           'profit_paise', x.c - y.e, 'margin', public.pct(x.c - y.e, x.c)) order by m)
  into r
  from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') m
  cross join lateral (select coalesce(sum(pa.amount_paise), 0)::bigint c from public.payments pa
                      where pa.gym_id = p_gym and pa.voided_at is null and pa.branch_id = any(sc)
                        and pa.received_on between greatest(m::date, p_from) and least((m + interval '1 month')::date - 1, p_to)) x
  cross join lateral (select coalesce(sum(e.amount_paise), 0)::bigint e from public.expenses e
                      where e.gym_id = p_gym and (case when e.branch_id is null then p_branch is null and public.is_owner(p_gym) else e.branch_id = any(sc) end)
                        and e.spent_on between greatest(m::date, p_from) and least((m + interval '1 month')::date - 1, p_to)) y;
  coll := public.rows_sum(r, 'collected_paise'); exp := public.rows_sum(r, 'expenses_paise');
  return public.report_out(jsonb_build_array(
      public.rk('collected', 'Collected', coll, 'money'),
      public.rk('expenses', 'Expenses', exp, 'money'),
      public.rk('profit', 'Profit', coll - exp, 'money'),
      public.rk('margin', 'Margin', public.pct(coll - exp, coll), 'pct'),
      public.rk('biggest', 'Biggest cost', (select e.category from public.expenses e
          where e.gym_id = p_gym and (case when e.branch_id is null then p_branch is null and public.is_owner(p_gym) else e.branch_id = any(sc) end)
            and e.spent_on between p_from and p_to group by e.category order by sum(e.amount_paise) desc limit 1), 'text')),
    'bar', (select jsonb_agg(jsonb_build_object('label', z ->> 'label', 'value', (z ->> 'profit_paise')::bigint)) from jsonb_array_elements(r) z), r);
end $$;

-- ======================================================================= Growth
create or replace function public.report_leads(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; today date := public.gym_today(p_gym); r jsonb; enq bigint; joined bigint;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('source', x.source, 'enquiries', x.n, 'trials', x.trials, 'joined', x.joined,
           'conversion', public.pct(x.joined, x.n), 'revenue_paise', x.rev) order by x.n desc, x.source), '[]')
  into r
  from (select coalesce(nullif(l.source, ''), 'Other') source, count(*) n, count(*) filter (where l.stage = 'trial') trials,
               count(*) filter (where l.stage = 'joined') joined,
               coalesce(sum((select sum(pa.amount_paise) from public.payments pa where pa.member_id = l.member_id and pa.voided_at is null)) filter (where l.stage = 'joined'), 0)::bigint rev
        from public.leads l where l.gym_id = p_gym and public.in_scope(l.branch_id, sc, p_gym)
          and (l.created_at at time zone tz)::date between p_from and p_to group by 1) x;
  enq := public.rows_sum(r, 'enquiries'); joined := public.rows_sum(r, 'joined');
  return public.report_out(jsonb_build_array(
      public.rk('enquiries', 'Enquiries', enq, 'count'),
      public.rk('joined', 'Joined', joined, 'count'),
      public.rk('conversion', 'Conversion', public.pct(joined, enq), 'pct'),
      public.rk('best_source', 'Best source', (select y ->> 'source' from jsonb_array_elements(r) y where (y ->> 'joined')::int > 0 order by (y ->> 'joined')::int desc, y ->> 'source' limit 1), 'text'),
      public.rk('follow_ups', 'Open follow-ups', (select count(*) from public.leads l where l.gym_id = p_gym and public.in_scope(l.branch_id, sc, p_gym)
          and l.stage not in ('joined', 'lost') and l.follow_up_on <= today), 'count')),
    'bar', public.rows_by(r, 'source', 'joined'), r);
end $$;

-- Churn: members active at the start of a month who are no longer active at its end (§4.3).
create or replace function public.report_retention(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); grace int; today date := public.gym_today(p_gym); r jsonb;
  lm date := (date_trunc('month', public.gym_today(p_gym)) - interval '1 month')::date; churn_last numeric;
begin
  select g.grace_days into grace from public.gyms g where g.id = p_gym;
  select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'label', to_char(m, 'Mon YYYY'), 'active_start', x.a0, 'joined', x.j,
           'left', x.l, 'active_end', x.a1, 'churn', public.pct(x.l, x.a0)) order by m)
  into r
  from generate_series(date_trunc('month', p_from), date_trunc('month', least(p_to, today)), interval '1 month') m
  cross join lateral (
    select count(*) filter (where s0) a0, count(*) filter (where s1) a1, count(*) filter (where s0 and not s1) l,
           count(*) filter (where mm.joined_on >= m::date and mm.joined_on <= least((m + interval '1 month')::date - 1, today)) j
    from (select m2.joined_on, public.member_active_on(m2.id, grace, m::date) s0,
                 public.member_active_on(m2.id, grace, least((m + interval '1 month')::date - 1, today)) s1
          from public.members m2 where m2.gym_id = p_gym and m2.branch_id = any(sc) and m2.joined_on <= least((m + interval '1 month')::date - 1, today)) mm) x;
  select public.pct(count(*) filter (where s0 and not s1), count(*) filter (where s0)) into churn_last
  from (select public.member_active_on(m2.id, grace, lm) s0, public.member_active_on(m2.id, grace, (lm + interval '1 month')::date - 1) s1
        from public.members m2 where m2.gym_id = p_gym and m2.branch_id = any(sc)) z;
  return public.report_out(jsonb_build_array(
      public.rk('active_now', 'Active now', (select count(*) from public.members m2 where m2.gym_id = p_gym and m2.branch_id = any(sc) and public.member_active_on(m2.id, grace, today)), 'count'),
      public.rk('churn_last', 'Churn last month', churn_last, 'pct'),
      public.rk('net', 'Net growth', public.rows_sum(r, 'joined') - public.rows_sum(r, 'left'), 'count')),
    'bar', (select jsonb_agg(jsonb_build_object('label', z ->> 'label', 'value', (z ->> 'left')::int)) from jsonb_array_elements(r) z), coalesce(r, '[]'));
end $$;

-- ======================================================================= Team
create or replace function public.report_trainers(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; grace int; r jsonb;
begin
  select g.timezone, g.grace_days into tz, grace from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('trainer_no', t.staff_no, 'trainer', t.name, 'members', x.members, 'pt_sessions', x.done,
           'renewal_rate', public.pct(x.renewed, x.due), 'rating', null, 'pt_revenue_paise', x.rev, 'staff_id', t.id) order by t.name), '[]')
  into r
  from public.staff t
  cross join lateral (
    select (select count(*) from public.members m where m.trainer_id = t.id and m.branch_id = any(sc)) members,
           (select count(*) from public.pt_sessions p join public.members m on m.id = p.member_id where p.trainer_id = t.id and p.status = 'done'
              and m.branch_id = any(sc) and (p.starts_at at time zone tz)::date between p_from and p_to) done,
           (select count(*) from public.memberships ms join public.members m on m.id = ms.member_id where m.trainer_id = t.id and m.branch_id = any(sc)
              and ms.state <> 'cancelled' and ms.ends_on between p_from and p_to) due,
           (select count(*) from public.memberships ms join public.members m on m.id = ms.member_id where m.trainer_id = t.id and m.branch_id = any(sc)
              and ms.state <> 'cancelled' and ms.ends_on between p_from and p_to
              and exists (select 1 from public.memberships ns where ns.member_id = ms.member_id and ns.id <> ms.id and ns.state <> 'cancelled'
                          and ns.starts_on > ms.starts_on and ns.starts_on <= ms.ends_on + grace + 1)) renewed,
           (select coalesce(sum(ms.price_paise - ms.discount_paise), 0) from public.memberships ms join public.members m on m.id = ms.member_id
              where m.trainer_id = t.id and m.branch_id = any(sc) and ms.state <> 'cancelled' and ms.pt_sessions_total > 0
                and ms.starts_on between p_from and p_to)::bigint rev) x
  where t.gym_id = p_gym and t.role = 'trainer' and t.status = 'active'
    and exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = any(sc));
  return public.report_out(jsonb_build_array(
      public.rk('trainers', 'Trainers', jsonb_array_length(r), 'count'),
      public.rk('pt_sessions', 'PT sessions', public.rows_sum(r, 'pt_sessions'), 'count'),
      public.rk('best_renewal', 'Best renewal rate', (select y ->> 'trainer' from jsonb_array_elements(r) y where (y ->> 'renewal_rate')::numeric > 0
          order by (y ->> 'renewal_rate')::numeric desc limit 1), 'text')),
    'bar', public.rows_by(r, 'trainer', 'pt_sessions'), r);
end $$;

-- Tasks are due on open days only. On time: opening by 11:00, midday by 16:00, closing the same day.
create or replace function public.report_checklists(p_gym uuid, p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sc uuid[] := public.report_scope(p_gym, p_branch, p_from, p_to); tz text; today date := public.gym_today(p_gym); r jsonb;
begin
  select g.timezone into tz from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'label', to_char(d, 'Dy DD Mon'), 'tasks', x.tasks, 'done', x.done, 'on_time', x.on_time,
           'missed', case when d::date < today then greatest(x.tasks - x.done, 0) else 0 end) order by d), '[]')
  into r
  from generate_series(p_from, least(p_to, today), interval '1 day') d
  cross join lateral (
    select count(*) tasks, count(cd.id) done,
           count(cd.id) filter (where (cd.done_at at time zone tz)::date = d::date and extract(hour from cd.done_at at time zone tz)
                                 < case t.slot when 'opening' then 11 when 'midday' then 16 else 24 end) on_time
    from public.checklist_tasks t left join public.checklist_done cd on cd.task_id = t.id and cd.day = d::date
    where t.gym_id = p_gym and t.active and t.branch_id = any(sc) and (t.created_at at time zone tz)::date <= d::date
      and not public.is_closed_day(p_gym, t.branch_id, d::date)) x;
  return public.report_out(jsonb_build_array(
      public.rk('done_today', 'Done today', coalesce((select (y ->> 'done')::int from jsonb_array_elements(r) y where (y ->> 'day')::date = today), 0), 'count'),
      public.rk('on_time_week', 'On time this week', public.pct(
          (select coalesce(sum((y ->> 'on_time')::int), 0) from jsonb_array_elements(r) y where (y ->> 'day')::date > today - 7),
          (select coalesce(sum((y ->> 'tasks')::int), 0) from jsonb_array_elements(r) y where (y ->> 'day')::date > today - 7)), 'pct'),
      public.rk('missed', 'Missed', public.rows_sum(r, 'missed'), 'count')),
    'bar', (select jsonb_agg(jsonb_build_object('label', y ->> 'label', 'value', (y ->> 'done')::int)) from jsonb_array_elements(r) y), r);
end $$;

-- ======================================================================= Scheduled emails
create or replace function public.report_names() returns text[]
language sql immutable set search_path = '' as $$
  select array['new_joins', 'renewals', 'pt', 'expiring', 'freezes', 'dues', 'attendance_daily', 'attendance_weekly', 'attendance_monthly',
               'peak_hours', 'absentees', 'collections', 'payment_methods', 'profit', 'leads', 'retention', 'trainers', 'checklists']
$$;

-- p_frequency 'off' removes the schedule. Up to 5 extra emails; the staff member's own email is always included by the sender.
create or replace function public.report_schedule_set(p_report text, p_frequency text, p_emails text[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; em text[]; e text; row public.report_schedules;
begin
  s := public.require_perm('reports');
  if not (p_report = any(public.report_names())) then perform public.bad_input('bad_report'); end if;
  if p_frequency = 'off' then
    delete from public.report_schedules where staff_id = s.id and report = p_report;
    return jsonb_build_object('report', p_report, 'frequency', 'off');
  end if;
  if p_frequency not in ('daily', 'weekly', 'monthly') then perform public.bad_input('bad_frequency'); end if;
  em := '{}';
  foreach e in array coalesce(p_emails, '{}') loop
    e := lower(trim(e));
    continue when e = '';
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform public.bad_input('bad_email'); end if;
    if not (e = any(em)) then em := em || e; end if;
  end loop;
  if cardinality(em) > 5 then perform public.bad_input('too_many_emails'); end if;
  if s.email is null and cardinality(em) = 0 then perform public.bad_input('email_required'); end if;
  insert into public.report_schedules (gym_id, staff_id, report, frequency, emails)
  values (s.gym_id, s.id, p_report, p_frequency, em)
  on conflict (staff_id, report) do update set frequency = excluded.frequency, emails = excluded.emails
  returning * into row;
  return jsonb_build_object('report', row.report, 'frequency', row.frequency, 'emails', to_jsonb(row.emails));
end $$;

create or replace function public.report_schedules() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('reports');
  return coalesce((select jsonb_agg(jsonb_build_object('report', r.report, 'frequency', r.frequency, 'emails', to_jsonb(r.emails), 'last_sent_on', r.last_sent_on) order by r.report)
    from public.report_schedules r where r.staff_id = s.id), '[]');
end $$;

-- ---------- Grants ----------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'refresh_checkins_daily', 'report_scope', 'rk', 'report_out', 'pct', 'hour_label', 'scope_closed', 'rows_by', 'rows_sum', 'member_active_on',
    'report_new_joins', 'report_renewals', 'report_pt', 'report_expiring', 'report_freezes', 'report_dues', 'report_attendance_daily',
    'report_attendance_weekly', 'report_attendance_monthly', 'report_peak_hours', 'report_absentees', 'report_collections',
    'report_payment_methods', 'report_profit', 'report_leads', 'report_retention', 'report_trainers', 'report_checklists',
    'report_names', 'report_schedule_set', 'report_schedules')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function
  public.report_new_joins(uuid, uuid, date, date), public.report_renewals(uuid, uuid, date, date), public.report_pt(uuid, uuid, date, date),
  public.report_expiring(uuid, uuid, date, date), public.report_freezes(uuid, uuid, date, date), public.report_dues(uuid, uuid, date, date),
  public.report_attendance_daily(uuid, uuid, date), public.report_attendance_weekly(uuid, uuid, date), public.report_attendance_monthly(uuid, uuid, date),
  public.report_peak_hours(uuid, uuid, date, date), public.report_absentees(uuid, uuid, date, date), public.report_collections(uuid, uuid, date, date),
  public.report_payment_methods(uuid, uuid, date, date), public.report_profit(uuid, uuid, date, date), public.report_leads(uuid, uuid, date, date),
  public.report_retention(uuid, uuid, date, date), public.report_trainers(uuid, uuid, date, date), public.report_checklists(uuid, uuid, date, date),
  public.report_schedule_set(text, text, text[]), public.report_schedules()
to authenticated;
-- The old 3-argument reports stay callable as before.
grant execute on function public.report_collections(uuid, date, date), public.report_dues(uuid, date, date),
  public.report_leads(uuid, date, date), public.report_trainers(uuid, date, date) to authenticated;
