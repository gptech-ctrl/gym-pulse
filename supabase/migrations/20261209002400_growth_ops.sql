-- Phase 6 (§13 growth and operations pages, §8.3 jobs). Every user-facing function checks permission inside and
-- scopes to the caller's branches; job functions run as the service role only (not in the lockdown whitelist).

create or replace function public.require_perm(p text) returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, p) then perform public.forbid(); end if;
  return s;
end $$;

-- Rows with no branch (gym-wide) are shown to owners only; others see their own branches.
create or replace function public.in_scope(row_branch uuid, scope uuid[], g uuid) returns boolean
language sql stable set search_path = '' as $$
  select case when row_branch is null then public.is_owner(g) else row_branch = any(scope) end
$$;

create or replace function public.role_label(r public.staff_role) returns text
language sql immutable set search_path = '' as $$
  select case r when 'owner' then 'Owner' when 'manager' then 'Manager' when 'front_desk' then 'Front desk'
                when 'trainer' then 'Trainer' else 'Housekeeping' end
$$;

-- ======================================================================= Leads
create or replace function public.portal_leads(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.require_perm('leads');
  sc := public.portal_scope(p_branch);
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'phone', l.phone, 'source', l.source, 'goal', l.goal,
        'gender', l.gender, 'age_band', l.age_band, 'preferred_time', l.preferred_time, 'pt_interest', l.pt_interest, 'temperature', l.temperature,
        'stage', l.stage, 'lost_reason', l.lost_reason, 'follow_up_on', l.follow_up_on, 'assigned_to', l.assigned_to,
        'assigned_name', (select x.name from public.staff x where x.id = l.assigned_to), 'member_id', l.member_id,
        'member_no', (select m.member_no from public.members m where m.id = l.member_id), 'notes', l.notes, 'branch_id', l.branch_id,
        'created_at', l.created_at) order by l.created_at desc)
      from public.leads l where l.gym_id = s.gym_id and (l.branch_id is null or l.branch_id = any(sc))), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name) from public.staff x
      where x.gym_id = s.gym_id and x.status = 'active' and x.role in ('owner','manager','front_desk','trainer')), '[]'));
end $$;

