-- §7.11 Row Level Security. Writes that change money, codes, status or another person's data have no
-- table policy: they go through security-definer RPCs (next migration), which check permissions and log.

-- ---------- extra helpers used only by policies ----------
create or replace function public.is_desk_staff(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_staff_role(g) in ('owner','manager','front_desk'), false)
$$;

create or replace function public.member_branch(m uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select branch_id from public.members where id = m $$;

create or replace function public.member_gym(m uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select gym_id from public.members where id = m $$;

-- Who may read a member's personal logs: the member, the assigned trainer, the owner.
create or replace function public.can_read_member_logs(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select m = public.my_member_id() or public.is_my_member(m) or public.is_owner(public.member_gym(m))
$$;

create or replace function public.can_read_plan(plan_gym uuid, plan_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (plan_member is not null and plan_member = public.my_member_id())
      or (plan_member is null and public.is_staff(plan_gym))
      or (plan_member is not null and public.can_see_member(plan_member))
      or public.is_owner(plan_gym)
$$;

create or replace function public.can_write_plan(plan_gym uuid, plan_member uuid, plan_author text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (plan_author = 'member' and plan_member is not null and plan_member = public.my_member_id())
      or (plan_author = 'trainer' and public.has_perm(plan_gym, 'workouts')
          and (plan_member is null or public.is_my_member(plan_member) or public.is_owner(plan_gym)))
$$;

create or replace function public.can_read_workout_plan(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_plans w where w.id = p and public.can_read_plan(w.gym_id, w.member_id))
$$;
create or replace function public.can_write_workout_plan(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_plans w where w.id = p and public.can_write_plan(w.gym_id, w.member_id, w.author))
$$;
create or replace function public.can_read_diet_plan(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.diet_plans d where d.id = p and public.can_read_plan(d.gym_id, d.member_id))
$$;
create or replace function public.can_write_diet_plan(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.diet_plans d where d.id = p and public.can_write_plan(d.gym_id, d.member_id, d.author))
$$;

-- ---------- gym & calendar ----------
create policy gyms_read on public.gyms for select to authenticated using (id in (select public.my_gym_ids()));
create policy gyms_owner_update on public.gyms for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));

create policy branches_read on public.branches for select to authenticated using (gym_id in (select public.my_gym_ids()));
create policy branches_write on public.branches for all to authenticated using (public.has_perm(gym_id, 'settings')) with check (public.has_perm(gym_id, 'settings'));

create policy holidays_read on public.holidays for select to authenticated using (gym_id in (select public.my_gym_ids()));
create policy holidays_write on public.holidays for all to authenticated using (public.has_perm(gym_id, 'settings')) with check (public.has_perm(gym_id, 'settings'));

-- ---------- people ----------
-- Full staff rows (pay, permissions) only for the person themself and for staff managers.
create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or public.has_perm(gym_id, 'staff'));
-- No update policies: staff rows change only through update_my_staff_profile / update_staff (column whitelists).

-- Directory everyone in the gym may read: no pay, no permissions; phone only for colleagues.
create view public.staff_directory as
  select s.id, s.gym_id, s.name, s.role, s.status, s.shift, s.photo_path,
         s.certifications, s.specialities, s.languages, s.bio, s.taking_clients,
         case when public.is_staff(s.gym_id) then s.phone end as phone,
         array(select sb.branch_id from public.staff_branches sb where sb.staff_id = s.id) as branch_ids
  from public.staff s
  where s.status = 'active' and s.gym_id in (select public.my_gym_ids());
grant select on public.staff_directory to authenticated;

create policy staff_branches_read on public.staff_branches for select to authenticated
  using (exists (select 1 from public.branches b where b.id = branch_id and public.is_staff(b.gym_id)));
-- Branch assignments change only through update_staff.

create policy members_read on public.members for select to authenticated
  using (user_id = (select auth.uid()) or public.can_see_member(id));
-- No update/delete policies: update_member, update_my_profile and delete_member (owner PIN) whitelist columns.

-- ---------- plans & money ----------
create policy plans_read on public.plans for select to authenticated using (gym_id in (select public.my_gym_ids()));
create policy plans_write on public.plans for all to authenticated using (public.has_perm(gym_id, 'settings')) with check (public.has_perm(gym_id, 'settings'));
create policy offers_read on public.offers for select to authenticated using (gym_id in (select public.my_gym_ids()));
create policy offers_write on public.offers for all to authenticated using (public.has_perm(gym_id, 'settings')) with check (public.has_perm(gym_id, 'settings'));

-- Amounts live here, so only the member and staff with collect/reports in the branch. Trainers get status from member_status_v.
create policy memberships_read on public.memberships for select to authenticated
  using (member_id = public.my_member_id()
         or public.has_perm_in_branch(public.member_branch(member_id), 'collect')
         or public.has_perm_in_branch(public.member_branch(member_id), 'reports'));

create policy payments_read on public.payments for select to authenticated
  using (member_id = public.my_member_id()
         or public.has_perm_in_branch(branch_id, 'collect')
         or public.has_perm_in_branch(branch_id, 'reports'));

-- counters, member_codes, signin_attempts: no policies → unreadable except via RPC / service role.

create policy devices_read on public.member_devices for select to authenticated
  using (member_id = public.my_member_id() or public.has_perm_in_branch(public.member_branch(member_id), 'codes'));

create policy code_requests_read on public.code_requests for select to authenticated using (public.has_perm(gym_id, 'codes'));
create policy code_requests_update on public.code_requests for update to authenticated
  using (public.has_perm(gym_id, 'codes')) with check (public.has_perm(gym_id, 'codes'));

-- ---------- attendance ----------
create policy checkins_read on public.checkins for select to authenticated
  using (member_id = public.my_member_id() or public.in_branch(branch_id));

create policy shifts_read on public.staff_shifts for select to authenticated
  using (staff_id in (select s.id from public.staff s where s.user_id = (select auth.uid()))
         or public.has_perm_in_branch(branch_id, 'staff'));

create policy approvals_read on public.approvals for select to authenticated
  using ((member_id is not null and member_id = public.my_member_id())
         or (staff_id is not null and staff_id = public.my_staff_id(gym_id))
         or (public.is_desk_staff(gym_id) and (branch_id is null or public.in_branch(branch_id))));

create policy pt_read on public.pt_sessions for select to authenticated
  using (member_id = public.my_member_id() or trainer_id = public.my_staff_id(gym_id) or public.can_see_member(member_id));
create policy pt_trainer_write on public.pt_sessions for all to authenticated
  using (trainer_id = public.my_staff_id(gym_id) or public.is_owner(gym_id))
  with check (trainer_id = public.my_staff_id(gym_id) or public.is_owner(gym_id));

-- ---------- growth & comms ----------
create policy leads_all on public.leads for all to authenticated
  using (public.has_perm(gym_id, 'leads') and (branch_id is null or public.in_branch(branch_id)))
  with check (public.has_perm(gym_id, 'leads') and (branch_id is null or public.in_branch(branch_id)));

create policy announcements_all on public.announcements for all to authenticated
  using (public.has_perm(gym_id, 'announce') and (branch_id is null or public.in_branch(branch_id)))
  with check (public.has_perm(gym_id, 'announce') and (branch_id is null or public.in_branch(branch_id)));

create policy notifications_own_read on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_own_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy issues_read on public.issues for select to authenticated
  using ((member_id is not null and member_id = public.my_member_id())
         or reported_by_staff = public.my_staff_id(gym_id)
         or (public.is_staff(gym_id) and (branch_id is null or public.in_branch(branch_id))));
create policy issues_member_insert on public.issues for insert to authenticated
  with check ((member_id = public.my_member_id() and gym_id = public.my_member_gym() and reported_by_staff is null and status = 'open')
              or (member_id is null and reported_by_staff = public.my_staff_id(gym_id) and status = 'open'));

create policy ratings_read on public.ratings for select to authenticated
  using (member_id = public.my_member_id() or public.is_desk_staff(gym_id));
create policy ratings_member_insert on public.ratings for insert to authenticated
  with check (member_id = public.my_member_id() and gym_id = public.my_member_gym() and reply is null);

create policy events_read on public.events for select to authenticated
  using (gym_id in (select public.my_gym_ids()) and (published or public.is_staff(gym_id)));
create policy events_write on public.events for all to authenticated
  using (public.has_perm(gym_id, 'events')) with check (public.has_perm(gym_id, 'events'));

create policy event_regs_read on public.event_registrations for select to authenticated
  using (member_id = public.my_member_id()
         or exists (select 1 from public.events e where e.id = event_id and public.has_perm(e.gym_id, 'events')));

-- ---------- operations ----------
create policy expenses_all on public.expenses for all to authenticated
  using (public.has_perm(gym_id, 'expenses') and (case when branch_id is null then public.is_owner(gym_id) else public.in_branch(branch_id) end))
  with check (public.has_perm(gym_id, 'expenses') and (case when branch_id is null then public.is_owner(gym_id) else public.in_branch(branch_id) end));

create policy tasks_read on public.checklist_tasks for select to authenticated using (public.in_branch(branch_id));
create policy tasks_write on public.checklist_tasks for all to authenticated
  using (public.is_owner(gym_id) or (public.my_staff_role(gym_id) = 'manager' and public.in_branch(branch_id)))
  with check (public.is_owner(gym_id) or (public.my_staff_role(gym_id) = 'manager' and public.in_branch(branch_id)));
create policy done_read on public.checklist_done for select to authenticated
  using (exists (select 1 from public.checklist_tasks t where t.id = task_id and public.in_branch(t.branch_id)));

create policy activity_read on public.activity_log for select to authenticated using (public.has_perm(gym_id, 'reports'));

-- ---------- workouts, diet, progress ----------
create policy exercises_read on public.exercises for select to authenticated
  using (gym_id is null or gym_id in (select public.my_gym_ids()));
create policy exercises_write on public.exercises for all to authenticated
  using (gym_id is not null and public.has_perm(gym_id, 'workouts')) with check (gym_id is not null and public.has_perm(gym_id, 'workouts'));

create policy wplans_read on public.workout_plans for select to authenticated using (public.can_read_plan(gym_id, member_id));
create policy wplans_write on public.workout_plans for all to authenticated
  using (public.can_write_plan(gym_id, member_id, author)) with check (public.can_write_plan(gym_id, member_id, author));
create policy wdays_read on public.workout_days for select to authenticated using (public.can_read_workout_plan(plan_id));
create policy wdays_write on public.workout_days for all to authenticated using (public.can_write_workout_plan(plan_id)) with check (public.can_write_workout_plan(plan_id));
create policy witems_read on public.workout_items for select to authenticated
  using (exists (select 1 from public.workout_days d where d.id = day_id and public.can_read_workout_plan(d.plan_id)));
create policy witems_write on public.workout_items for all to authenticated
  using (exists (select 1 from public.workout_days d where d.id = day_id and public.can_write_workout_plan(d.plan_id)))
  with check (exists (select 1 from public.workout_days d where d.id = day_id and public.can_write_workout_plan(d.plan_id)));

create policy dplans_read on public.diet_plans for select to authenticated using (public.can_read_plan(gym_id, member_id));
create policy dplans_write on public.diet_plans for all to authenticated
  using (public.can_write_plan(gym_id, member_id, author)) with check (public.can_write_plan(gym_id, member_id, author));
create policy dmeals_read on public.diet_meals for select to authenticated using (public.can_read_diet_plan(plan_id));
create policy dmeals_write on public.diet_meals for all to authenticated using (public.can_write_diet_plan(plan_id)) with check (public.can_write_diet_plan(plan_id));

-- Member's own logs: full CRUD for the member; read for assigned trainer and owner.
create policy wlogs_read on public.workout_logs for select to authenticated using (public.can_read_member_logs(member_id));
create policy wlogs_own on public.workout_logs for all to authenticated using (member_id = public.my_member_id()) with check (member_id = public.my_member_id());
create policy slogs_read on public.set_logs for select to authenticated
  using (exists (select 1 from public.workout_logs l where l.id = log_id and public.can_read_member_logs(l.member_id)));
create policy slogs_own on public.set_logs for all to authenticated
  using (exists (select 1 from public.workout_logs l where l.id = log_id and l.member_id = public.my_member_id()))
  with check (exists (select 1 from public.workout_logs l where l.id = log_id and l.member_id = public.my_member_id()));
create policy meal_read on public.meal_logs for select to authenticated using (public.can_read_member_logs(member_id));
create policy meal_own on public.meal_logs for all to authenticated using (member_id = public.my_member_id()) with check (member_id = public.my_member_id());
create policy water_read on public.water_logs for select to authenticated using (public.can_read_member_logs(member_id));
create policy water_own on public.water_logs for all to authenticated using (member_id = public.my_member_id()) with check (member_id = public.my_member_id());
create policy body_read on public.body_metrics for select to authenticated using (public.can_read_member_logs(member_id));
create policy body_own on public.body_metrics for all to authenticated using (member_id = public.my_member_id()) with check (member_id = public.my_member_id());
