-- Update 1.1 (docs/SUPER-ADMIN-AND-REPORTS.md §3): platform tables, the new gym status, HQ admins and roles,
-- and the append-only audit log. Additive only: the old text gyms.status stays and is kept in step until a later
-- release removes it.

create type public.gym_status as enum ('trial', 'active', 'overdue', 'read_only', 'disabled');
create type public.hq_role as enum ('super_admin', 'support', 'billing', 'read_only');

-- ---------- Gyms ----------
create sequence public.gym_code_seq;
alter table public.gyms
  add column gym_code text unique,
  add column city text,
  add column status_v2 public.gym_status,
  add column status_reason text,
  add column feature_overrides jsonb not null default '{}',
  add column limit_overrides jsonb not null default '{}',
  add column hq_note text;

-- Existing gyms in the order they joined: GP-0001, GP-0002, …
update public.gyms g set gym_code = 'GP-' || lpad(nextval('public.gym_code_seq')::text, 4, '0')
from (select id from public.gyms order by created_at, id) o where o.id = g.id;
alter table public.gyms alter column gym_code set default 'GP-' || lpad(nextval('public.gym_code_seq')::text, 4, '0');

create or replace function public.status_from_old(s text) returns public.gym_status
language sql immutable set search_path = '' as $$
  select case s when 'paused' then 'disabled' when 'pending' then 'trial' when 'trial' then 'trial' else 'active' end::public.gym_status
$$;
create or replace function public.status_to_old(s public.gym_status) returns text
language sql immutable set search_path = '' as $$
  select case when s = 'disabled' then 'paused' else 'active' end
$$;

update public.gyms set status_v2 = public.status_from_old(status);
alter table public.gyms alter column status_v2 set not null;

-- Whichever column a write changes wins; the other follows.
create or replace function public.gyms_status_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status_v2 is null then new.status_v2 := public.status_from_old(new.status); end if;
  elsif new.status_v2 is distinct from old.status_v2 then
    null;
  elsif new.status is distinct from old.status then
    new.status_v2 := public.status_from_old(new.status);
  end if;
  new.status := public.status_to_old(new.status_v2);
  return new;
end $$;
create trigger gyms_status_sync before insert or update of status, status_v2 on public.gyms
  for each row execute function public.gyms_status_sync();

-- ---------- Plans and subscriptions ----------
create table public.platform_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  monthly_paise int not null check (monthly_paise > 0),
  yearly_paise int not null check (yearly_paise > 0),
  max_branches int not null check (max_branches >= 1),
  max_members int not null check (max_members >= 1),
  max_staff int not null check (max_staff >= 1),
  features jsonb not null default '{}',
  description text,
  trial_days int not null default 14 check (trial_days between 0 and 90),
  on_sale boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create unique index platform_plans_name_uq on public.platform_plans (lower(name));

insert into public.platform_plans (name, monthly_paise, yearly_paise, max_branches, max_members, max_staff, features, description, sort) values
  ('Starter', 99900, 999000, 1, 300, 5,
   '{"events":false,"diet":false,"leads":false,"multi_branch":false,"scheduled_reports":false,"priority_support":false,"own_domain":false}',
   'One branch, the essentials.', 1),
  ('Growth', 249900, 2499000, 3, 1500, 20,
   '{"events":true,"diet":true,"leads":true,"multi_branch":true,"scheduled_reports":true,"priority_support":false,"own_domain":false}',
   'Up to three branches with leads, events, diet plans and scheduled reports.', 2),
  ('Pro', 499900, 4999000, 10, 10000, 100,
   '{"events":true,"diet":true,"leads":true,"multi_branch":true,"scheduled_reports":true,"priority_support":true,"own_domain":true}',
   'For chains: up to ten branches and priority support.', 3);