create or replace function public.save_lead(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; lid uuid := nullif(p->>'id', '')::uuid; b uuid := nullif(p->>'branch_id', '')::uuid; ph text;
        nm text := left(trim(coalesce(p->>'name', '')), 80); a uuid := nullif(p->>'assigned_to', '')::uuid; f date := nullif(p->>'follow_up_on', '')::date;
        t public.lead_temp := coalesce(nullif(p->>'temperature', ''), 'warm')::public.lead_temp;
begin
  s := public.require_perm('leads');
  if b is null and not public.is_owner(s.gym_id) then b := (public.my_branch_ids())[1]; end if;
  if b is not null and not public.has_perm_in_branch(b, 'leads') then perform public.forbid(); end if;
  if length(nm) < 2 then perform public.bad_input('name_required'); end if;
  ph := public.try_normalize_phone(p->>'phone');
  if ph is null then perform public.bad_input('phone_required'); end if;
  if a is not null and not exists (select 1 from public.staff x where x.id = a and x.gym_id = s.gym_id and x.status = 'active') then perform public.bad_input('unknown_staff'); end if;
  if f is not null and f < public.gym_today(s.gym_id) - 1 then perform public.bad_input('bad_date'); end if;
  if lid is null then
    insert into public.leads (gym_id, branch_id, name, phone, source, goal, gender, age_band, preferred_time, pt_interest, temperature, follow_up_on, assigned_to, notes, created_by)
    values (s.gym_id, b, nm, ph, nullif(left(trim(coalesce(p->>'source', '')), 40), ''), nullif(left(trim(coalesce(p->>'goal', '')), 80), ''),
            nullif(p->>'gender', ''), nullif(p->>'age_band', ''), nullif(left(trim(coalesce(p->>'preferred_time', '')), 40), ''),
            coalesce((p->>'pt_interest')::boolean, false), t, f, a, nullif(left(trim(coalesce(p->>'notes', '')), 500), ''), s.id)
    returning id into lid;
    perform public.log_activity(s.gym_id, 'lead.created', 'lead', lid, jsonb_build_object('name', nm));
  else
    update public.leads set branch_id = b, name = nm, phone = ph, source = nullif(left(trim(coalesce(p->>'source', '')), 40), ''),
      goal = nullif(left(trim(coalesce(p->>'goal', '')), 80), ''), gender = nullif(p->>'gender', ''), age_band = nullif(p->>'age_band', ''),
      preferred_time = nullif(left(trim(coalesce(p->>'preferred_time', '')), 40), ''), pt_interest = coalesce((p->>'pt_interest')::boolean, false),
      temperature = t, follow_up_on = f, assigned_to = a, notes = nullif(left(trim(coalesce(p->>'notes', '')), 500), '')
    where id = lid and gym_id = s.gym_id and (branch_id is null or public.has_perm_in_branch(branch_id, 'leads'));
    if not found then perform public.forbid(); end if;
  end if;
  return lid;
end $$;

create or replace function public.move_lead(p_id uuid, p_stage public.lead_stage, p_lost_reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; l public.leads;
begin
  s := public.require_perm('leads');
  select * into l from public.leads where id = p_id and gym_id = s.gym_id for update;
  if l.id is null or (l.branch_id is not null and not public.has_perm_in_branch(l.branch_id, 'leads')) then perform public.forbid(); end if;
  if p_stage is null then perform public.bad_input('bad_stage'); end if;
  if l.member_id is not null and p_stage <> 'joined' then perform public.bad_input('lead_converted'); end if;
  update public.leads set stage = p_stage, lost_reason = case when p_stage = 'lost' then nullif(left(trim(coalesce(p_lost_reason, '')), 120), '') end where id = l.id;
  perform public.log_activity(s.gym_id, 'lead.moved', 'lead', l.id, jsonb_build_object('name', l.name, 'stage', p_stage));
end $$;

-- A lead becomes one member, once, in its own gym (create_member's lead_id path).
create or replace function public.members_lead_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.leads;
begin
  if new.lead_id is null then return new; end if;
  select * into l from public.leads where id = new.lead_id;
  if l.id is null or l.gym_id <> new.gym_id then perform public.forbid(); end if;
  if l.member_id is not null and l.member_id <> new.id then raise exception 'already_member'; end if;
  return new;
end $$;
create trigger members_lead_guard before insert or update of lead_id on public.members for each row execute function public.members_lead_guard();

-- ======================================================================= Retention + automations
-- Open days strictly between `since` and `today` (closed days never count as absences, §8.3). Capped at 60.
create or replace function public.open_days_between(g uuid, b uuid, since date, today date) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from generate_series(greatest(since + 1, today - 60), today - 1, interval '1 day') d
  where not public.is_closed_day(g, b, d::date)
$$;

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
        when b.status = 'expiring' then 'expiring'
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

create or replace function public.portal_retention(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('members');
  return (with r as (select * from public.retention_rows(s.gym_id, public.portal_scope(p_branch)))
    select jsonb_build_object(
      'absent', coalesce((select jsonb_agg(j order by (j->>'days')::int desc) from (select j from r where kind = 'absent' order by (j->>'days')::int desc limit 100) x), '[]'),
      'expiring', coalesce((select jsonb_agg(j order by (j->>'days')::int) from r where kind = 'expiring'), '[]'),
      'grace', coalesce((select jsonb_agg(j order by (j->>'days')::int desc) from r where kind = 'grace'), '[]'),
      'inactive', coalesce((select jsonb_agg(j order by (j->>'days')::int) from r where kind = 'inactive'), '[]'),
      'automations', (select g.automations from public.gyms g where g.id = s.gym_id),
      'can_edit', public.has_perm(s.gym_id, 'settings'),
      'trainers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name) from public.staff x
          where x.gym_id = s.gym_id and x.status = 'active' and x.role = 'trainer'), '[]')));
end $$;

create or replace function public.set_automations(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; patch jsonb;
begin
  s := public.require_perm('settings');
  select coalesce(jsonb_object_agg(k, to_jsonb((p->>k)::boolean)), '{}') into patch
  from jsonb_object_keys(p) k where k in ('grace3', 'absent5', 'birthday', 'renew7', 'review') and jsonb_typeof(p->k) = 'boolean';
  if patch = '{}' then perform public.bad_input('nothing_to_save'); end if;
  update public.gyms set automations = automations || patch where id = s.gym_id;
  perform public.log_activity(s.gym_id, 'automations.updated', 'gym', s.gym_id, patch);
end $$;

create or replace function public.assign_trainer(p_member uuid, p_trainer uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; m public.members; t public.staff;
begin
  s := public.require_perm('members');
  select * into m from public.members where id = p_member and gym_id = s.gym_id;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'members') then perform public.forbid(); end if;
  select * into t from public.staff where id = p_trainer and gym_id = s.gym_id and status = 'active' and role = 'trainer';
  if t.id is null then perform public.bad_input('unknown_trainer'); end if;
  update public.members set trainer_id = t.id where id = m.id;
  perform public.notify(t.user_id, s.gym_id, 'trainer', 'members', 'Please call ' || m.name, 'Assigned to you from Retention.', '/t/member/?id=' || m.id);
  perform public.log_activity(s.gym_id, 'member.trainer_assigned', 'member', m.id, jsonb_build_object('trainer', t.name));
end $$;

-- ======================================================================= Announcements
-- Who an announcement reaches: (user_id, app). Members without an app account are skipped.
create or replace function public.announcement_audience(a public.announcements) returns table (user_id uuid, app public.app_kind)
language sql stable security definer set search_path = '' as $$
  select m.user_id, 'member'::public.app_kind
  from public.members m join public.member_status_v st on st.member_id = m.id
  where a.audience <> 'staff' and m.gym_id = a.gym_id and m.user_id is not null and (a.branch_id is null or m.branch_id = a.branch_id)
    and case a.audience
      when 'all_members' then st.status <> 'inactive'
      when 'active' then st.status in ('active', 'expiring', 'fee_due', 'in_grace')
      when 'expiring' then st.status = 'expiring'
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

create or replace function public.send_announcement(a public.announcements) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notifications (gym_id, user_id, app, category, title, body, link)
  select a.gym_id, x.user_id, x.app, 'gym', a.title, a.body,
         case x.app when 'member' then '/m/inbox/' when 'trainer' then '/t/inbox/' else null end
  from public.announcement_audience(a) x;
  get diagnostics n = row_count;
  update public.announcements set sent_at = now(), reach = n where id = a.id;
  return n;
end $$;

create or replace function public.save_announcement(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; a public.announcements; b uuid := nullif(p->>'branch_id', '')::uuid;
        t text := left(trim(coalesce(p->>'title', '')), 80); bd text := left(trim(coalesce(p->>'body', '')), 1000);
        at timestamptz := coalesce(nullif(p->>'send_at', '')::timestamptz, now()); n int;
begin
  s := public.require_perm('announce');
  if b is null and not public.is_owner(s.gym_id) then perform public.bad_input('branch_required'); end if;
  if b is not null and not public.has_perm_in_branch(b, 'announce') then perform public.forbid(); end if;
  if length(t) < 3 then perform public.bad_input('title_required'); end if;
  if length(bd) < 3 then perform public.bad_input('text_required'); end if;
  if coalesce(p->>'audience', '') not in ('all_members','active','expiring','fee_due','pt','women','staff') then perform public.bad_input('bad_audience'); end if;
  if at < now() - interval '5 minutes' or at > now() + interval '90 days' then perform public.bad_input('bad_send_at'); end if;
  insert into public.announcements (gym_id, branch_id, title, body, audience, also_whatsapp, send_at, created_by)
  values (s.gym_id, b, t, bd, p->>'audience', coalesce((p->>'also_whatsapp')::boolean, false), greatest(at, now()), s.id) returning * into a;
  if a.send_at <= now() then n := public.send_announcement(a); end if;
  perform public.log_activity(s.gym_id, case when n is null then 'announcement.scheduled' else 'announcement.sent' end, 'announcement', a.id,
                              jsonb_build_object('title', t, 'audience', a.audience, 'reach', n));
  return jsonb_build_object('id', a.id, 'sent', n is not null, 'reach', n);
end $$;

create or replace function public.cancel_announcement(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('announce');
  delete from public.announcements where id = p_id and gym_id = s.gym_id and sent_at is null
    and (case when branch_id is null then public.is_owner(s.gym_id) else public.has_perm_in_branch(branch_id, 'announce') end);
  if not found then perform public.forbid(); end if;
  perform public.log_activity(s.gym_id, 'announcement.cancelled', 'announcement', p_id, '{}');
end $$;

create or replace function public.portal_announcements(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.require_perm('announce');
  sc := public.portal_scope(p_branch);
  return jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'audience', a.audience,
      'branch', (select b.name from public.branches b where b.id = a.branch_id), 'also_whatsapp', a.also_whatsapp, 'send_at', a.send_at,
      'sent_at', a.sent_at, 'reach', a.reach) order by coalesce(a.sent_at, a.send_at) desc)
    from (select * from public.announcements a0 where a0.gym_id = s.gym_id and (a0.branch_id is null or a0.branch_id = any(sc))
          order by coalesce(a0.sent_at, a0.send_at) desc limit 100) a), '[]'));
end $$;

-- Job (every 5 min): send what is due. Rows are locked so overlapping runs never send twice.
create or replace function public.send_due_announcements(p_now timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare a public.announcements; n int := 0;
begin
  for a in select * from public.announcements where sent_at is null and send_at <= p_now order by send_at for update skip locked loop
    perform public.send_announcement(a);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ======================================================================= Feedback & issues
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
        order by (i.status = 'fixed'), i.created_at desc)
      from (select * from public.issues i0 where i0.gym_id = s.gym_id and public.in_scope(i0.branch_id, sc, s.gym_id)
            and (i0.status <> 'fixed' or i0.fixed_at > now() - interval '30 days') order by i0.created_at desc limit 200) i), '[]'),
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.stars, 'text', r.text, 'reply', r.reply, 'created_at', r.created_at,
        'member', m.name, 'no', m.member_no) order by r.created_at desc)
      from (select * from public.ratings r0 where r0.gym_id = s.gym_id order by r0.created_at desc limit 200) r
      join public.members m on m.id = r.member_id where m.branch_id = any(sc)), '[]'),
    'average', (select round(avg(r.stars)::numeric, 1) from public.ratings r join public.members m on m.id = r.member_id where r.gym_id = s.gym_id and m.branch_id = any(sc)),
    'count', (select count(*) from public.ratings r join public.members m on m.id = r.member_id where r.gym_id = s.gym_id and m.branch_id = any(sc)),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'role', public.role_label(x.role)) order by x.name) from public.staff x
      where x.gym_id = s.gym_id and x.status = 'active' and x.role <> 'owner'), '[]'));
