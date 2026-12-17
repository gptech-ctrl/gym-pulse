-- Phase 9: PT booking (design §PT). Trainers set weekly PT hours per branch; members book free slots or ask for
-- another time; the trainer accepts or declines; either side cancels. Done and missed sessions move the
-- membership's pt_sessions_used counter.

-- ---------- Schema ----------
alter table public.gyms add column pt_cancel_hours int not null default 2 check (pt_cancel_hours between 0 and 48);

alter table public.pt_sessions
  add column membership_id uuid references public.memberships on delete set null,
  add column branch_id uuid references public.branches,
  add column source text not null default 'staff' check (source in ('staff', 'slot', 'request')),
  add column request_note text,
  add column decision_note text,
  add column created_by_member boolean not null default false;
alter table public.pt_sessions drop constraint pt_sessions_status_check;
alter table public.pt_sessions add constraint pt_sessions_status_check
  check (status in ('requested', 'scheduled', 'done', 'missed', 'cancelled', 'declined'));
-- One live session per trainer per start time: the last guard against two members taking the same slot.
create unique index pt_live_slot on public.pt_sessions (trainer_id, starts_at) where status in ('requested', 'scheduled');
create index on public.pt_sessions (membership_id);
create index on public.pt_sessions (branch_id);

create table public.trainer_hours (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  trainer_id uuid not null references public.staff on delete cascade,
  branch_id uuid not null references public.branches on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = Sunday, as gyms.weekly_off
  starts time not null,
  ends time not null,
  slot_minutes smallint not null default 60 check (slot_minutes in (30, 45, 60)),
  check (starts < ends)
);
create index on public.trainer_hours (gym_id);
create index on public.trainer_hours (trainer_id);
create index on public.trainer_hours (branch_id);
alter table public.trainer_hours enable row level security;
create policy trainer_hours_read on public.trainer_hours for select to authenticated
  using (gym_id in (select public.my_gym_ids()));

-- ---------- Sessions-used counter ----------
create or replace function public.pt_used_counter() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d int := 0; ms uuid;
begin
  if new.status in ('done', 'missed') and old.status not in ('done', 'missed') then d := 1;
  elsif old.status in ('done', 'missed') and new.status not in ('done', 'missed') then d := -1;
  end if;
  if d = 0 then return new; end if;
  ms := coalesce(new.membership_id, (select x.id from public.memberships x where x.member_id = new.member_id and x.state <> 'cancelled'
                                     order by x.ends_on desc, x.created_at desc limit 1));
  update public.memberships set pt_sessions_used = greatest(pt_sessions_used + d, 0) where id = ms;
  return new;
end $$;
create trigger pt_used_counter after update of status on public.pt_sessions
  for each row when (old.status is distinct from new.status) execute function public.pt_used_counter();

-- ---------- Helpers ----------
create or replace function public.pt_balance(p_membership uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select ms.pt_sessions_total - ms.pt_sessions_used
      - (select count(*) from public.pt_sessions p where p.membership_id = ms.id and p.status = 'scheduled')::int
    from public.memberships ms where ms.id = p_membership), 0)
$$;

create or replace function public.pt_current_membership(p_member uuid) returns public.memberships
language sql stable security definer set search_path = '' as $$
  select ms.* from public.memberships ms where ms.member_id = p_member and ms.state <> 'cancelled'
  order by ms.ends_on desc, ms.created_at desc limit 1
$$;

-- "Tue 6:00 am" in gym time.
create or replace function public.pt_when(g uuid, at timestamptz) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(at at time zone (select gy.timezone from public.gyms gy where gy.id = g), 'Dy FMHH12:MI am')
$$;

-- Trainers a member may book: their own trainer if taking clients with hours at the member's branch, otherwise
-- every such trainer of the branch.
create or replace function public.pt_trainers_for(m public.members) returns table (id uuid, name text, staff_no text, assigned boolean)
language sql stable security definer set search_path = '' as $$
  with ok as (
    select s.id, s.name, s.staff_no, s.id is not distinct from m.trainer_id as assigned from public.staff s
    where s.gym_id = m.gym_id and s.role = 'trainer' and s.status = 'active' and s.taking_clients
      and exists (select 1 from public.trainer_hours h where h.trainer_id = s.id and h.branch_id = m.branch_id))
  select * from ok where ok.assigned or not exists (select 1 from ok o2 where o2.assigned)
  order by ok.assigned desc, ok.name