create table public.gym_subscriptions (
  gym_id uuid primary key references public.gyms on delete cascade,
  plan_id uuid not null references public.platform_plans on delete restrict,
  cycle text not null check (cycle in ('monthly', 'yearly')),
  price_paise int not null check (price_paise >= 0),
  trial_ends_on date, paid_till date, next_invoice_on date,
  pending_plan_id uuid references public.platform_plans on delete restrict,
  pending_cycle text check (pending_cycle in ('monthly', 'yearly')),
  updated_at timestamptz not null default now()
);
-- Every plan a gym was ever on, so a used plan can't be deleted later.
create table public.gym_plan_history (
  gym_id uuid not null references public.gyms on delete cascade,
  plan_id uuid not null references public.platform_plans on delete restrict,
  since timestamptz not null default now(),
  primary key (gym_id, plan_id, since)
);
create or replace function public.gym_subscriptions_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.plan_id is distinct from old.plan_id then
    insert into public.gym_plan_history (gym_id, plan_id) values (new.gym_id, new.plan_id) on conflict do nothing;
  end if;
  if new.pending_plan_id is not null then
    insert into public.gym_plan_history (gym_id, plan_id) values (new.gym_id, new.pending_plan_id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger gym_subscriptions_history after insert or update on public.gym_subscriptions
  for each row execute function public.gym_subscriptions_history();

create sequence public.platform_invoice_seq;
create table public.platform_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text unique not null,
  gym_id uuid not null references public.gyms on delete cascade,
  plan_id uuid references public.platform_plans on delete restrict,
  period_from date, period_to date,
  issued_on date not null, due_on date not null,
  amount_paise int not null check (amount_paise >= 0), gst_paise int not null default 0,
  status text not null default 'open' check (status in ('open', 'paid', 'overdue', 'written_off')),
  paid_on date,
  created_at timestamptz not null default now(),
  unique (gym_id, period_from)
);
create table public.platform_payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  invoice_id uuid references public.platform_invoices,
  amount_paise int not null check (amount_paise > 0),
  method text not null check (method in ('upi', 'bank', 'cheque', 'cash', 'online')),
  reference text, received_on date not null,
  recorded_by uuid,
  created_at timestamptz not null default now()
);

-- ---------- HQ admins and sessions ----------
create table public.hq_admins (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null,
  email text not null unique,
  role public.hq_role not null,
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  is_first boolean not null default false,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now()
);
-- One row per signed-in HQ session (after the two-step check): 12 hours at most, 30 minutes idle.
create table public.hq_sessions (
  session_id uuid primary key,
  admin_id uuid not null references public.hq_admins on delete cascade,
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  ended_at timestamptz
);
-- Read-only support views of one gym, 30 minutes each.
create table public.hq_support_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.hq_admins on delete cascade,
  gym_id uuid not null references public.gyms on delete cascade,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  ended_at timestamptz
);
create index hq_support_sessions_admin on public.hq_support_sessions (admin_id, expires_at);

-- ---------- Audit (append-only, kept 7 years) ----------
create table public.platform_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_user uuid, actor_name text not null, actor_role text not null,
  action text not null,
  gym_id uuid references public.gyms on delete set null,
  target text, details jsonb not null default '{}',
  ip inet, user_agent text
);
create index platform_audit_at on public.platform_audit (at);
create index platform_audit_gym on public.platform_audit (gym_id, at);
create or replace function public.platform_audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'platform_audit is append-only'; end $$;
create trigger platform_audit_no_update before update or delete on public.platform_audit
  for each row execute function public.platform_audit_immutable();
create trigger platform_audit_no_truncate before truncate on public.platform_audit
  for each statement execute function public.platform_audit_immutable();