end $$;

create or replace function public.feedback_issue(s public.staff, p_id uuid) returns public.issues
language plpgsql stable security definer set search_path = '' as $$
declare i public.issues;
begin
  select * into i from public.issues where id = p_id and gym_id = s.gym_id;
  if i.id is null or not public.in_scope(i.branch_id, public.my_branch_ids(), s.gym_id) then perform public.forbid(); end if;
  return i;
end $$;

create or replace function public.assign_issue(p_id uuid, p_staff uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; i public.issues; t public.staff;
begin
  s := public.require_perm('members');
  i := public.feedback_issue(s, p_id);
  if i.status = 'fixed' then perform public.bad_input('already_fixed'); end if;
  select * into t from public.staff where id = p_staff and gym_id = s.gym_id and status = 'active';
  if t.id is null then perform public.bad_input('unknown_staff'); end if;
  update public.issues set assigned_to = t.id, status = 'assigned' where id = i.id;
  perform public.notify(t.user_id, s.gym_id, (case when t.role in ('owner','manager','front_desk') then 'admin' else 'trainer' end)::public.app_kind,
                        'tasks', 'Issue for you · ' || initcap(i.area), left(i.text, 120), case when t.role in ('trainer','housekeeping') then '/t/issues/' else '/admin/feedback/' end);
  if i.member_id is not null then
    perform public.notify((select user_id from public.members where id = i.member_id), i.gym_id, 'member', 'gym', 'We''re on it: ' || left(i.text, 60), t.name || ' is looking into it.', '/m/feedback/');
  end if;
  perform public.log_activity(s.gym_id, 'issue.assigned', 'issue', i.id, jsonb_build_object('to', t.name));
end $$;

create or replace function public.fix_issue(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; i public.issues;
begin
  s := public.require_perm('members');
  i := public.feedback_issue(s, p_id);
  if i.status = 'fixed' then return; end if;
  update public.issues set status = 'fixed', fixed_at = now() where id = i.id;
  if i.member_id is not null then
    perform public.notify((select user_id from public.members where id = i.member_id), i.gym_id, 'member', 'gym', 'Fixed: ' || left(i.text, 60), 'Thanks for telling us.', '/m/feedback/');
  end if;
  perform public.log_activity(s.gym_id, 'issue.fixed', 'issue', i.id, '{}');
end $$;

create or replace function public.reply_rating(p_id uuid, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; r public.ratings; m public.members; t text := left(trim(coalesce(p_text, '')), 500);
begin
  s := public.require_perm('members');
  select * into r from public.ratings where id = p_id and gym_id = s.gym_id;
  select * into m from public.members where id = r.member_id;
  if r.id is null or not public.has_perm_in_branch(m.branch_id, 'members') then perform public.forbid(); end if;
  if length(t) < 2 then perform public.bad_input('text_required'); end if;
  update public.ratings set reply = t, replied_by = s.id where id = r.id;
  perform public.notify(m.user_id, s.gym_id, 'member', 'gym', 'The gym replied to your feedback', left(t, 120), '/m/feedback/');
  perform public.log_activity(s.gym_id, 'rating.replied', 'rating', r.id, '{}');
end $$;

-- ======================================================================= Events (owner portal)
-- Event covers live in the public branding bucket under {gym}/events/; the events permission may write there.
create policy branding_events_write on storage.objects for all to authenticated
  using (bucket_id = 'branding' and (storage.foldername(name))[2] = 'events' and public.has_perm(public.path_gym(name), 'events'))
  with check (bucket_id = 'branding' and (storage.foldername(name))[2] = 'events' and public.has_perm(public.path_gym(name), 'events'));

create or replace function public.upsert_event(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; eid uuid := nullif(p->>'id', '')::uuid; b uuid := nullif(p->>'branch_id', '')::uuid;
        st date := nullif(p->>'starts_on', '')::date; en date := nullif(p->>'ends_on', '')::date; fee int := coalesce(nullif(p->>'fee_paise', '')::int, 0);
        cats text[] := array(select left(trim(x), 40) from jsonb_array_elements_text(coalesce(p->'categories', '[]')) x where trim(x) <> '' limit 12);
        nm text := left(trim(coalesce(p->>'name', '')), 80); cover text := nullif(p->>'cover_path', '');
begin
  s := public.require_staff();
  if not public.has_perm(s.gym_id, 'events') then perform public.forbid(); end if;
  if b is not null and not public.in_branch(b) then perform public.forbid(); end if;
  if length(nm) < 3 then perform public.bad_input('event_name'); end if;
  if st is null or (eid is null and st < public.gym_today(s.gym_id)) then perform public.bad_input('bad_date'); end if;
  if en is not null and en < st then perform public.bad_input('bad_date'); end if;
  if fee < 0 or fee > 10000000 then perform public.bad_input('bad_fee'); end if;
  if cover is not null and cover not like s.gym_id::text || '/events/%' then perform public.bad_input('bad_cover'); end if;
  if eid is null then
    insert into public.events (gym_id, branch_id, name, kind, starts_on, ends_on, fee_paise, categories, description, cover_path, published, created_by)
    values (s.gym_id, b, nm, nullif(trim(coalesce(p->>'kind', '')), ''), st, en, fee, cats, nullif(left(trim(coalesce(p->>'description', '')), 1000), ''),
            cover, coalesce((p->>'published')::boolean, false), s.id) returning id into eid;
  else
    update public.events set branch_id = b, name = nm, kind = nullif(trim(coalesce(p->>'kind', '')), ''), starts_on = st, ends_on = en, fee_paise = fee,
      categories = cats, description = nullif(left(trim(coalesce(p->>'description', '')), 1000), ''), published = coalesce((p->>'published')::boolean, published),
      cover_path = case when p ? 'cover_path' then cover else cover_path end
    where id = eid and gym_id = s.gym_id and (branch_id is null or public.in_branch(branch_id));
    if not found then perform public.forbid(); end if;
  end if;
  perform public.log_activity(s.gym_id, 'event.saved', 'event', eid, jsonb_build_object('name', nm));
  return eid;
end $$;

create or replace function public.portal_events(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.require_perm('events');
  sc := public.portal_scope(p_branch);
  return jsonb_build_object('events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'starts_on', e.starts_on,
      'ends_on', e.ends_on, 'fee_paise', e.fee_paise, 'categories', to_jsonb(e.categories), 'description', e.description, 'cover_path', e.cover_path,
      'published', e.published, 'branch_id', e.branch_id, 'branch', (select b.name from public.branches b where b.id = e.branch_id),
      'registrations', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'member', mm.name, 'no', mm.member_no, 'category', r.category,
          'paid', r.paid, 'approved', r.approved) order by r.created_at) from public.event_registrations r join public.members mm on mm.id = r.member_id
          where r.event_id = e.id), '[]')) order by e.starts_on desc)
    from public.events e where e.gym_id = s.gym_id and (e.branch_id is null or e.branch_id = any(sc))
      and coalesce(e.ends_on, e.starts_on) >= public.gym_today(s.gym_id) - 90), '[]'));