$$;

create or replace function public.pt_free_slots(p_trainer uuid, p_branch uuid, p_from date, p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid; tz text; cut int; n int := greatest(least(coalesce(p_days, 14), 60), 1);
begin
  select s.gym_id into g from public.staff s where s.id = p_trainer;
  -- Only signed-in users may execute this (lockdown), so a missing auth.uid() is an internal caller.
  if g is null or ((select auth.uid()) is not null and g not in (select public.my_gym_ids())) then perform public.forbid(); end if;
  select gy.timezone, gy.pt_cancel_hours into tz, cut from public.gyms gy where gy.id = g;
  return coalesce((select jsonb_agg(jsonb_build_object('starts_at', x.st, 'ends_at', x.en) order by x.st) from (
      select (t.t at time zone tz) as st, ((t.t + make_interval(mins => h.slot_minutes)) at time zone tz) as en, d.d::date as day
      from generate_series(p_from::timestamp, (p_from + n - 1)::timestamp, interval '1 day') d(d)
      join public.trainer_hours h on h.trainer_id = p_trainer and h.branch_id = p_branch and h.weekday = extract(dow from d.d)
      cross join lateral generate_series(d.d + h.starts, d.d + h.ends - make_interval(mins => h.slot_minutes), make_interval(mins => h.slot_minutes)) t(t)
    ) x
    where x.st >= now() + make_interval(hours => cut)
      and not public.is_closed_day(g, p_branch, x.day)
      and not exists (select 1 from public.approvals a where a.staff_id = p_trainer and a.kind = 'leave' and a.status = 'approved'
                      and x.day between (a.payload->>'from')::date and (a.payload->>'to')::date)
      and not exists (select 1 from public.pt_sessions p where p.trainer_id = p_trainer and p.status in ('requested', 'scheduled')
                      and p.starts_at < x.en and p.starts_at > x.st - (x.en - x.st))), '[]');
end $$;

-- Trainer, (optionally) slot, membership on that day and balance; returns the membership to book against.
create or replace function public.pt_check(m public.members, p_trainer uuid, p_at timestamptz, p_slot boolean) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare tz text; d date; ms public.memberships;
begin
  if not exists (select 1 from public.pt_trainers_for(m) t where t.id = p_trainer) then perform public.bad_input('unknown_trainer'); end if;
  select gy.timezone into tz from public.gyms gy where gy.id = m.gym_id;
  d := (p_at at time zone tz)::date;
  if p_slot and not exists (select 1 from jsonb_array_elements(public.pt_free_slots(p_trainer, m.branch_id, d, 1)) x
                            where (x->>'starts_at')::timestamptz = p_at) then
    perform public.bad_input('slot_unavailable');
  end if;
  select x.* into ms from public.memberships x where x.member_id = m.id and x.state <> 'cancelled' and d between x.starts_on and x.ends_on
  order by x.ends_on desc, x.created_at desc limit 1;
  if ms.id is null then perform public.bad_input('no_membership_for_date'); end if;
  if ms.state = 'frozen' and d between coalesce(ms.frozen_from, d) and coalesce(ms.frozen_to, d) then perform public.bad_input('membership_not_active'); end if;
  if public.pt_balance(ms.id) <= 0 then perform public.bad_input('no_sessions_left'); end if;
  return ms.id;
end $$;

-- The insert, with a lost race on pt_live_slot turned into slot_taken.
create or replace function public.pt_insert_session(g uuid, p_trainer uuid, p_member uuid, p_membership uuid, p_branch uuid,
  p_at timestamptz, p_status text, p_source text, p_note text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.pt_sessions (gym_id, trainer_id, member_id, membership_id, branch_id, starts_at, status, source, request_note, created_by_member)
  values (g, p_trainer, p_member, p_membership, p_branch, p_at, p_status, p_source, nullif(left(trim(coalesce(p_note, '')), 200), ''), p_source <> 'staff')
  returning id into v;
  return v;
exception when unique_violation then
  perform public.bad_input('slot_taken');
  return null;
end $$;

-- ---------- Member RPCs ----------
create or replace function public.pt_book(p_trainer uuid, p_starts_at timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; ms uuid; v uuid;
begin
  m := public.require_member();
  ms := public.pt_check(m, p_trainer, p_starts_at, true);
  v := public.pt_insert_session(m.gym_id, p_trainer, m.id, ms, m.branch_id, p_starts_at, 'scheduled', 'slot', null);
  perform public.notify((select s.user_id from public.staff s where s.id = p_trainer), m.gym_id, 'trainer', 'members',
    'PT booked', m.name || ' · ' || public.pt_when(m.gym_id, p_starts_at), '/t/');
  return jsonb_build_object('id', v);
end $$;

create or replace function public.pt_request(p_trainer uuid, p_starts_at timestamptz, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; ms uuid; v uuid;
begin
  m := public.require_member();
  if p_starts_at is null or p_starts_at <= now() then perform public.bad_input('in_past'); end if;
  ms := public.pt_check(m, p_trainer, p_starts_at, false);
  v := public.pt_insert_session(m.gym_id, p_trainer, m.id, ms, m.branch_id, p_starts_at, 'requested', 'request', p_note);
  perform public.notify((select s.user_id from public.staff s where s.id = p_trainer), m.gym_id, 'trainer', 'members',
    'PT request', m.name || ' · ' || public.pt_when(m.gym_id, p_starts_at), '/t/');
  return jsonb_build_object('id', v);
end $$;

create or replace function public.member_pt() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; ms public.memberships; cut int;
begin
  m := public.require_member();
  ms := public.pt_current_membership(m.id);
  select gy.pt_cancel_hours into cut from public.gyms gy where gy.id = m.gym_id;
  return jsonb_build_object(
    'balance', case when ms.id is null then 0 else public.pt_balance(ms.id) end,
    'total', coalesce(ms.pt_sessions_total, 0), 'used', coalesce(ms.pt_sessions_used, 0),
    'cancel_hours', cut, 'membership_id', ms.id, 'branch_id', m.branch_id,
    'today', public.gym_today(m.gym_id), 'tz', (select gy.timezone from public.gyms gy where gy.id = m.gym_id),
    'trainers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'staff_no', t.staff_no, 'assigned', t.assigned)
        order by t.assigned desc, t.name) from public.pt_trainers_for(m) t), '[]'),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'status', p.status, 'source', p.source,
        'trainer', (select s.name from public.staff s where s.id = p.trainer_id), 'flagged_leave', p.flagged_leave,
        'can_cancel', p.starts_at - now() >= make_interval(hours => cut)) order by p.starts_at)
      from public.pt_sessions p where p.member_id = m.id and p.status = 'scheduled' and p.starts_at >= now()), '[]'),
    'past', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'status', p.status,
        'trainer', (select s.name from public.staff s where s.id = p.trainer_id)) order by p.starts_at desc)
      from (select * from public.pt_sessions p0 where p0.member_id = m.id and p0.starts_at < now() and p0.status in ('scheduled', 'done', 'missed', 'cancelled')
            order by p0.starts_at desc limit 20) p), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'note', p.request_note, 'decision_note', p.decision_note,
        'trainer', (select s.name from public.staff s where s.id = p.trainer_id),
        'status', case when p.status = 'requested' and p.starts_at <= now() then 'lapsed' else p.status end) order by p.starts_at)
      from public.pt_sessions p where p.member_id = m.id
        and (p.status = 'requested' or (p.status = 'declined' and p.starts_at > now() - interval '7 days'))), '[]'));
