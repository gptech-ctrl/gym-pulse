-- Runs last. Supabase grants broad default privileges to anon/authenticated; RLS guards reads, functions guard writes.
-- Functions are deny-by-default: only the names below are callable by signed-in users, and internal helpers
-- (notify*, log_activity, next_number, do_check_in, …) are reachable only from inside other definer functions.
-- New user-facing RPCs must be added to the list.
-- Signed-in users read through RLS but never write tables directly: every write goes through a definer function
-- that checks permissions itself (security audit, December 2026).
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname = any (array[
      -- predicates used inside RLS policies, views and storage policies (they answer only about the caller)
      'can_read_diet_plan','can_read_member_logs','can_read_plan','can_read_workout_plan','can_see_member',
      'can_write_diet_plan','can_write_plan','can_write_workout_plan','gym_today','has_perm','has_perm_in_branch',
      'in_branch','is_desk_staff','is_my_member','is_owner','is_staff','member_branch','member_gym','my_gym_ids',
      'my_member_gym','my_member_id','my_staff_id','my_staff_role','path_gym','path_member','status_for',
      'normalize_phone','fy_label',
      -- user-facing RPCs (each checks permission inside)
      'get_gym_public','check_in_qr','collect_payment','create_member','decide_approval','desk_check_in',
      'issue_member_code','request_freeze','request_renewal','reset_member_devices','update_my_profile','void_payment',
      'update_my_staff_profile','update_staff','update_member','delete_member','my_password_changed',
      'my_app_session','my_branch_ids','my_staff_gym','portal_scope','portal_dashboard','portal_code_info','portal_members','portal_member','staff_freeze','portal_member_options','pay_balance','portal_collect_options','portal_receipt','portal_payments_today','can_give_codes','set_code_rules','code_request_handle','device_alert_reset','portal_codes','portal_approvals','portal_attendance','portal_checkin_qr','is_closed_day','portal_plans','upsert_plan','set_offer','portal_branches','upsert_branch','set_branch_active','portal_settings','update_gym_settings','upsert_holiday','delete_holiday','set_owner_pin','portal_users',
      'member_home','member_membership','member_plan','member_workout','save_sets','finish_workout','save_own_workout','exercise_library',
      'member_diet','tick_meal','set_water','save_own_diet','log_body','member_progress','member_lifts','member_inbox','mark_inbox_read',
      'member_events','apply_event','member_feedback','report_issue','rate_gym','member_profile','finish_onboarding','sign_out_my_device',
      'trainer_home','start_shift','end_shift','staff_checklist','tick_task','mark_called','pt_mark','trainer_members','trainer_member',
      'trainer_plans','trainer_exercises','trainer_plan_for','save_trainer_workout','save_trainer_diet','save_template','delete_template','trainer_events','upsert_event',
      'set_registration','trainer_profile','request_leave','staff_inbox','mark_staff_inbox_read','staff_issues','staff_report_issue','staff_fix_issue',
      'portal_leads','save_lead','move_lead','portal_retention','set_automations','assign_trainer','portal_announcements','save_announcement',
      'cancel_announcement','portal_feedback','assign_issue','fix_issue','reply_rating','portal_events','portal_checklists','save_checklist_task',
      'delete_checklist_task','checklist_stickers','portal_staff','portal_expenses','save_expense','delete_expense','report_collections','report_dues',
      'report_attendance','report_leads','report_trainers','portal_activity',
      'save_push_subscription','delete_push_subscription','member_export','member_forget',
      'set_id_format','set_person_id','portal_id_formats',
      'portal_member_pt','pt_free_slots','member_pt','pt_book','pt_request','pt_respond','pt_cancel','set_trainer_hours','my_trainer_hours','pt_adjust',
      'update_gst_settings','report_gst'
    ])
  loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.get_gym_public(text) to anon;
grant execute on function public.slug_available(text) to anon, authenticated;
-- Supabase Auth calls the password hook as supabase_auth_admin (the role exists on Supabase; the test shim creates it).
do $$ begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant execute on function public.hook_password_verification_attempt(jsonb) to supabase_auth_admin;
  end if;
end $$;
