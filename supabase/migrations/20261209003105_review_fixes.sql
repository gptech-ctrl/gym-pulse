-- Phase 9 final review fixes.
-- 1. PT sessions belong to the membership covering today (early renewals and PT packs no longer hide or misplace sessions).
-- 2. Booking and accepting lock the membership row, so two bookings at once can't overspend.
-- 3. An open request holds a session: a member can't have more open requests than sessions left.
-- 4. A balance carried from a bill under different GST settings must be collected on its own first.
-- 5. Deleting a member's personal data also clears their PT request and decision notes.
-- 6. Member and trainer IDs are never given out again, even after the person is deleted (ID-NUMBERS §3).

create or replace function public.pt_current_membership(p_member uuid) returns public.memberships
language sql stable security definer set search_path = '' as $$
  select ms.* from public.memberships ms
  cross join lateral (select public.gym_today(ms.gym_id) as d) t
  where ms.member_id = p_member and ms.state <> 'cancelled'
  order by (t.d between ms.starts_on and ms.ends_on) desc, (ms.starts_on <= t.d) desc, ms.ends_on desc, ms.created_at desc limit 1
$$;


create or replace function public.pt_check(m public.members, p_trainer uuid, p_at timestamptz, p_slot boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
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
  order by x.ends_on desc, x.created_at desc limit 1
  for update; -- two bookings at once must not both see the last session
  if ms.id is null then perform public.bad_input('no_membership_for_date'); end if;
  if ms.state = 'frozen' and d between coalesce(ms.frozen_from, d) and coalesce(ms.frozen_to, d) then perform public.bad_input('membership_not_active'); end if;
  if public.pt_balance(ms.id) <= 0 then perform public.bad_input('no_sessions_left'); end if;
  return ms.id;
end $$;

create or replace function public.pt_request(p_trainer uuid, p_starts_at timestamptz, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; ms uuid; v uuid;
begin
  m := public.require_member();
  if p_starts_at is null or p_starts_at <= now() then perform public.bad_input('in_past'); end if;
  ms := public.pt_check(m, p_trainer, p_starts_at, false);
  -- Each open request holds one session until it is accepted, declined or lapses.
  if public.pt_balance(ms) - (select count(*) from public.pt_sessions p where p.membership_id = ms and p.status = 'requested' and p.starts_at > now())::int <= 0 then
    perform public.bad_input('no_sessions_left');
  end if;
  v := public.pt_insert_session(m.gym_id, p_trainer, m.id, ms, m.branch_id, p_starts_at, 'requested', 'request', p_note);
  perform public.notify((select s.user_id from public.staff s where s.id = p_trainer), m.gym_id, 'trainer', 'members',
    'PT request', m.name || ' · ' || public.pt_when(m.gym_id, p_starts_at), '/t/');
  return jsonb_build_object('id', v);
end $$;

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
    perform 1 from public.memberships x where x.id = p.membership_id for update;
    if public.pt_balance(p.membership_id) <= 0 then perform public.bad_input('no_sessions_left'); end if;
    update public.pt_sessions set status = 'scheduled', decision_note = v_note where id = p.id;
  else
    update public.pt_sessions set status = 'declined', decision_note = v_note where id = p.id;
  end if;
  perform public.notify((select m.user_id from public.members m where m.id = p.member_id), p.gym_id, 'member', 'trainer',
    case when p_accept then 'PT session confirmed' else 'PT request declined' end,
    (select t.name from public.staff t where t.id = p.trainer_id) || ' · ' || public.pt_when(p.gym_id, p.starts_at) || coalesce(' · ' || v_note, ''), '/m/pt/');
end $$;

create or replace function public.collect_payment(
  p_member uuid, p_plan uuid, p_addons uuid[], p_amount_paise int, p_method public.pay_method, p_reference text,
  p_received_on date, p_part_payment boolean, p_offer uuid, p_pin text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.members; g public.gyms; pl public.plans; o public.offers; cur public.memberships; ms_id uuid;
  today date; v_start date; v_end date; addon_total int := 0; addon_json jsonb := '[]'; base int; discount int := 0;
  total int; receipt text; prev_rate int; tgt public.memberships; free_days int := 0; balance int; pin_ok text; carried int := 0; tax int := 0;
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
      -- The carried amount keeps the tax status of the bill it came from; mixing two on one bill would misstate GST.
      select ms.gst_rate_bp into prev_rate from public.memberships ms
       where ms.id = (select s.current_membership_id from public.member_status_v s where s.member_id = m.id);
      if prev_rate is distinct from (case when g.gst_enabled then g.gst_rate_bp end) then perform public.bad_input('settle_previous_first'); end if;
      addon_total := addon_total + carried;
      addon_json := addon_json || jsonb_build_array(jsonb_build_object('name', 'Previous balance', 'price_paise', carried,
                      'carried_from', (select s.current_membership_id from public.member_status_v s where s.member_id = m.id)));
    end if;
  end if;
  select ms.* into cur from public.memberships ms
  where ms.member_id = m.id and ms.state <> 'cancelled' order by ms.ends_on desc, ms.created_at desc limit 1;
  -- A PT pack or add-on goes on the membership covering today, the one PT booking draws on.
  tgt := public.pt_current_membership(m.id);

  -- GST added on top: worked out on the price after discount; a carried previous balance is not taxed again.
  -- A new membership follows the gym's settings; a PT pack or add-on follows the membership it is added to.
  if pl.kind = 'membership' then
    if g.gst_enabled and not g.gst_inclusive then tax := public.gst_on_top(base + addon_total - carried - discount, g.gst_rate_bp); end if;
  elsif tgt.id is not null and tgt.gst_rate_bp is not null and not tgt.gst_inclusive then
    tax := public.gst_on_top(base + addon_total - discount, tgt.gst_rate_bp);
  end if;
  total := base + addon_total - discount + tax;
  if p_amount_paise > total then perform public.bad_input('amount_more_than_due'); end if;
  if not coalesce(p_part_payment, false) and p_amount_paise <> total then perform public.bad_input('amount_must_equal_total'); end if;

  if pl.kind = 'membership' then
    v_start := case when cur.id is null or today > cur.ends_on + g.grace_days then today else cur.ends_on + 1 end;
    -- Continuing: old end + plan length (keeps month-ends right: 30 Jan → 30 Apr). Fresh start: start + length − 1 day.
    v_end := case when v_start = today and (cur.id is null or today > cur.ends_on + g.grace_days)
                  then (v_start + make_interval(months => coalesce(pl.duration_months, 1)))::date - 1
                  else (cur.ends_on + make_interval(months => coalesce(pl.duration_months, 1)))::date end + free_days;
    insert into public.memberships (gym_id, member_id, plan_id, starts_on, ends_on, price_paise, discount_paise, offer_id, addons,
                                    pt_sessions_total, created_by, gst_rate_bp, gst_inclusive, gstin, gst_sac, gst_legal_name, gst_address)
    values (m.gym_id, m.id, pl.id, v_start, v_end, base + addon_total + tax, discount, o.id, addon_json,
            case when pl.includes_pt then 12 else 0 end, public.my_staff_id(m.gym_id),
            case when g.gst_enabled then g.gst_rate_bp end, case when g.gst_enabled then g.gst_inclusive end, case when g.gst_enabled then g.gstin end,
            case when g.gst_enabled then g.gst_sac end, case when g.gst_enabled then g.gst_legal_name end, case when g.gst_enabled then g.gst_address end)
    returning id into ms_id;
  else
    -- PT package or add-on: added to the current membership (needs one).
    if tgt.id is null then perform public.bad_input('no_current_membership'); end if;
    update public.memberships
      set price_paise = price_paise + base + addon_total + tax, discount_paise = discount_paise + discount,
          pt_sessions_total = pt_sessions_total + coalesce(pl.sessions, 0),
          addons = addons || addon_json || case when pl.kind = 'addon' then jsonb_build_array(jsonb_build_object('plan_id', pl.id, 'name', pl.name, 'price_paise', pl.price_paise)) else '[]'::jsonb end
      where id = tgt.id returning id, ends_on into ms_id, v_end;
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

create or replace function public.portal_collect_options(p_member uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare m public.members; s public.member_status_v; today date;
begin
  select * into m from public.members mm where mm.id = p_member;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'collect') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into s from public.member_status_v v where v.member_id = m.id;
  today := public.gym_today(m.gym_id);
  return jsonb_build_object(
    'member', jsonb_build_object('id', m.id, 'no', m.member_no, 'name', m.name, 'phone', m.phone, 'plan', s.plan_name, 'ends_on', s.ends_on, 'status', s.status),
    'balance_paise', coalesce(s.balance_paise, 0),
    'today', today,
    'gst', (select jsonb_build_object('enabled', g.gst_enabled, 'rate_bp', g.gst_rate_bp, 'inclusive', g.gst_inclusive) from public.gyms g where g.id = m.gym_id),
    'current_gst', (select case when ms.gst_rate_bp is not null then jsonb_build_object('rate_bp', ms.gst_rate_bp, 'inclusive', ms.gst_inclusive) end
                    from public.memberships ms where ms.member_id = m.id and ms.state <> 'cancelled'
                    order by (today between ms.starts_on and ms.ends_on) desc, (ms.starts_on <= today) desc, ms.ends_on desc, ms.created_at desc limit 1),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise,
                 'duration_months', p.duration_months, 'sessions', p.sessions) order by p.kind, p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind in ('membership', 'pt')), '[]'),
    'addons', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise) order by p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind = 'addon'), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'value', o.value, 'applies_to', to_jsonb(o.applies_to)) order by o.name)
               from public.offers o where o.gym_id = m.gym_id and o.active
                 and (o.starts_on is null or o.starts_on <= today) and (o.ends_on is null or o.ends_on >= today)), '[]'));