end $$;

-- ---------- Both sides ----------
create or replace function public.pt_respond(p_session uuid, p_accept boolean, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; p public.pt_sessions; v_note text := nullif(left(trim(coalesce(p_note, '')), 200), '');
begin
  s := public.require_staff();
  select * into p from public.pt_sessions x where x.id = p_session and x.gym_id = s.gym_id;
  if p.id is null or not (p.trainer_id = s.id or s.role in ('owner', 'manager')) then perform public.forbid(); end if;
  if p.status <> 'requested' then perform public.bad_input('not_requested'); end if;
  if p_accept then
    if p.starts_at <= now() then perform public.bad_input('in_past'); end if;
    if public.pt_balance(p.membership_id) <= 0 then perform public.bad_input('no_sessions_left'); end if;
    update public.pt_sessions set status = 'scheduled', decision_note = v_note where id = p.id;
  else
    update public.pt_sessions set status = 'declined', decision_note = v_note where id = p.id;
  end if;
  perform public.notify((select m.user_id from public.members m where m.id = p.member_id), p.gym_id, 'member', 'trainer',
    case when p_accept then 'PT session confirmed' else 'PT request declined' end,
    (select t.name from public.staff t where t.id = p.trainer_id) || ' · ' || public.pt_when(p.gym_id, p.starts_at) || coalesce(' · ' || v_note, ''), '/m/pt/');
end $$;

create or replace function public.pt_cancel(p_session uuid, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare p public.pt_sessions; m public.members; s public.staff; cut int; why text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  select * into p from public.pt_sessions x where x.id = p_session;
  if p.id is null then perform public.forbid(); end if;
  m := public.my_member();
  if m.id is not null and m.id = p.member_id then
    if p.status not in ('requested', 'scheduled') then perform public.bad_input('not_cancellable'); end if;
    select gy.pt_cancel_hours into cut from public.gyms gy where gy.id = p.gym_id;
    if p.starts_at - now() < make_interval(hours => cut) then perform public.bad_input('too_late'); end if;
    update public.pt_sessions set status = 'cancelled', decision_note = why where id = p.id;
    perform public.notify((select t.user_id from public.staff t where t.id = p.trainer_id), p.gym_id, 'trainer', 'members',
      'PT session cancelled', m.name || ' · ' || public.pt_when(p.gym_id, p.starts_at), '/t/');
  else
    s := public.require_staff();
    if s.gym_id <> p.gym_id or not (p.trainer_id = s.id or s.role in ('owner', 'manager')) then perform public.forbid(); end if;
    if p.status not in ('requested', 'scheduled') then perform public.bad_input('not_cancellable'); end if;
    update public.pt_sessions set status = 'cancelled', decision_note = why where id = p.id;
    perform public.notify((select x.user_id from public.members x where x.id = p.member_id), p.gym_id, 'member', 'trainer',
      'PT session cancelled', (select t.name from public.staff t where t.id = p.trainer_id) || ' · ' || public.pt_when(p.gym_id, p.starts_at) || coalesce(' · ' || why, ''), '/m/pt/');
  end if;
end $$;

-- ---------- Trainer hours ----------
create or replace function public.set_trainer_hours(p_rows jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; r jsonb;
begin
  s := public.require_staff();
  if s.role <> 'trainer' then perform public.forbid(); end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then perform public.bad_input('bad_hours'); end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = (r->>'branch_id')::uuid) then
      perform public.bad_input('unknown_branch');
    end if;
    if coalesce((r->>'weekday')::int, -1) not between 0 and 6 or coalesce((r->>'slot_minutes')::int, 60) not in (30, 45, 60)
       or (r->>'starts') is null or (r->>'ends') is null or (r->>'starts')::time >= (r->>'ends')::time then
      perform public.bad_input('bad_hours');
    end if;
  end loop;
  delete from public.trainer_hours where trainer_id = s.id;
  insert into public.trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)
  select s.gym_id, s.id, (x->>'branch_id')::uuid, (x->>'weekday')::smallint, (x->>'starts')::time, (x->>'ends')::time, coalesce((x->>'slot_minutes')::smallint, 60)
  from jsonb_array_elements(p_rows) x;
  perform public.log_activity(s.gym_id, 'pt.hours_updated', 'staff', s.id, jsonb_build_object('rows', jsonb_array_length(p_rows)));
end $$;

create or replace function public.my_trainer_hours() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'branch_id', h.branch_id, 'weekday', h.weekday,
        'starts', to_char(h.starts, 'HH24:MI'), 'ends', to_char(h.ends, 'HH24:MI'), 'slot_minutes', h.slot_minutes) order by h.weekday, h.starts)
      from public.trainer_hours h where h.trainer_id = s.id), '[]'),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
      from public.staff_branches sb join public.branches b on b.id = sb.branch_id where sb.staff_id = s.id and b.active), '[]'));