-- ---------- Tickets, announcements, settings, metrics, report schedules ----------
create sequence public.support_ticket_seq;
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no text unique not null default 'T-' || lpad(nextval('public.support_ticket_seq')::text, 5, '0'),
  gym_id uuid not null references public.gyms on delete cascade,
  raised_by uuid references public.staff on delete set null,
  subject text not null check (length(subject) between 3 and 140),
  body text check (length(body) <= 4000),
  screenshot_path text,
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  status text not null default 'open' check (status in ('open', 'waiting', 'solved')),
  assigned_to uuid references public.hq_admins on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets on delete cascade,
  from_hq boolean not null, author uuid, author_name text,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create table public.hq_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 3 and 120),
  body text check (length(body) <= 2000),
  audience text not null check (audience in ('all', 'active', 'trial', 'overdue', 'growth_pro')),
  sent_at timestamptz not null default now(),
  reach int not null default 0,
  created_by uuid references public.hq_admins on delete set null
);
create table public.hq_announcement_dismissals (
  announcement_id uuid references public.hq_announcements on delete cascade,
  user_id uuid references auth.users on delete cascade,
  primary key (announcement_id, user_id)
);
create table public.platform_settings (
  id int primary key default 1 check (id = 1),
  trial_days int not null default 14 check (trial_days between 0 and 90),
  member_grace_days int not null default 7 check (member_grace_days between 0 and 30),
  read_only_after int not null default 7 check (read_only_after between 1 and 60),
  disable_after int not null default 15 check (disable_after between 2 and 120),
  gstin text, invoice_prefix text not null default 'GP/26-27/',
  support_phone text, support_email text,
  reminders boolean not null default true,
  allow_signups boolean not null default true,
  enforce_dry_run boolean not null default true,
  check (disable_after > read_only_after)
);
insert into public.platform_settings (id) values (1);
create table public.platform_metrics_daily (day date primary key, uptime_pct numeric, errors int, push_sent int, db_mb int);
create table public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  staff_id uuid not null references public.staff on delete cascade,
  report text not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  branch_id uuid references public.branches on delete cascade,
  emails text[] not null default '{}',
  last_sent_on date,
  created_at timestamptz not null default now(),
  unique (staff_id, report)
);

-- Every foreign key gets an index (schema test).
create index gym_subscriptions_plan on public.gym_subscriptions (plan_id);
create index gym_subscriptions_pending_plan on public.gym_subscriptions (pending_plan_id);
create index gym_plan_history_plan on public.gym_plan_history (plan_id);
create index platform_invoices_plan on public.platform_invoices (plan_id);
create index platform_payments_gym on public.platform_payments (gym_id, received_on);
create index platform_payments_invoice on public.platform_payments (invoice_id);
create index hq_sessions_admin on public.hq_sessions (admin_id);
create index hq_support_sessions_gym on public.hq_support_sessions (gym_id);
create index support_tickets_gym on public.support_tickets (gym_id, created_at);
create index support_tickets_raised_by on public.support_tickets (raised_by);
create index support_tickets_assigned on public.support_tickets (assigned_to);
create index support_messages_ticket on public.support_messages (ticket_id, created_at);
create index hq_announcements_created_by on public.hq_announcements (created_by);
create index hq_announcement_dismissals_user on public.hq_announcement_dismissals (user_id);
create index report_schedules_gym on public.report_schedules (gym_id);
create index report_schedules_branch on public.report_schedules (branch_id);

-- ---------- Helpers ----------
-- The caller's HQ role: an active admin, after the two-step check, in a live HQ session.
create or replace function public.hq_role() returns public.hq_role
language sql stable security definer set search_path = '' as $$
  select a.role from public.hq_admins a
  join public.hq_sessions s on s.admin_id = a.user_id
  where a.user_id = (select auth.uid()) and a.status = 'active'
    and (select auth.jwt()) ->> 'aal' = 'aal2'
    and s.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
    and s.ended_at is null and s.started_at > now() - interval '12 hours' and s.last_seen > now() - interval '30 minutes'
$$;

