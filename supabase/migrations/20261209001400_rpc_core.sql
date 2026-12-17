-- §8.2 Core RPCs: money, codes, status, check-ins, approvals.
-- Errors the UI maps to copy: 42501 forbidden · 22023 invalid input · 28P01 wrong PIN ·
-- P0001 with message = business code (gym_closed, inactive, frozen, bad_token, phone_exists, …).

create or replace function public.forbid() returns void language plpgsql as $$
begin raise exception 'forbidden' using errcode = '42501'; end $$;

create or replace function public.bad_input(msg text) returns void language plpgsql as $$
begin raise exception '%', msg using errcode = '22023'; end $$;

-- Public branding for the sign-in screens (callable signed out).
create or replace function public.get_gym_public(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', g.slug, 'name', g.name, 'short_name', g.short_name, 'tagline', g.tagline, 'logo_path', g.logo_path,
    'member_color', g.member_color, 'trainer_color', g.trainer_color, 'member_theme', g.member_theme, 'trainer_theme', g.trainer_theme,
    'weekly_off', to_jsonb(g.weekly_off), 'devices_per_code', g.devices_per_code, 'timezone', g.timezone, 'status', g.status,
    'phone', g.phone, 'whatsapp', g.whatsapp)
  from public.gyms g where g.slug = p_slug
$$;

create or replace function public.member_can_use_app(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.status <> 'inactive' from public.member_status_v s where s.member_id = m), false)
$$;

create or replace function public.fy_label(d date) returns text language sql immutable set search_path = '' as $$
  select case when extract(month from d) >= 4 then to_char(d, 'YY') || '-' || to_char(d + interval '1 year', 'YY')
              else to_char(d - interval '1 year', 'YY') || '-' || to_char(d, 'YY') end
$$;

create or replace function public.make_receipt_no(g uuid, d date) returns text
language sql volatile security definer set search_path = '' as $$
  select gy.member_no_prefix || '/' || public.fy_label(d) || '/' || lpad(public.next_number(g, 'receipt:' || public.fy_label(d))::text, 6, '0')
  from public.gyms gy where gy.id = g
$$;

-- Notify front desk, managers and owners for a branch (approvals, sign-in alerts).
create or replace function public.notify_desk(g uuid, b uuid, category text, title text, body text default null, link text default null) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (gym_id, user_id, app, category, title, body, link)
  select g, s.user_id, 'admin', category, title, body, link
  from public.staff s
  where s.gym_id = g and s.status = 'active' and s.user_id is not null and s.role in ('owner','manager','front_desk')
    and (b is null or s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b))
$$;

-- ---------- codes ----------
create or replace function public.issue_member_code(p_member uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; code text;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'codes') then perform public.forbid(); end if;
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
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'codes') then perform public.forbid(); end if;
  update public.member_devices set revoked_at = now() where member_id = m.id and revoked_at is null;
  if m.user_id is not null then delete from auth.sessions where user_id = m.user_id; end if;
  perform public.log_activity(m.gym_id, 'devices.reset', 'member', m.id, '{}');
end $$;

-- ---------- money ----------
-- Wrong owner-PIN tries. 5 in 15 minutes lock the PIN for the whole gym (a 4-digit PIN must not be guessable by script).
create table public.owner_pin_failures (
  id bigint generated always as identity primary key,
  gym_id uuid not null references public.gyms on delete cascade,
  staff_id uuid references public.staff on delete set null,
  at timestamptz not null default now()
);
create index on public.owner_pin_failures (gym_id, at desc);
create index on public.owner_pin_failures (staff_id);
alter table public.owner_pin_failures enable row level security;