end $$;

-- ======================================================================= Daily checklists (owner)
create or replace function public.portal_checklists(p_branch uuid default null, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; d date;
begin
  s := public.require_perm('staff');
  sc := public.portal_scope(p_branch);
  d := coalesce(p_day, public.gym_today(s.gym_id));
  return jsonb_build_object('day', d, 'can_stickers', public.my_staff_role(s.gym_id) in ('owner', 'manager'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slot', t.slot, 'branch_id', t.branch_id,
        'branch', (select b.name from public.branches b where b.id = t.branch_id), 'assignee_role', t.assignee_role, 'assignee_staff', t.assignee_staff,
        'assignee', coalesce((select x.name from public.staff x where x.id = t.assignee_staff), public.role_label(t.assignee_role), 'Anyone on shift'),
        'proof', t.proof, 'sort', t.sort,
        'done', (select jsonb_build_object('by', (select x.name from public.staff x where x.id = c.done_by), 'at', c.done_at, 'photo_path', c.photo_path, 'note', c.note)
                 from public.checklist_done c where c.task_id = t.id and c.day = d))
        order by t.branch_id, t.slot, t.sort, t.name)
      from public.checklist_tasks t where t.gym_id = s.gym_id and t.active and t.branch_id = any(sc)), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'role', public.role_label(x.role),
        'branch_ids', (select coalesce(jsonb_agg(sb.branch_id), '[]') from public.staff_branches sb where sb.staff_id = x.id)) order by x.name)
      from public.staff x where x.gym_id = s.gym_id and x.status = 'active' and x.role <> 'owner'), '[]'));