end $$;

-- ---------- Owner ----------
create or replace function public.pt_adjust(p_member uuid, p_delta int, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; ms public.memberships; total int; booked int;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  ms := public.pt_current_membership(m.id);
  if ms.id is null then perform public.bad_input('no_current_membership'); end if;
  total := ms.pt_sessions_total + coalesce(p_delta, 0);
  booked := ms.pt_sessions_used + (select count(*) from public.pt_sessions p where p.membership_id = ms.id and p.status = 'scheduled')::int;
  if total < booked then perform public.bad_input('below_booked'); end if;
  update public.memberships set pt_sessions_total = total where id = ms.id;
  perform public.log_activity(m.gym_id, 'pt.adjusted', 'member', m.id,
    jsonb_build_object('delta', p_delta, 'total', total, 'reason', nullif(left(trim(coalesce(p_reason, '')), 200), '')));
  return jsonb_build_object('total', total, 'balance', public.pt_balance(ms.id));
end $$;

-- ---------- Reads and writes that gain PT fields ----------

create or replace function public.trainer_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; g uuid; today date; nowl timestamp; sh public.staff_shifts; tz text; codes boolean;
begin
  s := public.require_staff(); g := s.gym_id; today := public.gym_today(g); nowl := public.gym_now(g);
  select timezone into tz from public.gyms where id = g;
  select * into sh from public.staff_shifts x where x.staff_id = s.id and x.ended_at is null
     and (x.started_at at time zone tz)::date = today order by x.started_at desc limit 1;
  codes := exists (select 1 from unnest(public.my_branch_ids()) b where public.can_give_codes(b));
  return jsonb_build_object(
    'today', today, 'tz', tz, 'gym_id', g,
    'unread', (select count(*) from public.notifications n where n.user_id = s.user_id and n.app = 'trainer' and n.read_at is null),
    'me', jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'perms', to_jsonb(public.staff_perms(s)), 'taking_clients', s.taking_clients),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                 from public.branches b where b.id = any(public.my_branch_ids())), '[]'),
    'shift', case when sh.id is null then null else jsonb_build_object('id', sh.id, 'branch_id', sh.branch_id, 'started_at', sh.started_at,
               'branch', (select b.name from public.branches b where b.id = sh.branch_id)) end,
    'tasks', case when sh.id is null then '[]'::jsonb else public.staff_tasks(s, sh.branch_id, today) end,
    'kpis', jsonb_build_object(
      'my_members', (select count(*) from public.members m where m.trainer_id = s.id),
      'pt_today', (select count(*) from public.pt_sessions p where p.trainer_id = s.id and (p.starts_at at time zone tz)::date = today and p.status in ('scheduled', 'done', 'missed')),
      -- Of my members whose plan ended in the last 30 days, how many have renewed (a later membership).
      'renewal_rate', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where renewed) / count(*)) end from (
          select exists (select 1 from public.memberships n where n.member_id = ms.member_id and n.starts_on > ms.ends_on - 1 and n.id <> ms.id and n.state <> 'cancelled') as renewed
          from public.memberships ms join public.members m on m.id = ms.member_id
          where m.trainer_id = s.id and ms.state <> 'cancelled' and ms.ends_on between today - 30 and today) x)),
    'code_requests', case when codes then (select count(*) from public.code_requests c where c.gym_id = g and c.status in ('open','verified')
                       and (c.member_id is null or public.member_branch(c.member_id) = any(public.my_branch_ids()))) else null end,
    'pt', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'status', p.status, 'flagged_leave', p.flagged_leave,
              'member', jsonb_build_object('id', m.id, 'name', m.name, 'phone', m.phone)) order by p.starts_at)
            from public.pt_sessions p join public.members m on m.id = p.member_id
            where p.trainer_id = s.id and (p.starts_at at time zone tz)::date = today and p.status in ('scheduled', 'done', 'missed')), '[]'),
    'pt_requests', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'note', p.request_note,
              'member', jsonb_build_object('id', m.id, 'name', m.name, 'phone', m.phone)) order by p.starts_at)
            from public.pt_sessions p join public.members m on m.id = p.member_id
            where p.trainer_id = s.id and p.status = 'requested' and p.starts_at > now()), '[]'),
    'to_call', coalesce((select jsonb_agg(x.j order by x.pri, x.name) from (
        select m.name, public.trainer_member_row(m, s) || jsonb_build_object(
                 'reason', case when st.status = 'in_grace' then 'In grace — plan ended'
                                when st.status = 'expiring' then 'Plan ends in ' || st.days_left || ' days'
                                when st.status = 'fee_due' then 'Fee due'
                                when missed.n > 0 then 'Missed PT'
                                else 'Not seen for ' || (today - (st.last_visit_at at time zone tz)::date) || ' days' end,
                 'called', exists (select 1 from public.member_calls c where c.staff_id = s.id and c.member_id = m.id and c.day = today)) as j,
               case when st.status in ('in_grace','expiring','fee_due') then 0 when missed.n > 0 then 1 else 2 end as pri
        from public.members m join public.member_status_v st on st.member_id = m.id
        cross join lateral (select count(*) as n from public.pt_sessions p where p.member_id = m.id and p.trainer_id = s.id and p.status = 'missed'
                            and p.starts_at > now() - interval '7 days') missed
        where m.trainer_id = s.id and st.status <> 'inactive' and st.status <> 'frozen'
          and (st.status in ('in_grace','expiring','fee_due') or missed.n > 0
               or (st.last_visit_at is not null and st.last_visit_at < now() - interval '7 days'))
        limit 30) x), '[]'));
