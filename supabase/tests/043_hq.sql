-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2, §6): HQ functions, permissions per role, billing jobs, audit totals.
begin;
select plan(41);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
create function pg_temp.audit(a text) returns int language sql as $$ select count(*)::int from platform_audit where action = a $$;

-- ---------- Permissions per role (§2.7): UI greys out, the server refuses ----------
select tests.as_hq('help@gympulse.app', 'support');
select throws_ok($$ select hq_set_gym_status(current_setting('t.g')::uuid, 'disabled', 'Gym asked to pause') $$, '42501', 'hq_denied', 'support cannot disable a gym');
select throws_ok($$ select hq_change_plan(current_setting('t.g')::uuid, (select id from platform_plans where name = 'Starter'), 'monthly') $$, '42501', 'hq_denied', 'support cannot change plans');
select throws_ok($$ select hq_save_plan('{"name":"X","monthly_paise":1,"yearly_paise":1,"max_branches":1,"max_members":1,"max_staff":1}') $$, '42501', 'hq_denied', 'support cannot add plans');
select lives_ok($$ select hq_send_announcement('Maintenance tonight', 'Down 1–2 am', 'all') $$, 'support can send announcements');
select tests.reset_role();
select tests.as_hq('money@gympulse.app', 'billing');
select throws_ok($$ select hq_send_announcement('Hi', 'x', 'all') $$, '42501', 'hq_denied', 'billing cannot send announcements');
select throws_ok($$ select hq_start_support(current_setting('t.g')::uuid) $$, '42501', 'hq_denied', 'billing cannot view as support');
select lives_ok($$ select hq_subscriptions() $$, 'billing reads subscriptions');
select tests.reset_role();
select tests.as_hq('look@gympulse.app', 'read_only');
select lives_ok($$ select hq_gyms(null, null) $$, 'read only sees gyms');
select lives_ok($$ select hq_audit_monthly(date_trunc('month', current_date)::date, null, null) $$, 'read only sees the audit report');
select throws_ok($$ select hq_set_note(current_setting('t.g')::uuid, 'x') $$, '42501', 'hq_denied', 'read only cannot write notes');
select throws_ok($$ select hq_admins_list() $$, '42501', 'hq_denied', 'read only cannot manage admins');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select hq_gyms(null, null) $$, '42501', 'hq_denied', 'a gym admin is not HQ');
select tests.reset_role();

-- ---------- Plans (§2.5 Plans tab) ----------
select tests.as_hq('boss@gympulse.app');
create temp table p_new as select hq_save_plan('{"name":"Studio","monthly_paise":149900,"yearly_paise":1499000,"max_branches":1,"max_members":500,"max_staff":8,"features":{"events":true},"trial_days":7,"on_sale":true}') ->> 'id' as id;
select ok((select count(*) from gym_plans_on_sale() p where p ->> 'name' = 'Studio') = 1, 'a new plan on sale is offered to gyms');
select throws_ok($$ select hq_save_plan('{"name":"studio","monthly_paise":1,"yearly_paise":1,"max_branches":1,"max_members":1,"max_staff":1}') $$, '22023', 'plan_name_taken', 'plan names are unique, ignoring case');
select throws_ok($$ select hq_save_plan('{"name":"Zero","monthly_paise":0,"yearly_paise":1,"max_branches":1,"max_members":1,"max_staff":1}') $$, '22023', 'bad_plan', 'prices must be above zero');
select lives_ok(format($$ select hq_set_plan_on_sale(%L, false) $$, (select id from p_new)), 'hide a plan from sale');
select ok((select count(*) from gym_plans_on_sale() p where p ->> 'name' = 'Studio') = 0, 'a hidden plan is not offered');
select lives_ok(format($$ select hq_delete_plan(%L) $$, (select id from p_new)), 'an unused plan can be deleted');
-- Editing the price of a plan a gym is on doesn't change what it pays until renewal.
create temp table before_price as select price_paise from gym_subscriptions where gym_id = current_setting('t.g')::uuid;
select lives_ok($$ select hq_save_plan((select to_jsonb(p) || '{"yearly_paise":5999000}' from platform_plans p where name = 'Pro')) $$, 'edit Pro''s yearly price');
select is((select price_paise from gym_subscriptions where gym_id = current_setting('t.g')::uuid), (select price_paise from before_price), 'existing gyms keep their locked price');
select throws_ok($$ select hq_delete_plan((select id from platform_plans where name = 'Pro')) $$, '22023', 'plan_in_use', 'a plan a gym has used cannot be deleted');
select ok(pg_temp.audit('plan.added') = 1 and pg_temp.audit('plan.hidden') = 1 and pg_temp.audit('plan.deleted') = 1 and pg_temp.audit('price.changed') = 1, 'plan changes are audited');
select tests.reset_role();

