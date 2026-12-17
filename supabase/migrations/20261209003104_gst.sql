-- Phase 9: GST on receipts (design §GST). The owner turns GST on per gym, with prices including GST or GST
-- added on top. Each membership keeps the GST settings it was sold under, and each payment stores its own
-- taxable / CGST / SGST split, so old receipts and filed months never change.

-- ---------- Schema ----------
alter table public.gyms
  add column gst_enabled boolean not null default false,
  add column gstin text,
  add column gst_legal_name text,
  add column gst_address text,
  add column gst_rate_bp int not null default 1800 check (gst_rate_bp between 0 and 2800),
  add column gst_sac text not null default '999723',
  add column gst_inclusive boolean not null default true;

alter table public.memberships
  add column gst_rate_bp int,
  add column gst_inclusive boolean,
  add column gstin text,
  add column gst_sac text,
  add column gst_legal_name text,
  add column gst_address text;

alter table public.payments
  add column taxable_paise int,
  add column cgst_paise int,
  add column sgst_paise int;

-- ---------- Arithmetic (same as lib/gst.ts) ----------
create or replace function public.gstin_valid(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare chars text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; s int := 0; v int;
begin
  if p is null or p !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then return false; end if;
  for i in 1..14 loop
    v := (strpos(chars, substr(p, i, 1)) - 1) * case when i % 2 = 1 then 1 else 2 end;
    s := s + v / 36 + v % 36;
  end loop;
  return substr(chars, (36 - s % 36) % 36 + 1, 1) = substr(p, 15, 1);
end $$;

-- Split an amount that includes GST: taxable rounded half-up; the tax halved into CGST (down) and SGST.
create or replace function public.gst_split(p_amount int, p_rate_bp int) returns table (taxable int, cgst int, sgst int)
language sql immutable set search_path = '' as $$
  select x.t::int, ((p_amount - x.t) / 2)::int, (p_amount - x.t - (p_amount - x.t) / 2)::int
  from (select (2::bigint * p_amount * 10000 + (10000 + p_rate_bp)) / (2 * (10000 + p_rate_bp)) as t) x
$$;

create or replace function public.gst_on_top(p_price int, p_rate_bp int) returns int
language sql immutable set search_path = '' as $$
  select ((2::bigint * p_price * p_rate_bp + 10000) / 20000)::int
$$;

-- Every payment against a membership sold with GST stores its split at that membership's rate.
create or replace function public.payments_gst_split() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r int;
begin
  select ms.gst_rate_bp into r from public.memberships ms where ms.id = new.membership_id;
  if r is null then
    new.taxable_paise := null; new.cgst_paise := null; new.sgst_paise := null;
  else
    select s.taxable, s.cgst, s.sgst into new.taxable_paise, new.cgst_paise, new.sgst_paise from public.gst_split(new.amount_paise, r) s;
  end if;
  return new;
end $$;
create trigger payments_gst_split before insert on public.payments for each row execute function public.payments_gst_split();

-- ---------- Settings ----------
create or replace function public.update_gst_settings(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); gy public.gyms;
begin
  if g is null or not public.is_owner(g) then perform public.forbid(); end if;
  select * into gy from public.gyms where id = g;
  gy.gst_enabled := coalesce((p->>'gst_enabled')::boolean, gy.gst_enabled);
  if p ? 'gstin' then gy.gstin := nullif(upper(trim(p->>'gstin')), ''); end if;
  if p ? 'gst_legal_name' then gy.gst_legal_name := nullif(trim(p->>'gst_legal_name'), ''); end if;
  if p ? 'gst_address' then gy.gst_address := nullif(trim(p->>'gst_address'), ''); end if;
  if p ? 'gst_rate_bp' then gy.gst_rate_bp := (p->>'gst_rate_bp')::int; end if;
  if p ? 'gst_sac' then gy.gst_sac := coalesce(nullif(trim(p->>'gst_sac'), ''), '999723'); end if;
  if p ? 'gst_inclusive' then gy.gst_inclusive := (p->>'gst_inclusive')::boolean; end if;
  if gy.gst_rate_bp is null or gy.gst_rate_bp not between 0 and 2800 then perform public.bad_input('bad_rate'); end if;
  if gy.gst_sac !~ '^[0-9]{4,8}$' then perform public.bad_input('bad_sac'); end if;
  if gy.gst_enabled then
    if not public.gstin_valid(gy.gstin) then perform public.bad_input('gstin_invalid'); end if;
    if gy.gst_legal_name is null then perform public.bad_input('legal_name_required'); end if;
  end if;
  update public.gyms set gst_enabled = gy.gst_enabled, gstin = gy.gstin, gst_legal_name = gy.gst_legal_name, gst_address = gy.gst_address,
    gst_rate_bp = gy.gst_rate_bp, gst_sac = gy.gst_sac, gst_inclusive = gy.gst_inclusive where id = g;
  perform public.log_activity(g, 'settings.gst', 'gym', g, jsonb_build_object('enabled', gy.gst_enabled, 'rate_bp', gy.gst_rate_bp, 'inclusive', gy.gst_inclusive));
end $$;

-- ---------- Report ----------
create or replace function public.report_gst(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; sc uuid[]; tz text; rows jsonb;
begin
  s := public.report_args(p_branch, p_from, p_to);
  sc := public.portal_scope(p_branch);
  select g.timezone into tz from public.gyms g where g.id = s.gym_id;
  select coalesce(jsonb_agg(jsonb_build_object('month', x.month, 'voided', x.voided, 'taxable_paise', x.taxable, 'cgst_paise', x.cgst, 'sgst_paise', x.sgst,
      'total_paise', x.taxable + x.cgst + x.sgst) order by x.month, x.voided), '[]') into rows
  from (
    select to_char(pa.received_on, 'YYYY-MM') as month, false as voided,
           sum(pa.taxable_paise)::int as taxable, sum(pa.cgst_paise)::int as cgst, sum(pa.sgst_paise)::int as sgst
    from public.payments pa
    where pa.gym_id = s.gym_id and pa.branch_id = any(sc) and pa.cgst_paise is not null and pa.received_on between p_from and p_to
    group by 1
    union all
    -- A voided payment stays in the month it was received (that month may be filed) and comes off in the month it was voided.
    select to_char((pa.voided_at at time zone tz)::date, 'YYYY-MM'), true,
           -sum(pa.taxable_paise)::int, -sum(pa.cgst_paise)::int, -sum(pa.sgst_paise)::int
    from public.payments pa
    where pa.gym_id = s.gym_id and pa.branch_id = any(sc) and pa.cgst_paise is not null and pa.voided_at is not null
      and (pa.voided_at at time zone tz)::date between p_from and p_to
    group by 1) x;
  return jsonb_build_object('rows', rows,
    'totals', (select jsonb_build_object('taxable_paise', coalesce(sum((r->>'taxable_paise')::int), 0), 'cgst_paise', coalesce(sum((r->>'cgst_paise')::int), 0),
        'sgst_paise', coalesce(sum((r->>'sgst_paise')::int), 0), 'total_paise', coalesce(sum((r->>'total_paise')::int), 0)) from jsonb_array_elements(rows) r));
end $$;

-- ---------- Bills, receipts and settings that gain GST ----------

create or replace function public.collect_payment(
  p_member uuid, p_plan uuid, p_addons uuid[], p_amount_paise int, p_method public.pay_method, p_reference text,
  p_received_on date, p_part_payment boolean, p_offer uuid, p_pin text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.members; g public.gyms; pl public.plans; o public.offers; cur public.memberships; ms_id uuid;
  today date; v_start date; v_end date; addon_total int := 0; addon_json jsonb := '[]'; base int; discount int := 0;
  total int; receipt text; free_days int := 0; balance int; pin_ok text; carried int := 0; tax int := 0;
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
  select ms.* into cur from public.memberships ms
  where ms.member_id = m.id and ms.state <> 'cancelled' order by ms.ends_on desc, ms.created_at desc limit 1;

  -- GST added on top: worked out on the price after discount; a carried previous balance is not taxed again.
  -- A new membership follows the gym's settings; a PT pack or add-on follows the membership it is added to.
  if pl.kind = 'membership' then
    if g.gst_enabled and not g.gst_inclusive then tax := public.gst_on_top(base + addon_total - carried - discount, g.gst_rate_bp); end if;
  elsif cur.id is not null and cur.gst_rate_bp is not null and not cur.gst_inclusive then
    tax := public.gst_on_top(base + addon_total - discount, cur.gst_rate_bp);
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
    if cur.id is null then perform public.bad_input('no_current_membership'); end if;
    update public.memberships
      set price_paise = price_paise + base + addon_total + tax, discount_paise = discount_paise + discount,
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
                    from public.memberships ms where ms.id = s.current_membership_id),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise,
                 'duration_months', p.duration_months, 'sessions', p.sessions) order by p.kind, p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind in ('membership', 'pt')), '[]'),
    'addons', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise) order by p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind = 'addon'), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'value', o.value, 'applies_to', to_jsonb(o.applies_to)) order by o.name)
               from public.offers o where o.gym_id = m.gym_id and o.active
                 and (o.starts_on is null or o.starts_on <= today) and (o.ends_on is null or o.ends_on >= today)), '[]'));