end $$;

create or replace function public.save_checklist_task(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; tid uuid := nullif(p->>'id', '')::uuid; b uuid := nullif(p->>'branch_id', '')::uuid;
        nm text := left(trim(coalesce(p->>'name', '')), 80); r public.staff_role := nullif(p->>'assignee_role', '')::public.staff_role;
        a uuid := nullif(p->>'assignee_staff', '')::uuid;
begin
  s := public.require_perm('staff');
  if b is null or not public.has_perm_in_branch(b, 'staff') then perform public.forbid(); end if;
  if length(nm) < 3 then perform public.bad_input('task_name'); end if;
  if coalesce(p->>'slot', '') not in ('opening', 'midday', 'closing') or coalesce(p->>'proof', 'none') not in ('none', 'qr', 'photo') then perform public.bad_input('bad_task'); end if;
  if r is not null and a is not null then perform public.bad_input('bad_task'); end if;
  if a is not null and not exists (select 1 from public.staff x join public.staff_branches sb on sb.staff_id = x.id
                                   where x.id = a and x.gym_id = s.gym_id and x.status = 'active' and sb.branch_id = b) then perform public.bad_input('unknown_staff'); end if;
  if tid is null then
    insert into public.checklist_tasks (gym_id, branch_id, name, slot, assignee_role, assignee_staff, proof, sort)
    values (s.gym_id, b, nm, (p->>'slot')::public.shift_slot, r, a, coalesce(p->>'proof', 'none')::public.proof_kind,
            coalesce((select max(t.sort) + 1 from public.checklist_tasks t where t.branch_id = b and t.slot = (p->>'slot')::public.shift_slot), 0))
    returning id into tid;
  else
    update public.checklist_tasks set branch_id = b, name = nm, slot = (p->>'slot')::public.shift_slot, assignee_role = r, assignee_staff = a,
      proof = coalesce(p->>'proof', 'none')::public.proof_kind
    where id = tid and gym_id = s.gym_id and active and public.has_perm_in_branch(branch_id, 'staff');
    if not found then perform public.forbid(); end if;
  end if;
  perform public.log_activity(s.gym_id, 'checklist.saved', 'checklist_task', tid, jsonb_build_object('name', nm));
  return tid;
end $$;

-- Tasks with ticks are kept (inactive) so past days still show what was done.
create or replace function public.delete_checklist_task(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; t public.checklist_tasks;
begin
  s := public.require_perm('staff');
  select * into t from public.checklist_tasks where id = p_id and gym_id = s.gym_id;
  if t.id is null or not public.has_perm_in_branch(t.branch_id, 'staff') then perform public.forbid(); end if;
  if exists (select 1 from public.checklist_done c where c.task_id = t.id) then
    update public.checklist_tasks set active = false where id = t.id;
  else
    delete from public.checklist_tasks where id = t.id;
  end if;
  perform public.log_activity(s.gym_id, 'checklist.removed', 'checklist_task', t.id, jsonb_build_object('name', t.name));
end $$;

-- Sticker tokens are the QR proof: only owners and managers may print them (staff read tasks without the token).
create or replace function public.checklist_stickers(p_branch uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('staff');
  if public.my_staff_role(s.gym_id) not in ('owner', 'manager') then perform public.forbid(); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slot', t.slot, 'qr_token', t.qr_token,
      'branch', (select b.name from public.branches b where b.id = t.branch_id)) order by t.branch_id, t.slot, t.sort)
    from public.checklist_tasks t where t.gym_id = s.gym_id and t.active and t.proof = 'qr' and t.branch_id = any(public.portal_scope(p_branch))), '[]');
end $$;

