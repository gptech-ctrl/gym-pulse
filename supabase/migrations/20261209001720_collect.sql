-- Owner portal: collect fee, pay a balance, receipts, today's payments.

-- Pay off the balance of the current membership (after a part payment). Same rules as collect_payment.
create or replace function public.pay_balance(p_member uuid, p_amount_paise int, p_method public.pay_method, p_reference text, p_received_on date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; s public.member_status_v; receipt text; pid uuid; left_paise int;
begin
  select * into m from public.members mm where mm.id = p_member for update;
  if m.id is null or not public.has_perm_in_branch(m.branch_id, 'collect') then perform public.forbid(); end if;
  select * into s from public.member_status_v v where v.member_id = m.id;
  if s.current_membership_id is null or coalesce(s.balance_paise, 0) <= 0 then perform public.bad_input('no_balance'); end if;
  if p_amount_paise is null or p_amount_paise <= 0 then perform public.bad_input('amount_required'); end if;
  if p_amount_paise > s.balance_paise then perform public.bad_input('amount_more_than_due'); end if;
  if p_received_on is null or p_received_on > public.gym_today(m.gym_id) then perform public.bad_input('received_on_future'); end if;
  receipt := public.make_receipt_no(m.gym_id, p_received_on);
  insert into public.payments (gym_id, branch_id, member_id, membership_id, amount_paise, method, reference, received_on, received_by, receipt_no, note)
  values (m.gym_id, m.branch_id, m.id, s.current_membership_id, p_amount_paise, p_method, nullif(trim(p_reference), ''), p_received_on,
          public.my_staff_id(m.gym_id), receipt, 'Balance')
  returning id into pid;
  left_paise := s.balance_paise - p_amount_paise;
  perform public.notify(m.user_id, m.gym_id, 'member', 'fees',
    'Payment received ₹' || public.fmt_rupees(p_amount_paise),
    'Receipt ' || receipt || case when left_paise > 0 then ' · balance ₹' || public.fmt_rupees(left_paise) else ' · fully paid' end,
    '/m/membership/');
  perform public.log_activity(m.gym_id, 'payment.collected', 'payment', pid,
    jsonb_build_object('receipt_no', receipt, 'amount_paise', p_amount_paise, 'method', p_method, 'plan', s.plan_name, 'balance', true));
  return jsonb_build_object('receipt_no', receipt, 'payment_id', pid, 'balance_paise', left_paise);
end $$;

-- What the Collect fee form needs for one member. Needs `collect` in the member's branch.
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
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise,
                 'duration_months', p.duration_months, 'sessions', p.sessions) order by p.kind, p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind in ('membership', 'pt')), '[]'),
    'addons', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'price_paise', p.price_paise) order by p.sort, p.price_paise)
               from public.plans p where p.gym_id = m.gym_id and p.active and p.kind = 'addon'), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'value', o.value, 'applies_to', to_jsonb(o.applies_to)) order by o.name)
               from public.offers o where o.gym_id = m.gym_id and o.active
                 and (o.starts_on is null or o.starts_on <= today) and (o.ends_on is null or o.ends_on >= today)), '[]'));
end $$;

-- One receipt, by payment id or receipt number. RLS decides who may read it (the member, or staff with collect/reports).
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
    'collected_by', (select t.name from public.staff_directory t where t.id = p.received_by));
end $$;

-- Today's payments in the caller's branch scope (RLS: collect or reports).
create or replace function public.portal_payments_today(p_branch uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym(); br uuid[] := public.portal_scope(p_branch); today date;
begin
  if g is null then raise exception 'not staff' using errcode = '42501'; end if;
  today := public.gym_today(g);
  return (with rows as (
      select p.*, mm.name as member_name, mm.member_no, t.name as by_name
      from public.payments p join public.members mm on mm.id = p.member_id
      left join public.staff_directory t on t.id = p.received_by
      where p.gym_id = g and p.branch_id = any(br) and p.received_on = today)
    select jsonb_build_object(
      'total_paise', coalesce((select sum(amount_paise) from rows where voided_at is null), 0),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'receipt_no', r.receipt_no, 'member', r.member_name, 'member_no', r.member_no,
                 'amount_paise', r.amount_paise, 'method', r.method, 'at', r.created_at, 'by', r.by_name, 'voided', r.voided_at is not null)
                 order by r.created_at desc) from rows r), '[]')));
end $$;
