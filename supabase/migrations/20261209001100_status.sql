-- §7.4 Derived member status. Mirror: lib/status.ts computeStatus (tests share cases).
create or replace function public.status_for(today date, ends_on date, grace_days int, balance_paise int, frozen_from date, frozen_to date)
returns text language sql immutable set search_path = '' as $$
  select case
    when frozen_from is not null and today between frozen_from and coalesce(frozen_to, frozen_from) then 'frozen'
    when ends_on is null or today > ends_on + grace_days then 'inactive'
    when today > ends_on then 'in_grace'
    when balance_paise > 0 then 'fee_due'
    when ends_on - today <= 7 then 'expiring'
    else 'active'
  end
$$;

-- Current membership = latest-ending, not cancelled.
-- Definer view (bypasses RLS on memberships/payments) with its own row filter; balance only for the member
-- and staff with collect/reports, so trainers see status without amounts.
create or replace view public.member_status_v with (security_invoker = false) as
select
  m.id as member_id,
  m.gym_id,
  m.branch_id,
  cm.id as current_membership_id,
  p.name as plan_name,
  cm.ends_on,
  case when current_user not in ('anon', 'authenticated') or m.user_id = (select auth.uid()) or public.has_perm_in_branch(m.branch_id, 'collect') or public.has_perm_in_branch(m.branch_id, 'reports')
       then coalesce(cm.price_paise - cm.discount_paise - paid.total, 0)::int end as balance_paise,
  public.status_for(public.gym_today(m.gym_id), cm.ends_on, g.grace_days,
    coalesce(cm.price_paise - cm.discount_paise - paid.total, 0)::int,
    case when cm.state = 'frozen' then cm.frozen_from end,
    case when cm.state = 'frozen' then cm.frozen_to end) as status,
  (cm.ends_on - public.gym_today(m.gym_id)) as days_left,
  lv.last_visit_at,
  coalesce(v14.n, 0)::int as visits_14d
from public.members m
join public.gyms g on g.id = m.gym_id
left join lateral (
  select ms.* from public.memberships ms
  where ms.member_id = m.id and ms.state <> 'cancelled'
  order by ms.ends_on desc, ms.created_at desc limit 1
) cm on true
left join public.plans p on p.id = cm.plan_id
left join lateral (
  select coalesce(sum(pa.amount_paise), 0) as total from public.payments pa
  where pa.membership_id = cm.id and pa.voided_at is null
) paid on true
left join lateral (select max(c.at) as last_visit_at from public.checkins c where c.member_id = m.id) lv on true
left join lateral (select count(*) as n from public.checkins c where c.member_id = m.id and c.day > public.gym_today(m.gym_id) - 14) v14 on true
where current_user not in ('anon', 'authenticated') or m.user_id = (select auth.uid()) or public.can_see_member(m.id);

grant select on public.member_status_v to authenticated, service_role;
grant execute on function public.status_for(date, date, int, int, date, date) to authenticated, service_role;