end $$;

-- The member panel's PT block (portal_member runs as the caller, so this checks access itself).
create or replace function public.portal_member_pt(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cm public.memberships;
begin
  if not public.can_see_member(p_member) then perform public.forbid(); end if;
  cm := public.pt_current_membership(p_member);
  if cm.id is null then return null; end if;
  return jsonb_build_object('membership_id', cm.id, 'balance', public.pt_balance(cm.id), 'total', cm.pt_sessions_total, 'used', cm.pt_sessions_used,
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'starts_at', p.starts_at, 'status', p.status, 'flagged_leave', p.flagged_leave,
        'trainer', (select t.name from public.staff t where t.id = p.trainer_id)) order by p.starts_at)
      from public.pt_sessions p where p.member_id = p_member and p.status in ('requested', 'scheduled') and p.starts_at >= now()), '[]'));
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
    'code', public.portal_code_info(m.id),
    'pt', public.portal_member_pt(m.id));
end $$;

create or replace function public.update_gym_settings(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); k text;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if (p ? 'rules' or p ? 'pt_cancel_hours') and not public.is_owner(g) then perform public.forbid(); end if;
  if p ? 'pt_cancel_hours' and coalesce((p->>'pt_cancel_hours')::int, -1) not between 0 and 48 then perform public.bad_input('pt_cancel_hours'); end if;
  if p ? 'name' and length(coalesce(trim(p->>'name'), '')) not between 2 and 80 then perform public.bad_input('gym_name'); end if;
  if p ? 'weekly_off' and (jsonb_typeof(p->'weekly_off') <> 'array'
     or exists (select 1 from jsonb_array_elements_text(p->'weekly_off') x where x !~ '^[0-6]$')) then perform public.bad_input('weekly_off'); end if;
  if p ? 'grace_days' and coalesce((p->>'grace_days')::int, -1) not between 0 and 30 then perform public.bad_input('grace_days'); end if;
  foreach k in array array['member_color', 'trainer_color'] loop
    if p ? k and coalesce(p->>k, '') !~ '^#[0-9a-fA-F]{6}$' then perform public.bad_input(k); end if;
  end loop;
  foreach k in array array['member_theme', 'trainer_theme'] loop
    if p ? k and coalesce(p->>k, '') not in ('light', 'dark', 'auto') then perform public.bad_input(k); end if;
  end loop;
  if p ? 'rules' and (jsonb_typeof(p->'rules') <> 'object'
     or exists (select 1 from jsonb_each(p->'rules') r where r.key not in ('owner_pin', 'signout_after_shift', 'strong_passwords') or jsonb_typeof(r.value) <> 'boolean')) then
    perform public.bad_input('rules');
  end if;
  update public.gyms set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    short_name = case when p ? 'short_name' then nullif(trim(p->>'short_name'), '') else short_name end,
    tagline = case when p ? 'tagline' then nullif(trim(p->>'tagline'), '') else tagline end,
    phone = case when p ? 'phone' then nullif(trim(p->>'phone'), '') else phone end,
    whatsapp = case when p ? 'whatsapp' then nullif(trim(p->>'whatsapp'), '') else whatsapp end,
    address = case when p ? 'address' then nullif(trim(p->>'address'), '') else address end,
    weekly_off = case when p ? 'weekly_off' then array(select distinct x::int from jsonb_array_elements_text(p->'weekly_off') x order by 1) else weekly_off end,
    grace_days = case when p ? 'grace_days' then (p->>'grace_days')::int else grace_days end,
    member_color = coalesce(p->>'member_color', member_color), trainer_color = coalesce(p->>'trainer_color', trainer_color),
    member_theme = coalesce(p->>'member_theme', member_theme), trainer_theme = coalesce(p->>'trainer_theme', trainer_theme),
    rules = case when p ? 'rules' then rules || (p->'rules') else rules end,
    pt_cancel_hours = case when p ? 'pt_cancel_hours' then (p->>'pt_cancel_hours')::int else pt_cancel_hours end
  where id = g;
  perform public.log_activity(g, 'settings.updated', 'gym', g, jsonb_build_object('fields', (select jsonb_agg(x) from jsonb_object_keys(p) x)));
