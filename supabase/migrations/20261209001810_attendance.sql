-- Owner portal: attendance (live list, 14-day counts) and the printable branch check-in QR.

create or replace function public.portal_attendance(p_branch uuid default null, p_day date default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare g uuid := public.my_staff_gym(); br uuid[] := public.portal_scope(p_branch); today date; d date;
begin
  if g is null or not public.has_perm(g, 'checkin') then raise exception 'forbidden' using errcode = '42501'; end if;
  today := public.gym_today(g);
  d := coalesce(p_day, today);
  if d > today then raise exception 'future day' using errcode = '22023'; end if;
  return jsonb_build_object(
    'day', d, 'today', today,
    'total', (select count(*) from public.checkins c where c.gym_id = g and c.day = d and c.branch_id = any(br)),
    'on_floor', case when d = today then (select count(*) from public.checkins c where c.gym_id = g and c.day = d and c.branch_id = any(br)
                                                  and c.at > now() - interval '90 minutes') end,
    'closed', public.is_closed_day(g, coalesce(p_branch, br[1]), d),
    'live', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'member_id', m.id, 'name', m.name, 'no', m.member_no, 'at', c.at,
                 'method', c.method, 'by', t.name, 'branch', b.name) order by c.at desc)
               from public.checkins c join public.members m on m.id = c.member_id join public.branches b on b.id = c.branch_id
               left join public.staff_directory t on t.id = c.by_staff
               where c.gym_id = g and c.day = d and c.branch_id = any(br)), '[]'),
    'days14', (select jsonb_agg(jsonb_build_object('d', x.d::date,
                 'n', (select count(*) from public.checkins c where c.gym_id = g and c.day = x.d::date and c.branch_id = any(br))) order by x.d)
               from generate_series(d - 13, d, interval '1 day') x(d)));
end $$;

-- Token for the printed QR at a branch's entrance. Staff with `checkin` or `settings` in that branch.
create or replace function public.portal_checkin_qr(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.branches;
begin
  select * into b from public.branches where id = p_branch and active;
  if b.id is null or not (public.has_perm_in_branch(b.id, 'checkin') or public.has_perm_in_branch(b.id, 'settings')) then perform public.forbid(); end if;
  return jsonb_build_object('branch', b.name, 'gym', (select g.name from public.gyms g where g.id = b.gym_id), 'token', b.checkin_token);
end $$;
