begin;
select plan(8);

select tables_are('public', array[
  'gyms','branches','holidays','staff','staff_branches','members',
  'plans','offers','memberships','payments','counters',
  'member_codes','member_devices','code_requests','signin_attempts',
  'checkins','staff_shifts','approvals','pt_sessions',
  'leads','announcements','notifications','owner_pin_failures','member_calls','push_subscriptions','automation_sent', 'push_queue','issues','ratings','events','event_registrations',
  'expenses','checklist_tasks','checklist_done','activity_log',
  'exercises','workout_plans','workout_days','workout_items','workout_logs','set_logs',
  'diet_plans','diet_meals','meal_logs','water_logs','body_metrics','id_formats','trainer_hours','issued_ids',
  -- update 1.1 (SUPER-ADMIN-AND-REPORTS §3)
  'platform_plans','gym_subscriptions','gym_plan_history','platform_invoices','platform_payments','hq_admins','hq_sessions',
  'hq_support_sessions','platform_audit','support_tickets','support_messages','hq_announcements','hq_announcement_dismissals',
  'platform_settings','platform_metrics_daily','report_schedules',
  -- home page (UPDATE-PLAN §I)
  'site_enquiries'
], 'every §7 table exists and nothing else');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'RLS is enabled on every public table');

select is(
  (select count(*)::int from (
    select c.conrelid, c.conkey from pg_constraint c join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey)
  ) x), 0, 'every foreign key has an index starting with its columns');

select enum_has_labels('public', 'staff_role', array['owner','manager','front_desk','trainer','housekeeping'], 'staff roles');
select has_index('public', 'member_codes', 'one_live_code', 'one live code per member');
select has_column('public', 'set_logs', 'client_id', 'outbox idempotency key on set_logs');
select col_is_unique('public', 'checkins', array['member_id','day'], 'one check-in per member per day');
select is((select count(*)::int from information_schema.table_privileges where grantee = 'anon' and table_schema = 'public' and privilege_type in ('INSERT','UPDATE','DELETE')), 0, 'anon has no write grants');

select * from finish();
rollback;