-- ======================================================================= Staff & roles
create or replace function public.portal_staff() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; owner boolean;
begin
  s := public.require_perm('staff');
  owner := public.is_owner(s.gym_id);
  return jsonb_build_object('is_owner', owner, 'my_id', s.id, 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'role', x.role,
      'phone', x.phone, 'email', x.email, 'status', x.status, 'shift', x.shift,
      'pay_type', case when owner then x.pay_type end, 'pay_amount_paise', case when owner then x.pay_amount_paise end,
      'pt_commission_pct', case when owner then x.pt_commission_pct end,
      'certifications', x.certifications, 'permissions', to_jsonb(public.staff_perms(x)),
      'branch_ids', (select coalesce(jsonb_agg(sb.branch_id), '[]') from public.staff_branches sb where sb.staff_id = x.id),
      'branches', (select coalesce(jsonb_agg(b.name order by b.name), '[]') from public.staff_branches sb join public.branches b on b.id = sb.branch_id where sb.staff_id = x.id),
      'has_account', x.user_id is not null, 'last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = x.user_id),
      'clients', (select count(*) from public.members m where m.trainer_id = x.id)) order by x.role, x.name)
    from public.staff x where x.gym_id = s.gym_id
      and (owner or x.id = s.id or exists (select 1 from public.staff_branches sb where sb.staff_id = x.id and sb.branch_id = any(public.my_branch_ids())))), '[]'));
end $$;

-- ======================================================================= Expenses
create or replace function public.portal_expenses(p_branch uuid default null, p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; m0 date; m1 date; total bigint; coll bigint;
begin
  s := public.require_perm('expenses');
  sc := public.portal_scope(p_branch);
  m0 := date_trunc('month', coalesce(p_month, public.gym_today(s.gym_id)))::date;
  m1 := (m0 + interval '1 month')::date;
  select coalesce(sum(e.amount_paise), 0) into total from public.expenses e
   where e.gym_id = s.gym_id and e.spent_on >= m0 and e.spent_on < m1 and public.in_scope(e.branch_id, sc, s.gym_id) and (p_branch is null or e.branch_id is not null);
  select coalesce(sum(pa.amount_paise), 0) into coll from public.payments pa
   where pa.gym_id = s.gym_id and pa.voided_at is null and pa.received_on >= m0 and pa.received_on < m1 and pa.branch_id = any(sc);
  return jsonb_build_object('month', m0, 'total_paise', total, 'collected_paise', coll, 'profit_paise', coll - total,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'category', e.category, 'amount_paise', e.amount_paise, 'spent_on', e.spent_on,
        'note', e.note, 'receipt_path', e.receipt_path, 'branch_id', e.branch_id, 'branch', (select b.name from public.branches b where b.id = e.branch_id),
        'by', (select x.name from public.staff x where x.id = e.created_by)) order by e.spent_on desc, e.created_at desc)
      from public.expenses e where e.gym_id = s.gym_id and e.spent_on >= m0 and e.spent_on < m1 and public.in_scope(e.branch_id, sc, s.gym_id)
        and (p_branch is null or e.branch_id is not null)), '[]'),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category', x.category, 'amount_paise', x.amt) order by x.amt desc) from (
        select e.category, sum(e.amount_paise) as amt from public.expenses e where e.gym_id = s.gym_id and e.spent_on >= m0 and e.spent_on < m1
          and public.in_scope(e.branch_id, sc, s.gym_id) and (p_branch is null or e.branch_id is not null) group by e.category) x), '[]'));
end $$;

create or replace function public.save_expense(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff; eid uuid := nullif(p->>'id', '')::uuid; b uuid := nullif(p->>'branch_id', '')::uuid;
        amt int := nullif(p->>'amount_paise', '')::int; d date := nullif(p->>'spent_on', '')::date; rp text := nullif(p->>'receipt_path', '');
begin
  s := public.require_perm('expenses');
  if b is null and not public.is_owner(s.gym_id) then perform public.bad_input('branch_required'); end if;
  if b is not null and not public.has_perm_in_branch(b, 'expenses') then perform public.forbid(); end if;
  if coalesce(p->>'category', '') not in ('Rent', 'Salaries', 'Electricity', 'Equipment', 'Marketing', 'Supplies', 'Other') then perform public.bad_input('bad_category'); end if;
  if amt is null or amt <= 0 or amt > 1000000000 then perform public.bad_input('bad_amount'); end if;
  if d is null or d > public.gym_today(s.gym_id) or d < public.gym_today(s.gym_id) - 400 then perform public.bad_input('bad_date'); end if;
  if rp is not null and rp not like s.gym_id::text || '/expenses/%' then perform public.bad_input('bad_receipt'); end if;
  if eid is null then
    insert into public.expenses (gym_id, branch_id, category, amount_paise, spent_on, note, receipt_path, created_by)
    values (s.gym_id, b, p->>'category', amt, d, nullif(left(trim(coalesce(p->>'note', '')), 200), ''), rp, s.id) returning id into eid;
  else
    update public.expenses set branch_id = b, category = p->>'category', amount_paise = amt, spent_on = d,
      note = nullif(left(trim(coalesce(p->>'note', '')), 200), ''), receipt_path = case when p ? 'receipt_path' then rp else receipt_path end
    where id = eid and gym_id = s.gym_id and (case when branch_id is null then public.is_owner(s.gym_id) else public.has_perm_in_branch(branch_id, 'expenses') end);
    if not found then perform public.forbid(); end if;
  end if;
  perform public.log_activity(s.gym_id, 'expense.saved', 'expense', eid, jsonb_build_object('category', p->>'category', 'amount_paise', amt));
  return eid;
end $$;

create or replace function public.delete_expense(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('expenses');
  delete from public.expenses where id = p_id and gym_id = s.gym_id
    and (case when branch_id is null then public.is_owner(s.gym_id) else public.has_perm_in_branch(branch_id, 'expenses') end);
  if not found then perform public.forbid(); end if;
  perform public.log_activity(s.gym_id, 'expense.deleted', 'expense', p_id, '{}');
end $$;

-- ======================================================================= Reports (§8.2)
create or replace function public.report_args(p_branch uuid, p_from date, p_to date) returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff;
begin
  s := public.require_perm('reports');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then perform public.bad_input('bad_range'); end if;
  if p_branch is not null and not (p_branch = any(public.my_branch_ids())) then perform public.forbid(); end if;
  return s;
end $$;

-- The six months ending with p_to's month, with a value for each.
create or replace function public.report_months(p_to date) returns table (m0 date, m1 date)
language sql immutable set search_path = '' as $$
  select (date_trunc('month', p_to) - make_interval(months => k))::date, (date_trunc('month', p_to) - make_interval(months => k - 1))::date
  from generate_series(5, 0, -1) k
$$;

create or replace function public.report_collections(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', pa.received_on, 'receipt', pa.receipt_no, 'member', m.name, 'no', m.member_no,
        'plan', coalesce(pl.name, case when pa.event_registration_id is not null then 'Event fee' end), 'method', pa.method, 'amount_paise', pa.amount_paise,
        'branch', b.name) order by pa.received_on desc, pa.created_at desc)
      from public.payments pa join public.members m on m.id = pa.member_id join public.branches b on b.id = pa.branch_id
      left join public.memberships ms on ms.id = pa.membership_id left join public.plans pl on pl.id = ms.plan_id
      where pa.gym_id = s.gym_id and pa.voided_at is null and pa.branch_id = any(sc) and pa.received_on between p_from and p_to), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select coalesce(sum(pa.amount_paise), 0) from public.payments pa
        where pa.gym_id = s.gym_id and pa.voided_at is null and pa.branch_id = any(sc) and pa.received_on >= x.m0 and pa.received_on < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;

