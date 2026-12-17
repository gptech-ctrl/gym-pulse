-- Update 1.1 (T8): the app session also carries the gym's plan features, so menus hide what the plan doesn't include.
-- The caller's live session for an app: adds the gym's status, read-only flag, subscription dates and support view.
create or replace function public.my_app_session(p_app text, p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid; gy public.gyms; sub public.gym_subscriptions; m public.members; s public.staff; all_perms text[] := array[
  'members','collect','codes','checkin','workouts','checklists','leads','announce','events','reports','expenses','staff','settings'];
  my_branches uuid[]; status_part jsonb;
begin
  select * into gy from public.gyms where slug = lower(p_slug);
  g := gy.id;
  if g is null or auth.uid() is null then return null; end if;
  select * into sub from public.gym_subscriptions where gym_id = g;
  status_part := jsonb_build_object(
    'paused', gy.status_v2 = 'disabled', 'pending', false,
    'gym_status', gy.status_v2, 'read_only', not public.gym_is_writable(g),
    'trial_ends_on', sub.trial_ends_on, 'paid_till', sub.paid_till, 'next_invoice_on', sub.next_invoice_on,
    'support_phone', (select ps.support_phone from public.platform_settings ps where ps.id = 1),
    'features', public.gym_features(g));

  if p_app = 'member' then
    select * into m from public.members where gym_id = g and user_id = auth.uid();
    if m.id is null then return null; end if;
    return jsonb_build_object('kind', 'member', 'member_id', m.id, 'name', m.name, 'first_time', m.onboarded_at is null) || status_part;
  end if;

  -- GymPulse support viewing this gym: reads like the gym admin.
  if p_app = 'admin' and public.support_gym() = g then
    return jsonb_build_object(
      'kind', 'staff', 'staff_id', null, 'name', 'GymPulse support', 'role', 'owner', 'must_change_password', false,
      'perms', to_jsonb(all_perms), 'support', true,
      'support_expires_at', (select max(ss.expires_at) from public.hq_support_sessions ss where ss.admin_id = auth.uid() and ss.gym_id = g and ss.ended_at is null),
      'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                            from public.branches b where b.gym_id = g and b.active), '[]'),
      'counts', jsonb_build_object('approvals', 0, 'feedback', 0)) || status_part || jsonb_build_object('read_only', true);
  end if;

  select * into s from public.staff where gym_id = g and user_id = auth.uid();
  if s.id is null or s.status = 'disabled' then return null; end if;
  my_branches := case when s.role = 'owner'
    then array(select id from public.branches where gym_id = g and active order by name)
    else array(select sb.branch_id from public.staff_branches sb join public.branches b on b.id = sb.branch_id
               where sb.staff_id = s.id and b.active order by b.name) end;
  return jsonb_build_object(
    'kind', 'staff', 'staff_id', s.id, 'name', s.name, 'role', s.role, 'must_change_password', s.must_change_password,
    'perms', to_jsonb(case when s.role = 'owner' then all_perms else s.permissions end),
    'support', false,
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                          from public.branches b where b.id = any(my_branches)), '[]'),
    'counts', jsonb_build_object(
      'approvals', (select count(*) from public.approvals a where a.gym_id = g and a.status = 'open'
                    and (s.role = 'owner' or a.branch_id is null or a.branch_id = any(my_branches))),
      'feedback', (select count(*) from public.issues i where i.gym_id = g and i.status = 'open'
                   and (s.role = 'owner' or i.branch_id is null or i.branch_id = any(my_branches))))) || status_part;
end $$;


revoke execute on function public.my_app_session(text, text) from public, anon;
grant execute on function public.my_app_session(text, text) to authenticated;