-- Answers 'ok', 'wrong_pin', 'pin_locked' or 'pin_not_set'. It never raises on a wrong PIN, so the failure it records
-- survives: callers return {"error": <code>} instead of aborting.
create or replace function public.check_owner_pin(g uuid, pin text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare gy public.gyms;
begin
  select * into gy from public.gyms where id = g;
  if not coalesce((gy.rules ->> 'owner_pin')::boolean, true) then return 'ok'; end if;
  if gy.owner_pin_hash is null then return 'pin_not_set'; end if; -- owner must set a PIN in Settings first
  if (select count(*) from public.owner_pin_failures f where f.gym_id = g and f.at > now() - interval '15 minutes') >= 5 then
    return 'pin_locked';
  end if;
  if pin is null or extensions.crypt(pin, gy.owner_pin_hash) <> gy.owner_pin_hash then
    insert into public.owner_pin_failures (gym_id, staff_id) values (g, public.my_staff_id(g));
    if (select count(*) from public.owner_pin_failures f where f.gym_id = g and f.at > now() - interval '15 minutes') = 5 then
      perform public.log_activity(g, 'settings.pin_locked', 'gym', g, '{}');
    end if;
    return 'wrong_pin';
  end if;
  return 'ok';
end $$;

-- Rupees for member-facing text: Indian grouping, paise only when there are any (1,25,000 · 1,500.50).
create or replace function public.fmt_rupees(paise int) returns text
language sql immutable set search_path = '' as $$
  select case when paise % 100 = 0 then to_char(paise / 100, 'FM99,99,99,990') else to_char(paise / 100.0, 'FM99,99,99,990.00') end
$$;

create or replace function public.collect_payment(
  p_member uuid, p_plan uuid, p_addons uuid[], p_amount_paise int, p_method public.pay_method, p_reference text,
  p_received_on date, p_part_payment boolean, p_offer uuid, p_pin text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.members; g public.gyms; pl public.plans; o public.offers; cur public.memberships; ms_id uuid;
  today date; v_start date; v_end date; addon_total int := 0; addon_json jsonb := '[]'; base int; discount int := 0;
  total int; receipt text; free_days int := 0; balance int; pin_ok text; carried int := 0;
begin
  -- Row lock: two desks renewing the same member at once must not both extend from the same end date.
  select * into m from public.members where id = p_member for update;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'collect') then perform public.forbid(); end if;
  select * into g from public.gyms where id = m.gym_id;
  select * into pl from public.plans where id = p_plan and gym_id = m.gym_id and active;
  if pl.id is null then perform public.bad_input('unknown_plan'); end if;
  today := public.gym_today(m.gym_id);
  if p_amount_paise is null or p_amount_paise <= 0 then perform public.bad_input('amount_required'); end if;
  if p_received_on is null or p_received_on > today then perform public.bad_input('received_on_future'); end if;

  select coalesce(sum(a.price_paise), 0)::int, coalesce(jsonb_agg(jsonb_build_object('plan_id', a.id, 'name', a.name, 'price_paise', a.price_paise)), '[]')
    into addon_total, addon_json
  from public.plans a where a.id = any(coalesce(p_addons, '{}')) and a.gym_id = m.gym_id and a.kind = 'addon' and a.active;

  base := pl.price_paise;
  if p_offer is not null then
    select * into o from public.offers where id = p_offer and gym_id = m.gym_id and active
      and (starts_on is null or starts_on <= today) and (ends_on is null or ends_on >= today)
      and (applies_to is null or pl.id = any(applies_to));
    if o.id is null then perform public.bad_input('offer_not_valid'); end if;
    if o.kind = 'percent' then discount := round(base * o.value / 100);
    elsif o.kind = 'flat' then discount := least(base, o.value::int);
    else free_days := o.value::int; end if;
  end if;
  if discount * 10 > base then -- discounts above 10%
    pin_ok := public.check_owner_pin(m.gym_id, p_pin);
    if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;
  end if;

  -- A new membership carries forward what is still owed on the current one, as a "Previous balance" line,
  -- so the debt stays on the member's current plan (status, Fees due, Collect) instead of vanishing.
  if pl.kind = 'membership' then
    carried := greatest(coalesce((select s.balance_paise from public.member_status_v s where s.member_id = m.id), 0), 0);
    if carried > 0 then
      addon_total := addon_total + carried;
      addon_json := addon_json || jsonb_build_array(jsonb_build_object('name', 'Previous balance', 'price_paise', carried,
                      'carried_from', (select s.current_membership_id from public.member_status_v s where s.member_id = m.id)));
    end if;
  end if;
  total := base + addon_total - discount;
  if p_amount_paise > total then perform public.bad_input('amount_more_than_due'); end if;
  if not coalesce(p_part_payment, false) and p_amount_paise <> total then perform public.bad_input('amount_must_equal_total'); end if;

  select ms.* into cur from public.memberships ms
  where ms.member_id = m.id and ms.state <> 'cancelled' order by ms.ends_on desc, ms.created_at desc limit 1;

  if pl.kind = 'membership' then
    v_start := case when cur.id is null or today > cur.ends_on + g.grace_days then today else cur.ends_on + 1 end;
    -- Continuing: old end + plan length (keeps month-ends right: 30 Jan → 30 Apr). Fresh start: start + length − 1 day.
    v_end := case when v_start = today and (cur.id is null or today > cur.ends_on + g.grace_days)
                  then (v_start + make_interval(months => coalesce(pl.duration_months, 1)))::date - 1
                  else (cur.ends_on + make_interval(months => coalesce(pl.duration_months, 1)))::date end + free_days;
    insert into public.memberships (gym_id, member_id, plan_id, starts_on, ends_on, price_paise, discount_paise, offer_id, addons,
                                    pt_sessions_total, created_by)
    values (m.gym_id, m.id, pl.id, v_start, v_end, base + addon_total, discount, o.id, addon_json,
            case when pl.includes_pt then 12 else 0 end, public.my_staff_id(m.gym_id))
    returning id into ms_id;
  else
    -- PT package or add-on: added to the current membership (needs one).
    if cur.id is null then perform public.bad_input('no_current_membership'); end if;
    update public.memberships
      set price_paise = price_paise + base + addon_total, discount_paise = discount_paise + discount,
          pt_sessions_total = pt_sessions_total + coalesce(pl.sessions, 0),
          addons = addons || addon_json || case when pl.kind = 'addon' then jsonb_build_array(jsonb_build_object('plan_id', pl.id, 'name', pl.name, 'price_paise', pl.price_paise)) else '[]'::jsonb end
      where id = cur.id returning id, ends_on into ms_id, v_end;
  end if;

  receipt := public.make_receipt_no(m.gym_id, p_received_on);
  insert into public.payments (gym_id, branch_id, member_id, membership_id, amount_paise, method, reference, received_on, received_by, receipt_no)
  values (m.gym_id, m.branch_id, m.id, ms_id, p_amount_paise, p_method, nullif(trim(p_reference), ''), p_received_on, public.my_staff_id(m.gym_id), receipt);

  update public.approvals set status = 'approved', decided_by = public.my_staff_id(m.gym_id), decided_at = now(), decision_note = 'Paid · ' || receipt
  where member_id = m.id and kind = 'renew' and status = 'open';

  select s.balance_paise into balance from public.member_status_v s where s.member_id = m.id;
  perform public.notify(m.user_id, m.gym_id, 'member', 'fees',
    'Payment received ₹' || public.fmt_rupees(p_amount_paise),
    'Receipt ' || receipt || ' · valid till ' || to_char(v_end, 'FMDD Mon YYYY'), '/m/membership/');
  perform public.log_activity(m.gym_id, 'payment.collected', 'payment', ms_id,
    jsonb_build_object('receipt_no', receipt, 'amount_paise', p_amount_paise, 'method', p_method, 'plan', pl.name));
  return jsonb_build_object('receipt_no', receipt, 'membership_id', ms_id, 'ends_on', v_end, 'balance_paise', coalesce(balance, 0));
end $$;

create or replace function public.void_payment(p_payment uuid, p_reason text, p_pin text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p public.payments; pin_ok text;
begin
  select * into p from public.payments where id = p_payment;
  if p.id is null or not public.is_owner(p.gym_id) then perform public.forbid(); end if;
  if p.voided_at is not null then perform public.bad_input('already_voided'); end if;
  if coalesce(trim(p_reason), '') = '' then perform public.bad_input('reason_required'); end if;
  pin_ok := public.check_owner_pin(p.gym_id, p_pin);
  if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;
  update public.payments set voided_at = now(), void_reason = p_reason where id = p.id;
  perform public.log_activity(p.gym_id, 'payment.voided', 'payment', p.id, jsonb_build_object('receipt_no', p.receipt_no, 'reason', p_reason));
  return jsonb_build_object('voided', true);
end $$;

-- ---------- check-ins ----------
-- Consecutive open days with a check-in, ending today (or yesterday if not yet in today). Closed days are skipped.
create or replace function public.member_streak(m uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare g uuid; b uuid; d date; n int := 0; guard int := 0;
begin
  select gym_id, branch_id into g, b from public.members where id = m;
  d := public.gym_today(g);
  if not exists (select 1 from public.checkins where member_id = m and day = d) then d := d - 1; end if;
  loop
    guard := guard + 1; exit when guard > 400;
    if public.is_closed_day(g, b, d) then d := d - 1; continue; end if;
    exit when not exists (select 1 from public.checkins where member_id = m and day = d);
    n := n + 1; d := d - 1;
  end loop;
  return n;
end $$;

create or replace function public.do_check_in(m public.members, b uuid, how public.checkin_method, by_staff uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare today date := public.gym_today(m.gym_id); st text; inserted boolean;
begin
  select s.status into st from public.member_status_v s where s.member_id = m.id;
  if st = 'inactive' then raise exception 'inactive'; end if;
  if st = 'frozen' then raise exception 'frozen'; end if;
  if public.is_closed_day(m.gym_id, b, today) then raise exception 'gym_closed'; end if;
  insert into public.checkins (gym_id, branch_id, member_id, day, method, by_staff)
  values (m.gym_id, b, m.id, today, how, by_staff) on conflict (member_id, day) do nothing;
  get diagnostics inserted = row_count;
  if inserted then perform public.log_activity(m.gym_id, 'checkin.' || how, 'member', m.id, jsonb_build_object('branch_id', b)); end if;
  return jsonb_build_object('already', not inserted, 'streak', public.member_streak(m.id));
end $$;

create or replace function public.check_in_qr(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; br public.branches;
begin
  select * into m from public.members where user_id = (select auth.uid());
  if m.id is null then perform public.forbid(); end if;
  select * into br from public.branches where checkin_token = p_token and gym_id = m.gym_id and active;
  if br.id is null then raise exception 'bad_token'; end if;
  return public.do_check_in(m, br.id, 'qr', null);
end $$;

create or replace function public.desk_check_in(p_member uuid, p_branch uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.has_perm_in_branch(p_branch, 'checkin')
     or not exists (select 1 from public.branches where id = p_branch and gym_id = m.gym_id) then perform public.forbid(); end if;
  return public.do_check_in(m, p_branch, 'desk', public.my_staff_id(m.gym_id));
end $$;

-- ---------- member requests ----------
create or replace function public.request_freeze(p_from date, p_to date, p_reason text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; aid uuid; today date;
begin
  select * into m from public.members where user_id = (select auth.uid());
  if m.id is null then perform public.forbid(); end if;
  today := public.gym_today(m.gym_id);
  if p_from is null or p_to is null or p_from < today or p_to < p_from or p_to - p_from > 90 then perform public.bad_input('bad_dates'); end if;
  if exists (select 1 from public.approvals where member_id = m.id and kind = 'freeze' and status = 'open') then raise exception 'already_requested'; end if;
  insert into public.approvals (gym_id, branch_id, kind, member_id, payload)
  values (m.gym_id, m.branch_id, 'freeze', m.id, jsonb_build_object('from', p_from, 'to', p_to, 'reason', left(coalesce(p_reason, ''), 300)))
  returning approvals.id into aid;
  perform public.notify_desk(m.gym_id, m.branch_id, 'approvals', 'Freeze request · ' || m.name,
    to_char(p_from, 'FMDD Mon') || ' – ' || to_char(p_to, 'FMDD Mon') || ' (' || (p_to - p_from + 1) || ' days)', '/admin/approvals/');
  perform public.log_activity(m.gym_id, 'approval.freeze_requested', 'approval', aid, '{}');
  return aid;
end $$;

create or replace function public.request_renewal(p_plan uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pl public.plans; aid uuid;
begin
  select * into m from public.members where user_id = (select auth.uid());
  if m.id is null then perform public.forbid(); end if;
  select * into pl from public.plans where id = p_plan and gym_id = m.gym_id and active and kind = 'membership';
  if pl.id is null then perform public.bad_input('unknown_plan'); end if;
  update public.approvals set status = 'rejected', decision_note = 'Replaced by a new request'
  where member_id = m.id and kind = 'renew' and status = 'open';
  insert into public.approvals (gym_id, branch_id, kind, member_id, payload)
  values (m.gym_id, m.branch_id, 'renew', m.id, jsonb_build_object('plan_id', pl.id, 'plan_name', pl.name, 'price_paise', pl.price_paise, 'pay_at_desk', true))
  returning approvals.id into aid;
  perform public.notify_desk(m.gym_id, m.branch_id, 'approvals', m.name || ' wants to renew', pl.name || ' · will pay at the desk', '/admin/approvals/');
  perform public.log_activity(m.gym_id, 'approval.renew_requested', 'approval', aid, jsonb_build_object('plan', pl.name));
  return aid;
end $$;

create or replace function public.decide_approval(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.approvals; ms public.memberships; m public.members; s public.staff; days int; requester uuid; app public.app_kind; title text;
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
    update public.pt_sessions set flagged_leave = true
    where trainer_id = a.staff_id and starts_at::date between (a.payload->>'from')::date and (a.payload->>'to')::date and status = 'scheduled';
    perform public.notify((select user_id from public.staff where id = (a.payload->>'cover_staff_id')::uuid), a.gym_id, 'trainer', 'approvals',
      'You''re covering for ' || s.name, (a.payload->>'from') || ' – ' || (a.payload->>'to'), '/t/');
  end if;

  title := case a.kind when 'freeze' then 'Freeze' when 'renew' then 'Renewal' when 'leave' then 'Leave' when 'device' then 'Phone' else 'Request' end
           || case when p_approve then ' approved' else ' not approved' end;
  perform public.notify(requester, a.gym_id, coalesce(app, 'member'), 'approvals', title, nullif(p_note, ''), null);
  perform public.log_activity(a.gym_id, 'approval.' || case when p_approve then 'approved' else 'rejected' end, 'approval', a.id, jsonb_build_object('kind', a.kind));
end $$;

-- ---------- members ----------
-- A trainer id is only accepted if it is active staff of the same gym (null stays null).
create or replace function public.valid_trainer(g uuid, t uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if t is not null and not exists (select 1 from public.staff s where s.id = t and s.gym_id = g and s.status = 'active') then
    perform public.bad_input('unknown_trainer');
  end if;
  return t;
end $$;

create or replace function public.update_my_profile(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where user_id = (select auth.uid());
  if m.id is null then perform public.forbid(); end if;
  if p ? 'name' and length(trim(p->>'name')) not between 2 and 80 then perform public.bad_input('bad_name'); end if;
  if p ? 'trainer_id' and p->>'trainer_id' is not null and not exists (
       select 1 from public.staff s where s.id = (p->>'trainer_id')::uuid and s.gym_id = m.gym_id and s.role = 'trainer' and s.status = 'active') then
    perform public.bad_input('bad_trainer');
  end if;
  update public.members set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    dob = case when p ? 'dob' then (p->>'dob')::date else dob end,
    emergency_contact = case when p ? 'emergency_contact' then p->>'emergency_contact' else emergency_contact end,
    height_cm = case when p ? 'height_cm' then (p->>'height_cm')::numeric else height_cm end,
    weight_kg = case when p ? 'weight_kg' then (p->>'weight_kg')::numeric else weight_kg end,
    gender = case when p ? 'gender' then p->>'gender' else gender end,
    goal = case when p ? 'goal' then p->>'goal' else goal end,
    level = case when p ? 'level' then p->>'level' else level end,
    health_notes = case when p ? 'health_notes' then array(select jsonb_array_elements_text(p->'health_notes')) else health_notes end,
    preferred_time = case when p ? 'preferred_time' then p->>'preferred_time' else preferred_time end,
    days_per_week = case when p ? 'days_per_week' then (p->>'days_per_week')::int else days_per_week end,
    trainer_id = case when p ? 'trainer_id' then public.valid_trainer(m.gym_id, nullif(p->>'trainer_id', '')::uuid) else trainer_id end,
    on_leaderboard = case when p ? 'on_leaderboard' then (p->>'on_leaderboard')::boolean else on_leaderboard end,
    language = case when p ? 'language' then p->>'language' else language end,
    theme = case when p ? 'theme' then p->>'theme' else theme end,
    notify = case when p ? 'notify' then notify || (p->'notify') else notify end,
    onboarded_at = case when (p->>'onboarded')::boolean and onboarded_at is null then now() else onboarded_at end
  where id = m.id;
end $$;

-- create_member: owner portal "Add member" and trainer "Add member".
-- payload: {branch_id, name, phone, email?, gender?, dob?, height_cm?, weight_kg?, goal?, health_notes?[], trainer_id?, lead_id?,
--           plan_id?, amount_paise?, method?, part_payment?, give_code?}
create or replace function public.create_member(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (p->>'branch_id')::uuid; g uuid; mid uuid; no text; v_phone text; code text; pay jsonb; tr uuid;
begin
  select gym_id into g from public.branches where id = b;
  if g is null or not public.has_perm_in_branch(b, 'members') then perform public.forbid(); end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then perform public.bad_input('name_required'); end if;
  v_phone := public.normalize_phone(p->>'phone');
  if v_phone is null then perform public.bad_input('phone_required'); end if;
  if exists (select 1 from public.members mm where mm.gym_id = g and mm.phone = v_phone) then raise exception 'phone_exists'; end if;
  tr := public.valid_trainer(g, nullif(p->>'trainer_id', '')::uuid);
  -- A trainer adding a member becomes their trainer unless one is chosen.
  if tr is null and public.my_staff_role(g) = 'trainer' then tr := public.my_staff_id(g); end if;
  no := (select member_no_prefix from public.gyms where id = g) || '-' || public.next_number(g, 'member');
  insert into public.members (gym_id, branch_id, member_no, name, phone, email, gender, dob, height_cm, weight_kg, goal, health_notes, trainer_id, lead_id, created_by)
  values (g, b, no, trim(p->>'name'), v_phone, nullif(p->>'email', ''), nullif(p->>'gender', ''), nullif(p->>'dob', '')::date,
          nullif(p->>'height_cm', '')::numeric, nullif(p->>'weight_kg', '')::numeric, nullif(p->>'goal', ''),
          coalesce(array(select jsonb_array_elements_text(p->'health_notes')), '{}'), tr, nullif(p->>'lead_id', '')::uuid, public.my_staff_id(g))
  returning id into mid;
  if p ? 'lead_id' and p->>'lead_id' is not null then
    update public.leads set stage = 'joined', member_id = mid where id = (p->>'lead_id')::uuid and gym_id = g;
  end if;
  perform public.log_activity(g, 'member.created', 'member', mid, jsonb_build_object('member_no', no));
  if p ? 'plan_id' and p->>'plan_id' is not null then
    pay := public.collect_payment(mid, (p->>'plan_id')::uuid, '{}', (p->>'amount_paise')::int, coalesce(p->>'method', 'cash')::public.pay_method,
                                  p->>'reference', public.gym_today(g), coalesce((p->>'part_payment')::boolean, false), null, null);
  end if;
  if coalesce((p->>'give_code')::boolean, false) then code := public.issue_member_code(mid); end if;
  return jsonb_build_object('member_id', mid, 'member_no', no, 'code', code, 'receipt_no', pay->>'receipt_no');
end $$;