create or replace function public.report_dues(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('member', m.name, 'no', m.member_no, 'phone', m.phone, 'plan', st.plan_name,
        'ends_on', st.ends_on, 'status', st.status, 'balance_paise', st.balance_paise, 'branch', b.name) order by st.balance_paise desc)
      from public.members m join public.member_status_v st on st.member_id = m.id join public.branches b on b.id = m.branch_id
      where m.gym_id = s.gym_id and m.branch_id = any(sc) and st.balance_paise > 0), '[]'),
    -- Fees billed but not yet paid, by the month the membership started.
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select coalesce(sum(greatest(ms.price_paise - ms.discount_paise
          - (select coalesce(sum(pa.amount_paise), 0) from public.payments pa where pa.membership_id = ms.id and pa.voided_at is null), 0)), 0)
        from public.memberships ms join public.members m on m.id = ms.member_id
        where ms.gym_id = s.gym_id and ms.state <> 'cancelled' and m.branch_id = any(sc) and ms.starts_on >= x.m0 and ms.starts_on < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;

create or replace function public.report_attendance(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[];
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', x.day, 'checkins', x.n, 'qr', x.qr, 'desk', x.desk) order by x.day desc) from (
        select c.day, count(*) as n, count(*) filter (where c.method = 'qr') as qr, count(*) filter (where c.method = 'desk') as desk
        from public.checkins c where c.gym_id = s.gym_id and c.branch_id = any(sc) and c.day between p_from and p_to group by c.day) x), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select count(*) from public.checkins c
        where c.gym_id = s.gym_id and c.branch_id = any(sc) and c.day >= x.m0 and c.day < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;

create or replace function public.report_leads(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; tz text;
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('source', x.source, 'leads', x.n, 'joined', x.joined, 'lost', x.lost,
        'conversion_pct', case when x.n = 0 then 0 else round(100.0 * x.joined / x.n) end) order by x.n desc) from (
        select coalesce(l.source, 'Other') as source, count(*) as n, count(*) filter (where l.stage = 'joined') as joined, count(*) filter (where l.stage = 'lost') as lost
        from public.leads l where l.gym_id = s.gym_id and (l.branch_id is null or l.branch_id = any(sc))
          and (l.created_at at time zone tz)::date between p_from and p_to group by 1) x), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select count(*) from public.leads l
        where l.gym_id = s.gym_id and (l.branch_id is null or l.branch_id = any(sc)) and (l.created_at at time zone tz)::date >= x.m0 and (l.created_at at time zone tz)::date < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;

create or replace function public.report_trainers(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; tz text;
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('trainer', x.name, 'members', x.members, 'pt_done', x.done, 'pt_missed', x.missed, 'plans_sent', x.plans) order by x.name) from (
        select t.name,
          (select count(*) from public.members m where m.trainer_id = t.id and m.branch_id = any(sc)) as members,
          (select count(*) from public.pt_sessions p where p.trainer_id = t.id and p.status = 'done' and (p.starts_at at time zone tz)::date between p_from and p_to) as done,
          (select count(*) from public.pt_sessions p where p.trainer_id = t.id and p.status = 'missed' and (p.starts_at at time zone tz)::date between p_from and p_to) as missed,
          (select count(*) from public.workout_plans w where w.created_by_staff = t.id and (w.created_at at time zone tz)::date between p_from and p_to) as plans
        from public.staff t where t.gym_id = s.gym_id and t.role = 'trainer' and t.status = 'active'
          and exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = any(sc))) x), '[]'),
    'months', (select jsonb_agg(jsonb_build_object('month', x.m0, 'value', (select count(*) from public.pt_sessions p join public.staff t on t.id = p.trainer_id
        where p.gym_id = s.gym_id and p.status = 'done' and exists (select 1 from public.staff_branches sb where sb.staff_id = t.id and sb.branch_id = any(sc))
          and (p.starts_at at time zone tz)::date >= x.m0 and (p.starts_at at time zone tz)::date < x.m1)) order by x.m0)
      from public.report_months(p_to) x));