end $$;

create or replace function public.portal_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); gy public.gyms;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  select * into gy from public.gyms where id = g;
  return jsonb_build_object(
    'gym', jsonb_build_object('id', gy.id, 'slug', gy.slug, 'name', gy.name, 'short_name', gy.short_name, 'tagline', gy.tagline,
      'phone', gy.phone, 'whatsapp', gy.whatsapp, 'address', gy.address, 'weekly_off', to_jsonb(gy.weekly_off), 'grace_days', gy.grace_days,
      'member_color', gy.member_color, 'trainer_color', gy.trainer_color, 'member_theme', gy.member_theme, 'trainer_theme', gy.trainer_theme,
      'logo_path', gy.logo_path, 'rules', gy.rules - 'code_givers', 'pin_set', gy.owner_pin_hash is not null, 'pt_cancel_hours', gy.pt_cancel_hours),
    'is_owner', public.is_owner(g),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name) from public.branches b where b.gym_id = g and b.active), '[]'),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'day', h.day, 'name', h.name, 'half_day', h.half_day, 'branch_id', h.branch_id,
        'branch', (select b.name from public.branches b where b.id = h.branch_id)) order by h.day)
        from public.holidays h where h.gym_id = g and h.day >= public.gym_today(g) - 30), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'who', l.actor_label, 'action', l.action, 'entity', l.entity) order by l.at desc)
        from (select * from public.activity_log l0 where l0.gym_id = g order by l0.at desc limit 100) l), '[]'));