-- §2.7 permissions per role.
create or replace function public.hq_can_role(r public.hq_role, p text) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when r is null then false
    when r = 'super_admin' then p in ('gyms.view','gyms.add','gyms.status','billing','support','announce','admins','audit','plans')
    when r = 'support' then p in ('gyms.view','gyms.add','support','announce','audit')
    when r = 'billing' then p in ('gyms.view','gyms.status','billing','audit')
    when r = 'read_only' then p in ('gyms.view','audit')
    else false end
$$;
create or replace function public.hq_can(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.hq_can_role(public.hq_role(), p)
$$;

-- Jobs and HQ functions run their own writes past the gym write guard (see gym_status migration).
create or replace function public.system_mode() returns void
language sql volatile set search_path = '' as $$
  select set_config('gp.system', '1', true)
$$;

-- Writes one audit row. Actor: the HQ admin calling, else System.
create or replace function public.platform_log(p_action text, p_gym uuid, p_target text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare a public.hq_admins; h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
begin
  select * into a from public.hq_admins where user_id = (select auth.uid());
  insert into public.platform_audit (actor_user, actor_name, actor_role, action, gym_id, target, details, ip, user_agent)
  values (a.user_id, coalesce(a.name, 'System'), coalesce(a.role::text, 'System'), p_action, p_gym, p_target, coalesce(p_details, '{}'),
          nullif(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1), '')::inet, h ->> 'user-agent');
exception when invalid_text_representation then
  insert into public.platform_audit (actor_user, actor_name, actor_role, action, gym_id, target, details)
  values (a.user_id, coalesce(a.name, 'System'), coalesce(a.role::text, 'System'), p_action, p_gym, p_target, coalesce(p_details, '{}'));
end $$;

-- Limits for a gym that already exists: never below what it uses today.
create or replace function public.platform_backfill_overrides(g uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'branches', (select count(*) from public.branches b where b.gym_id = g),
    'members', (select count(*) from public.members m where m.gym_id = g),
    'staff', (select count(*) from public.staff s where s.gym_id = g and s.status <> 'disabled'))
$$;

-- A subscription for a gym that has none. Existing gyms (p_existing): Growth yearly, paid a year ahead, limits at
-- least today's use, every feature on. New gyms: Growth yearly; trials end after the plan's trial days.
create or replace function public.platform_init_gym(g uuid, p_existing boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.platform_plans; gy public.gyms; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into gy from public.gyms where id = g;
  if exists (select 1 from public.gym_subscriptions where gym_id = g) then return; end if;
  select * into p from public.platform_plans where name = 'Growth';
  insert into public.gym_subscriptions (gym_id, plan_id, cycle, price_paise, trial_ends_on, paid_till, next_invoice_on)
  values (g, p.id, 'yearly', p.yearly_paise,
          case when gy.status_v2 = 'trial' then today + p.trial_days end,
          case when gy.status_v2 <> 'trial' then today + 365 end,
          case when gy.status_v2 = 'trial' then today + p.trial_days else today + 365 end);
  if p_existing then
    update public.gyms set
      limit_overrides = public.platform_backfill_overrides(g),
      feature_overrides = '{"events":true,"diet":true,"leads":true,"multi_branch":true,"scheduled_reports":true}'
    where id = g;
  end if;
end $$;

do $$ declare g uuid; begin
  for g in select id from public.gyms loop perform public.platform_init_gym(g, true); end loop;
end $$;

create or replace function public.gyms_init_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform public.platform_init_gym(new.id, false); return null; end $$;
create trigger gyms_init_subscription after insert on public.gyms
  for each row execute function public.gyms_init_subscription();

-- Platform access and gym access stay separate.
create or replace function public.hq_admins_not_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.staff s where s.user_id = new.user_id) then raise exception 'gym staff cannot be HQ admins'; end if;
  return new;
end $$;
create trigger hq_admins_not_staff before insert or update of user_id on public.hq_admins
  for each row execute function public.hq_admins_not_staff();
create or replace function public.staff_not_hq() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and exists (select 1 from public.hq_admins a where a.user_id = new.user_id) then
    raise exception 'HQ admins cannot be gym staff';
  end if;
  return new;
end $$;
create trigger staff_not_hq before insert or update of user_id on public.staff
  for each row execute function public.staff_not_hq();

-- ---------- Row-level security: reads only; every write goes through a definer function ----------
alter table public.platform_plans enable row level security;
alter table public.gym_subscriptions enable row level security;
alter table public.gym_plan_history enable row level security;
alter table public.platform_invoices enable row level security;
alter table public.platform_payments enable row level security;
alter table public.hq_admins enable row level security;
alter table public.hq_sessions enable row level security;
alter table public.hq_support_sessions enable row level security;
alter table public.platform_audit enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.hq_announcements enable row level security;
alter table public.hq_announcement_dismissals enable row level security;
alter table public.platform_settings enable row level security;
alter table public.platform_metrics_daily enable row level security;
alter table public.report_schedules enable row level security;

create policy plans_read on public.platform_plans for select to authenticated using (on_sale or public.hq_can('gyms.view'));
create policy subs_read on public.gym_subscriptions for select to authenticated using (public.is_owner(gym_id) or public.hq_can('gyms.view'));
create policy plan_history_read on public.gym_plan_history for select to authenticated using (public.hq_can('gyms.view'));
create policy invoices_read on public.platform_invoices for select to authenticated using (public.is_owner(gym_id) or public.hq_can('gyms.view'));
create policy payments_read on public.platform_payments for select to authenticated using (public.is_owner(gym_id) or public.hq_can('gyms.view'));
create policy admins_read on public.hq_admins for select to authenticated using (user_id = (select auth.uid()) or public.hq_can('gyms.view'));
create policy hq_sessions_read on public.hq_sessions for select to authenticated using (admin_id = (select auth.uid()));
create policy support_sessions_read on public.hq_support_sessions for select to authenticated using (admin_id = (select auth.uid()) or public.hq_can('audit'));
create policy audit_read on public.platform_audit for select to authenticated using (public.hq_can('audit'));
create policy tickets_read on public.support_tickets for select to authenticated using (public.is_owner(gym_id) or public.hq_can('support'));
create policy ticket_messages_read on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and (public.is_owner(t.gym_id) or public.hq_can('support'))));
create policy announcements_read on public.hq_announcements for select to authenticated using (public.hq_can('gyms.view'));
create policy dismissals_read on public.hq_announcement_dismissals for select to authenticated using (user_id = (select auth.uid()));
create policy settings_read on public.platform_settings for select to authenticated using (public.hq_can('gyms.view'));
create policy metrics_read on public.platform_metrics_daily for select to authenticated using (public.hq_can('gyms.view'));
create policy schedules_read on public.report_schedules for select to authenticated using (public.has_perm(gym_id, 'reports'));

-- No direct writes by signed-in users (the lockdown's default privileges cover new tables; restated here).
revoke insert, update, delete, truncate on public.platform_plans, public.gym_subscriptions, public.gym_plan_history,
  public.platform_invoices, public.platform_payments, public.hq_admins, public.hq_sessions, public.hq_support_sessions,
  public.platform_audit, public.support_tickets, public.support_messages, public.hq_announcements,
  public.hq_announcement_dismissals, public.platform_settings, public.platform_metrics_daily, public.report_schedules
  from anon, authenticated;

-- Functions: internal unless listed. hq_role/hq_can are predicates used inside policies.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'status_from_old','status_to_old','gyms_status_sync','gym_subscriptions_history','platform_audit_immutable','hq_role','hq_can_role',
    'hq_can','system_mode','platform_log','platform_backfill_overrides','platform_init_gym','gyms_init_subscription','hq_admins_not_staff','staff_not_hq')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.hq_role(), public.hq_can(text) to authenticated;