-- ---------- Billing jobs (§2.4, §6): overdue → read-only on day 7 → disabled on day 15 ----------
update platform_settings set enforce_dry_run = false;
update gym_subscriptions set next_invoice_on = current_date, paid_till = current_date - 1 where gym_id = current_setting('t.g')::uuid;
select is((hq_raise_invoices(current_date) ->> 'raised')::int, 1, 'an invoice is raised on the due date');
select is((hq_raise_invoices(current_date) ->> 'raised')::int, 0, 'running the job twice raises nothing more');
select is((select pi.amount_paise from platform_invoices pi where pi.gym_id = current_setting('t.g')::uuid), 5999000, 'renewal takes the plan''s new price');
select hq_enforce_overdue(current_date + 1);
select is((select status_v2::text from gyms where id = current_setting('t.g')::uuid), 'overdue', 'unpaid the day after: overdue');
select hq_enforce_overdue(current_date + 7);
select is((select status_v2::text from gyms where id = current_setting('t.g')::uuid), 'read_only', 'day 7: read-only');
select hq_enforce_overdue(current_date + 15);
select is((select status_v2::text from gyms where id = current_setting('t.g')::uuid), 'disabled', 'day 15: disabled');
select ok((select bool_and(actor_role = 'System') from platform_audit where action in ('gym.overdue', 'gym.read_only', 'gym.disabled')), 'the job writes its changes as System');

-- Recording a payment brings a disabled gym back.
select tests.as_hq('money@gympulse.app', 'billing');
select lives_ok($$ select hq_record_payment(current_setting('t.g')::uuid, 5999000, 'upi', 'UTR778899', current_date) $$, 'record a payment');
select tests.reset_role();
select is((select status_v2::text from gyms where id = current_setting('t.g')::uuid), 'active', 'the gym is active again');
select is((select status from platform_invoices where gym_id = current_setting('t.g')::uuid), 'paid', 'the invoice is paid');
select is((select count(*)::int from platform_audit where action in ('payment.recorded', 'gym.enabled') and at > now() - interval '1 minute' and actor_role = 'billing'), 2,
  'payment and re-enable are two audit rows');
select is((select paid_till from gym_subscriptions where gym_id = current_setting('t.g')::uuid), current_date + 364, 'paid till moves a year on');
select tests.as_hq('money@gympulse.app', 'billing');
select throws_ok($$ select hq_record_payment(current_setting('t.g')::uuid, 5999000, 'upi', 'UTR778899', current_date) $$, '22023', 'duplicate_payment', 'the same reference cannot be recorded twice');
select tests.reset_role();

-- Dry run only logs.
update platform_settings set enforce_dry_run = true;
update gyms set status_v2 = 'overdue' where id = current_setting('t.g')::uuid;
insert into platform_invoices (invoice_no, gym_id, issued_on, due_on, amount_paise, status, period_from) values ('T/1', current_setting('t.g')::uuid, current_date - 20, current_date - 20, 100, 'overdue', current_date - 20);
select hq_enforce_overdue(current_date);
select is((select status_v2::text from gyms where id = current_setting('t.g')::uuid), 'overdue', 'dry run changes nothing');
select ok(pg_temp.audit('would.disable') >= 1, 'dry run logs what it would do');

-- ---------- Support view ----------
select tests.as_hq('help@gympulse.app', 'support');
select is((hq_start_support(current_setting('t.g')::uuid) ->> 'slug'), 'irontemple', 'support view starts');
select tests.reset_role();
select ok(pg_temp.audit('support.view_started') = 1, 'support view is audited');

-- ---------- Audit totals ----------
select tests.as_hq('look@gympulse.app', 'read_only');
select is((select jsonb_array_length(hq_audit_monthly(date_trunc('month', current_date)::date, null, null) -> 'rows')),
          (select count(*)::int from platform_audit where at >= date_trunc('month', now())), 'monthly report lists every entry of the month');
select is((select sum((x ->> 'count')::int)::int from jsonb_array_elements(hq_audit_yearly(extract(year from current_date)::int) -> 'by_month') x),
          (select count(*)::int from platform_audit where extract(year from at) = extract(year from current_date)), 'yearly totals equal the entries');
select tests.reset_role();

select * from finish();
rollback;