end $$;

create or replace function public.portal_receipt(p_payment uuid default null, p_receipt_no text default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare p public.payments; ms public.memberships; paid int;
begin
  select * into p from public.payments pp
   where (p_payment is not null and pp.id = p_payment) or (p_payment is null and pp.receipt_no = p_receipt_no
         and pp.gym_id in (select public.my_gym_ids()));
  if p.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into ms from public.memberships where id = p.membership_id;
  -- Paid up to and including this payment, so a reprint shows the balance as it was then.
  select coalesce(sum(x.amount_paise), 0) into paid from public.payments x
   where x.membership_id = p.membership_id and x.voided_at is null and (x.created_at, x.receipt_no) <= (p.created_at, p.receipt_no);
  return jsonb_build_object(
    'id', p.id, 'receipt_no', p.receipt_no, 'received_on', p.received_on, 'created_at', p.created_at,
    'gym', (select jsonb_build_object('name', g.name, 'phone', g.phone, 'address', g.address) from public.gyms g where g.id = p.gym_id),
    'branch', (select b.name from public.branches b where b.id = p.branch_id),
    'member_name', (select mm.name from public.members mm where mm.id = p.member_id),
    'member_no', (select mm.member_no from public.members mm where mm.id = p.member_id),
    'member_phone', (select mm.phone from public.members mm where mm.id = p.member_id),
    'plan', (select pl.name from public.plans pl where pl.id = ms.plan_id),
    'starts_on', ms.starts_on, 'ends_on', ms.ends_on,
    'items', coalesce(ms.addons, '[]'),
    'total_paise', case when ms.id is not null then ms.price_paise - ms.discount_paise end,
    'discount_paise', ms.discount_paise,
    'amount_paise', p.amount_paise, 'paid_paise', paid,
    'balance_paise', case when ms.id is not null then greatest(ms.price_paise - ms.discount_paise - paid, 0) end,
    'method', p.method, 'reference', p.reference, 'note', p.note,
    'voided', p.voided_at is not null, 'void_reason', p.void_reason,
    'collected_by', (select t.name from public.staff_directory t where t.id = p.received_by),
    'gst', case when p.cgst_paise is not null then jsonb_build_object('gstin', ms.gstin, 'legal_name', ms.gst_legal_name, 'address', ms.gst_address,
             'sac', ms.gst_sac, 'rate_bp', ms.gst_rate_bp, 'inclusive', ms.gst_inclusive,
             'taxable_paise', p.taxable_paise, 'cgst_paise', p.cgst_paise, 'sgst_paise', p.sgst_paise) end);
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
      'logo_path', gy.logo_path, 'rules', gy.rules - 'code_givers', 'pin_set', gy.owner_pin_hash is not null, 'pt_cancel_hours', gy.pt_cancel_hours,
      'gst_enabled', gy.gst_enabled, 'gstin', gy.gstin, 'gst_legal_name', gy.gst_legal_name, 'gst_address', gy.gst_address,
      'gst_rate_bp', gy.gst_rate_bp, 'gst_sac', gy.gst_sac, 'gst_inclusive', gy.gst_inclusive),
    'is_owner', public.is_owner(g),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name) from public.branches b where b.gym_id = g and b.active), '[]'),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'day', h.day, 'name', h.name, 'half_day', h.half_day, 'branch_id', h.branch_id,
        'branch', (select b.name from public.branches b where b.id = h.branch_id)) order by h.day)
        from public.holidays h where h.gym_id = g and h.day >= public.gym_today(g) - 30), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'who', l.actor_label, 'action', l.action, 'entity', l.entity) order by l.at desc)
        from (select * from public.activity_log l0 where l0.gym_id = g order by l0.at desc limit 100) l), '[]'));
end $$;