end $$;

create or replace function public.decide_approval(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.approvals; ms public.memberships; m public.members; s public.staff; days int; requester uuid; app public.app_kind; title text; fm record;
begin
  select * into a from public.approvals where id = p_id;
  if a.id is null or not public.is_desk_staff(a.gym_id) or (a.branch_id is not null and not public.in_branch(a.branch_id)) then perform public.forbid(); end if;
  if a.status <> 'open' then raise exception 'already_decided'; end if;
  -- Leave requests are decided by owners and managers only.
  if a.kind = 'leave' and public.my_staff_role(a.gym_id) = 'front_desk' then perform public.forbid(); end if;

  update public.approvals set status = case when p_approve then 'approved' else 'rejected' end::public.approval_status,
    decided_by = public.my_staff_id(a.gym_id), decided_at = now(), decision_note = p_note where id = a.id;

  if a.member_id is not null then select * into m from public.members where id = a.member_id; requester := m.user_id; app := 'member'; end if;
  if a.staff_id is not null then select * into s from public.staff where id = a.staff_id; requester := s.user_id; app := 'trainer'; end if;

  if p_approve and a.kind = 'freeze' then
    select ms2.* into ms from public.memberships ms2 where ms2.member_id = a.member_id and ms2.state <> 'cancelled' order by ms2.ends_on desc limit 1;
    if ms.id is null then perform public.bad_input('no_current_membership'); end if;
    days := (a.payload->>'to')::date - (a.payload->>'from')::date + 1;
    update public.memberships set state = 'frozen', frozen_from = (a.payload->>'from')::date, frozen_to = (a.payload->>'to')::date,
      ends_on = ends_on + days where id = ms.id;
  elsif p_approve and a.kind = 'device' then
    insert into public.member_devices (member_id, device_id, label, allowed_by_approval)
    values (a.member_id, a.payload->>'device_id', a.payload->>'device_label', a.id)
    on conflict (member_id, device_id) do update set revoked_at = null, allowed_by_approval = a.id;
  elsif p_approve and a.kind = 'leave' then
    -- Flag the trainer's booked sessions on those days (gym dates) and tell each member once.
    for fm in update public.pt_sessions p set flagged_leave = true
        where p.trainer_id = a.staff_id and p.status = 'scheduled' and not p.flagged_leave
          and (p.starts_at at time zone (select gy.timezone from public.gyms gy where gy.id = a.gym_id))::date
              between (a.payload->>'from')::date and (a.payload->>'to')::date
        returning p.member_id loop
      perform public.notify((select x.user_id from public.members x where x.id = fm.member_id), a.gym_id, 'member', 'trainer',
        'PT session', 'Your trainer is on leave that day; the gym will confirm your session.', '/m/pt/');
    end loop;
    perform public.notify((select user_id from public.staff where id = (a.payload->>'cover_staff_id')::uuid), a.gym_id, 'trainer', 'approvals',
      'You''re covering for ' || s.name, (a.payload->>'from') || ' – ' || (a.payload->>'to'), '/t/');
  end if;

  title := case a.kind when 'freeze' then 'Freeze' when 'renew' then 'Renewal' when 'leave' then 'Leave' when 'device' then 'Phone' else 'Request' end
           || case when p_approve then ' approved' else ' not approved' end;
  perform public.notify(requester, a.gym_id, coalesce(app, 'member'), 'approvals', title, nullif(p_note, ''), null);
  perform public.log_activity(a.gym_id, 'approval.' || case when p_approve then 'approved' else 'rejected' end, 'approval', a.id, jsonb_build_object('kind', a.kind));
end $$;

create or replace function public.member_export(p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; r jsonb;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  r := jsonb_build_object(
    'exported_at', now(),
    'gym', (select g.name from public.gyms g where g.id = m.gym_id),
    'profile', to_jsonb(m) - array['user_id', 'gym_id', 'created_by', 'lead_id', 'photo_path', 'notify', 'theme'],
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('plan', p.name, 'starts_on', ms.starts_on, 'ends_on', ms.ends_on, 'price_paise', ms.price_paise,
                       'discount_paise', ms.discount_paise, 'state', ms.state, 'frozen_from', ms.frozen_from, 'frozen_to', ms.frozen_to) order by ms.starts_on)
                     from public.memberships ms join public.plans p on p.id = ms.plan_id where ms.member_id = m.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('receipt_no', y.receipt_no, 'received_on', y.received_on, 'amount_paise', y.amount_paise,
                       'method', y.method, 'voided', y.voided_at is not null) order by y.received_on)
                     from public.payments y where y.member_id = m.id), '[]'),
    'checkins', coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'method', c.method) order by c.at) from public.checkins c where c.member_id = m.id), '[]'),
    'pt_sessions', coalesce((select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'status', s.status, 'source', s.source, 'request_note', s.request_note) order by s.starts_at) from public.pt_sessions s where s.member_id = m.id), '[]'),
    'workouts', coalesce((select jsonb_agg(jsonb_build_object('day', l.day, 'finished_at', l.finished_at,
                       'sets', (select coalesce(jsonb_agg(jsonb_build_object('exercise', s.exercise_name, 'set', s.set_no, 'reps', s.reps, 'kg', s.weight_kg) order by s.exercise_name, s.set_no), '[]')
                                from public.set_logs s where s.log_id = l.id)) order by l.day)
                     from public.workout_logs l where l.member_id = m.id), '[]'),
    'body', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'weight_kg', b.weight_kg, 'waist_cm', b.waist_cm, 'body_fat_pct', b.body_fat_pct) order by b.day)
                     from public.body_metrics b where b.member_id = m.id), '[]'),
    'diet', jsonb_build_object(
      'meals', coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'meal', x.meal, 'done', x.done) order by x.day) from public.meal_logs x where x.member_id = m.id), '[]'),
      'water', coalesce((select jsonb_agg(jsonb_build_object('day', w.day, 'glasses', w.glasses) order by w.day) from public.water_logs w where w.member_id = m.id), '[]')),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event', e.name, 'starts_on', e.starts_on, 'category', er.category, 'paid', er.paid, 'approved', er.approved))
                     from public.event_registrations er join public.events e on e.id = er.event_id where er.member_id = m.id), '[]'),
    'feedback', jsonb_build_object(
      'ratings', coalesce((select jsonb_agg(jsonb_build_object('stars', t.stars, 'text', t.text, 'reply', t.reply, 'at', t.created_at)) from public.ratings t where t.member_id = m.id), '[]'),
      'issues', coalesce((select jsonb_agg(jsonb_build_object('area', i.area, 'text', i.text, 'status', i.status, 'at', i.created_at)) from public.issues i where i.member_id = m.id), '[]')));
  perform public.log_activity(m.gym_id, 'member.export', 'member', m.id, jsonb_build_object('member_no', m.member_no));
  return r;
end $$;