end $$;

-- ======================================================================= Activity log
-- Owners see everything; others with `reports` see what staff and members of their own branches did.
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
      and (owner or a0.actor_user = s.user_id
           or exists (select 1 from public.staff x join public.staff_branches sb on sb.staff_id = x.id where x.user_id = a0.actor_user and x.gym_id = s.gym_id and sb.branch_id = any(public.my_branch_ids()))
           or exists (select 1 from public.members m where m.user_id = a0.actor_user and m.gym_id = s.gym_id and m.branch_id = any(public.my_branch_ids())))
    order by a0.at desc, a0.id desc offset greatest(coalesce(p_offset, 0), 0) limit 51) a;
  return jsonb_build_object('rows', (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(rows) with ordinality t(x, i) where i <= 50) y),
    'more', jsonb_array_length(rows) > 50,
    'actions', coalesce((select jsonb_agg(x.action order by x.action) from (select distinct a.action from public.activity_log a where a.gym_id = s.gym_id) x), '[]'));
end $$;

-- ======================================================================= Scheduled jobs (§8.3)
create table public.automation_sent (
  kind text not null, member_id uuid not null, on_day date not null, at timestamptz not null default now(),
  primary key (kind, member_id, on_day)
);
alter table public.automation_sent enable row level security; -- jobs only; no policies

-- True the first time (kind, member, day) is seen: re-runs and retries never notify twice.
create or replace function public.automation_once(k text, m uuid, d date) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.automation_sent (kind, member_id, on_day) values (k, m, d) on conflict do nothing;
  return found;
end $$;

-- 00:10 IST: renewal reminders (7 days before), grace reminders (day 1 and day 3), inactive today (sessions revoked; the code
-- stays so a payment restores access with the same code — flow 10), and a summary for the desk.
create or replace function public.refresh_statuses() returns int
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; r record; today date; n int := 0; c_exp int; c_grace int; c_inactive int;
begin
  for g in select * from public.gyms loop
    today := public.gym_today(g.id);
    c_exp := 0; c_grace := 0; c_inactive := 0;
    for r in select m.id, m.user_id, m.name, m.trainer_id, st.status, st.days_left, st.ends_on
             from public.members m join public.member_status_v st on st.member_id = m.id where m.gym_id = g.id loop
      if r.status = 'expiring' and r.days_left = 7 and coalesce((g.automations->>'renew7')::boolean, true) and public.automation_once('renew7', r.id, today) then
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

-- 09:00 IST: members not seen for 5 open days (frozen and inactive skipped), once per absence.
create or replace function public.run_absence_nudges() returns int
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; r record; n int := 0;
begin
  for g in select * from public.gyms where coalesce((automations->>'absent5')::boolean, true) loop
    for r in select m.id, m.user_id, m.name, m.trainer_id, (x.j->>'days')::int as days, public.gym_today(g.id) - (x.j->>'days')::int as seen_on
             from public.retention_rows(g.id, array(select b.id from public.branches b where b.gym_id = g.id)) x
             join public.members m on m.id = (x.j->>'id')::uuid
             where x.kind = 'absent' and not public.is_closed_day(g.id, m.branch_id, public.gym_today(g.id)) loop
      if public.automation_once('absent5', r.id, r.seen_on) then
        perform public.notify(r.user_id, g.id, 'member', 'gym', 'We miss you!', 'It''s been ' || r.days || ' days. Your next workout is waiting.', '/m/');
        perform public.notify((select x.user_id from public.staff x where x.id = r.trainer_id), g.id, 'trainer', 'members', 'Not seen for ' || r.days || ' days · ' || r.name,
                              'Give them a call.', '/t/member/?id=' || r.id);
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- 08:00 IST: birthday wishes.
create or replace function public.run_birthdays() returns int
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; r record; today date; n int := 0;
begin
  for g in select * from public.gyms where coalesce((automations->>'birthday')::boolean, true) loop
    today := public.gym_today(g.id);
    for r in select m.id, m.user_id, m.name from public.members m join public.member_status_v st on st.member_id = m.id
             where m.gym_id = g.id and m.dob is not null and st.status <> 'inactive'
               and to_char(m.dob, 'MM-DD') = to_char(today, 'MM-DD') loop
      if public.automation_once('birthday', r.id, today) then
        perform public.notify(r.user_id, g.id, 'member', 'gym', 'Happy birthday, ' || split_part(r.name, ' ', 1) || '!', 'From all of us at ' || g.name || '.', '/m/');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- 1st of the month: review request (off by default).
create or replace function public.run_review_requests() returns int
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; r record; today date; n int := 0;
begin
  for g in select * from public.gyms where coalesce((automations->>'review')::boolean, false) loop
    today := public.gym_today(g.id);
    continue when extract(day from today) <> 1;
    for r in select m.id, m.user_id from public.members m join public.member_status_v st on st.member_id = m.id
             where m.gym_id = g.id and m.user_id is not null and st.status in ('active', 'expiring', 'fee_due') loop
      if public.automation_once('review', r.id, today) then
        perform public.notify(r.user_id, g.id, 'member', 'gym', 'How are we doing?', 'Rate ' || g.name || ' — it takes ten seconds.', '/m/feedback/');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;
