-- Owner-portal reads. Security invoker: RLS applies, and each function narrows to the caller's branches
-- (branches_read lets staff see every branch of their gym, which is too wide for data pages).

-- The caller's working branches: owners → every active branch, others → their staff_branches.
create or replace function public.my_branch_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id order by b.name), '{}')
  from public.staff s join public.branches b on b.gym_id = s.gym_id and b.active
  where s.user_id = (select auth.uid()) and s.status = 'active'
    and (s.role = 'owner' or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = b.id))
$$;

create or replace function public.my_staff_gym() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.gym_id from public.staff s where s.user_id = (select auth.uid()) and s.status = 'active'
$$;

-- p_branch null → all of the caller's branches; a branch they don't work in → none.
create or replace function public.portal_scope(p_branch uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select case when p_branch is null then public.my_branch_ids()
              when p_branch = any(public.my_branch_ids()) then array[p_branch] else '{}'::uuid[] end
$$;

create or replace function public.portal_dashboard(p_branch uuid default null, p_period text default 'today') returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  g uuid := public.my_staff_gym();
  br uuid[] := public.portal_scope(p_branch);
  tz text; today date; since date; money boolean; hol text; off int[]; weekly boolean;
begin
  if g is null then raise exception 'not staff' using errcode = '42501'; end if;
  if p_period not in ('today', 'week', 'month') then raise exception 'period must be today, week or month' using errcode = '22023'; end if;
  select gy.timezone, gy.weekly_off into tz, off from public.gyms gy where gy.id = g;
  today := public.gym_today(g);
  since := case p_period when 'today' then today when 'week' then today - 6 else date_trunc('month', today)::date end;
  money := public.has_perm(g, 'reports');
  weekly := extract(dow from today)::int = any(coalesce(off, '{}'));
  select h.name into hol from public.holidays h
   where h.gym_id = g and h.day = today and not h.half_day and (h.branch_id is null or h.branch_id = any(br)) limit 1;

  return jsonb_build_object(
    'today', today, 'since', since,
    'closed', jsonb_build_object(
      'today', hol is not null or weekly,
      'reason', coalesce(hol, case when weekly then 'Weekly off' end)),
    'kpi', jsonb_build_object(
      'collected_paise', case when money then (select coalesce(sum(p.amount_paise), 0) from public.payments p
                          where p.branch_id = any(br) and p.voided_at is null and p.received_on between since and today) end,
      'checkins', (select count(*) from public.checkins c where c.branch_id = any(br) and c.day between since and today),
      -- No check-out is recorded: "on the floor" = checked in during the last 90 minutes.
      'on_floor', (select count(*) from public.checkins c where c.branch_id = any(br) and c.day = today and c.at > now() - interval '90 minutes'),
      'fees_due_paise', case when money then (select coalesce(sum(s.balance_paise), 0) from public.member_status_v s
                         where s.branch_id = any(br) and s.balance_paise > 0 and s.status <> 'inactive') end),
    'branches', case when p_branch is null and cardinality(br) > 1 then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.name,
        'collected_paise', case when money then (select coalesce(sum(p.amount_paise), 0) from public.payments p
                            where p.branch_id = b.id and p.voided_at is null and p.received_on between since and today) end,
        'checkins', (select count(*) from public.checkins c where c.branch_id = b.id and c.day between since and today),
        'active', (select count(*) from public.member_status_v s where s.branch_id = b.id and s.status not in ('inactive', 'frozen')))
        order by b.name), '[]') from public.branches b where b.id = any(br)) else '[]'::jsonb end,
    'by_plan', case when money then (
      select coalesce(jsonb_agg(jsonb_build_object('label', x.label, 'paise', x.paise) order by x.paise desc), '[]') from (
        select coalesce(pl.name, 'Other') as label, sum(p.amount_paise) as paise
        from public.payments p left join public.memberships ms on ms.id = p.membership_id left join public.plans pl on pl.id = ms.plan_id
        where p.branch_id = any(br) and p.voided_at is null and p.received_on between since and today group by 1) x) end,
    'by_method', case when money then (
      select coalesce(jsonb_agg(jsonb_build_object('label', x.method, 'paise', x.paise) order by x.paise desc), '[]') from (
        select p.method::text as method, sum(p.amount_paise) as paise from public.payments p
        where p.branch_id = any(br) and p.voided_at is null and p.received_on between since and today group by 1) x) end,
    'by_hour', (select coalesce(jsonb_agg(jsonb_build_object('h', x.h, 'n', x.n) order by x.h), '[]') from (
        select extract(hour from c.at at time zone tz)::int as h, count(*) as n from public.checkins c
        where c.branch_id = any(br) and c.day between since and today group by 1) x),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'name', coalesce(m.name, st.name), 'created_at', a.created_at)
                    order by a.created_at desc), '[]') from (
        select * from public.approvals a where a.gym_id = g and a.status = 'open' and (a.branch_id is null or a.branch_id = any(br))
        order by a.created_at desc limit 5) a
        left join public.members m on m.id = a.member_id left join public.staff st on st.id = a.staff_id),
    'approvals_open', (select count(*) from public.approvals a where a.gym_id = g and a.status = 'open' and (a.branch_id is null or a.branch_id = any(br))),
    'tasks', jsonb_build_object(
      'total', (select count(*) from public.checklist_tasks t where t.branch_id = any(br) and t.active),
      'done', (select count(*) from public.checklist_done d join public.checklist_tasks t on t.id = d.task_id where t.branch_id = any(br) and t.active and d.day = today)),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'who', l.actor_label, 'text', l.action) order by l.at desc), '[]') from (
        select * from public.activity_log l where l.gym_id = g order by l.at desc limit 8) l));
end $$;