end $$;


-- ---------- IDs never reused ----------
create table public.issued_ids (
  gym_id uuid not null references public.gyms(id) on delete cascade,
  kind text not null check (kind in ('member', 'trainer')),
  id_no text not null,
  person_id uuid not null,
  issued_at timestamptz not null default now(),
  primary key (gym_id, kind, id_no)
);
alter table public.issued_ids enable row level security; -- no policies: only definer functions read it

insert into public.issued_ids (gym_id, kind, id_no, person_id)
select gym_id, 'member', member_no, id from public.members where member_no is not null
union all
select gym_id, 'trainer', staff_no, id from public.staff where staff_no is not null
on conflict do nothing;

create or replace function public.issued_member_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_no is not null then
    insert into public.issued_ids (gym_id, kind, id_no, person_id) values (new.gym_id, 'member', new.member_no, new.id) on conflict do nothing;
  end if;
  return null;
end $$;
create or replace function public.issued_staff_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.staff_no is not null then
    insert into public.issued_ids (gym_id, kind, id_no, person_id) values (new.gym_id, 'trainer', new.staff_no, new.id) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger members_issued_id after insert or update of member_no on public.members for each row execute function public.issued_member_id();
create trigger staff_issued_id after insert or update of staff_no on public.staff for each row execute function public.issued_staff_id();


create or replace function public.generate_id(p_branch uuid, p_kind text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare f public.id_formats; b public.branches; yr int; n bigint; cand text; guard int := 0;
begin
  select * into f from public.id_formats where branch_id = p_branch and kind = p_kind for update;
  select * into b from public.branches where id = p_branch;
  if f.id is null or b.id is null then raise exception 'no_id_format'; end if;
  yr := extract(year from public.gym_today(b.gym_id))::int;
  n := case when f.yearly_reset and f.seq_year is distinct from yr then 1 else f.next_seq end;
  loop
    guard := guard + 1;
    if guard > 100000 then raise exception 'id_space_full'; end if;
    cand := public.id_fill(f.template, n, yr, b.code);
    exit when case p_kind
      when 'member' then not exists (select 1 from public.members m where m.gym_id = b.gym_id and m.member_no = cand)
      else not exists (select 1 from public.staff s where s.gym_id = b.gym_id and s.staff_no = cand) end
      and not exists (select 1 from public.issued_ids i where i.gym_id = b.gym_id and i.kind = p_kind and i.id_no = cand);
    n := n + 1;
  end loop;
  update public.id_formats set next_seq = n + 1, seq_year = case when f.yearly_reset then yr else f.seq_year end, used = true where id = f.id;
  return cand;
end $$;

create or replace function public.set_person_id(p_kind text, p_person uuid, p_new_id text, p_pin text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid; old text; v text := upper(trim(coalesce(p_new_id, ''))); pin_ok text;
begin
  if p_kind = 'member' then select gym_id, member_no into g, old from public.members where id = p_person;
  elsif p_kind = 'trainer' then select gym_id, staff_no into g, old from public.staff where id = p_person and role = 'trainer';
  else perform public.bad_input('bad_kind'); end if;
  if g is null or not public.is_owner(g) then perform public.forbid(); end if;
  if v !~ '^[A-Z0-9/-]{1,20}$' then perform public.bad_input('bad_id'); end if;
  if coalesce((select (gy.rules->>'owner_pin')::boolean from public.gyms gy where gy.id = g), false) then
    pin_ok := public.check_owner_pin(g, p_pin);
    if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;
  end if;
  if v = old then return jsonb_build_object('ok', true); end if;
  if (p_kind = 'member' and exists (select 1 from public.members m where m.gym_id = g and m.member_no = v))
     or (p_kind = 'trainer' and exists (select 1 from public.staff s where s.gym_id = g and s.staff_no = v))
     or exists (select 1 from public.issued_ids i where i.gym_id = g and i.kind = p_kind and i.id_no = v and i.person_id <> p_person) then
    return jsonb_build_object('error', 'id_taken');
  end if;
  if p_kind = 'member' then update public.members set member_no = v where id = p_person;
  else update public.staff set staff_no = v where id = p_person; end if;
  perform public.log_activity(g, case when p_kind = 'member' then 'member.id_changed' else 'staff.id_changed' end,
    case when p_kind = 'member' then 'member' else 'staff' end, p_person, jsonb_build_object('from', old, 'to', v));
  return jsonb_build_object('ok', true);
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
  update public.pt_sessions set note = null, request_note = null, decision_note = null where member_id = m.id;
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
