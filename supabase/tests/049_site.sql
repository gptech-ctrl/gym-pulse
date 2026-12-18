-- Home page: public plans and contact details, website enquiries, and the plan picked when a gym registers.
begin;
select plan(18);

-- ---------- site_info: anyone can read the plans on sale and the contact details ----------
update platform_plans set on_sale = false where name = 'Pro';
update platform_settings set support_phone = '+919876543210', support_email = 'hello@example.in' where id = 1;
select tests.as_anon();
select is((select jsonb_array_length(public.site_info() -> 'plans')), 2, 'signed out: only plans on sale are listed');
select is((public.site_info() -> 'plans' -> 0 ->> 'name'), 'Starter', 'plans come in their sale order');
select ok((public.site_info() -> 'plans' -> 0) ? 'monthly_paise' and (public.site_info() -> 'plans' -> 0) ? 'max_members', 'each plan has prices and limits');
select is((public.site_info() ->> 'trial_days')::int, 14, 'trial length comes from the platform settings');
select is((public.site_info() ->> 'support_phone'), '+919876543210', 'support phone comes from the platform settings');
select is((public.site_info() ->> 'allow_signups')::boolean, true, 'sign-ups open');
select tests.reset_role();
update platform_plans set on_sale = true where name = 'Pro';

-- ---------- site_enquire: a visitor sends a message ----------
select tests.as_anon();
select lives_ok($$ select public.site_enquire('{"name":"Ravi K","phone":"9876543210","email":"ravi@example.in","gym":"Flex Zone","message":"Need a demo","via":"whatsapp"}') $$,
  'a visitor can send a message');
select throws_ok($$ select public.site_enquire('{"name":"R","phone":"12","message":""}') $$, '22023', null, 'a message without name, mobile and text is refused');
select throws_ok($$ select public.site_enquire('{"name":"Ravi K","phone":"9876543210","message":"hi","via":"pigeon"}') $$, '22023', null, 'an unknown reply channel is refused');
select lives_ok($$ select public.site_enquire('{"name":"Bot","phone":"9876543211","message":"spam","website":"http://spam"}') $$,
  'a bot filling the hidden field gets no error...');
select throws_ok($$ insert into site_enquiries (name, phone, message) values ('x', '9876543210', 'y') $$, '42501', null, 'visitors cannot write the table directly');
select tests.reset_role();
select is((select count(*)::int from site_enquiries where name = 'Bot'), 0, '...and nothing is saved');
select is((select phone from site_enquiries where name = 'Ravi K'), '+919876543210', 'the mobile is saved in full form');

-- the same mobile can't flood the list
select tests.as_anon();
select public.site_enquire('{"name":"Ravi K","phone":"9876543210","message":"again"}');
select public.site_enquire('{"name":"Ravi K","phone":"9876543210","message":"again"}');
select throws_ok($$ select public.site_enquire('{"name":"Ravi K","phone":"9876543210","message":"again"}') $$, 'P0001', 'rate_limited', 'a fourth message from one mobile in a day is refused');
select tests.reset_role();

-- ---------- HQ sees them as Website enquiries; only those with support access ----------
select set_config('t.enq', (select id::text from site_enquiries where message = 'Need a demo'), false);
select tests.as_hq('help@gympulse.app', 'support');
select is((select jsonb_array_length(public.hq_enquiries('new'))), 3, 'support sees the new enquiries');
select lives_ok($$ select public.hq_set_enquiry_status(current_setting('t.enq')::uuid, 'done') $$, 'support can mark one done');
select tests.reset_role();
select tests.as_hq('money@gympulse.app', 'billing');
select throws_ok($$ select public.hq_enquiries('all') $$, '42501', null, 'billing cannot read enquiries');
select tests.reset_role();

-- ---------- Register: the plan and cycle picked on the home page ----------
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
values ('90000000-0000-0000-0000-000000000049', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'asha@example.in', now());
select tests.as_service();
select public.auth_register_gym(jsonb_build_object('gym_name', 'Flex Zone', 'slug', 'flexzone', 'city', 'Kochi', 'owner_name', 'Asha', 'phone', '9123456780',
  'email', 'asha@example.in', 'plan_id', (select id from platform_plans where name = 'Starter'), 'cycle', 'monthly'),
  '90000000-0000-0000-0000-000000000049');
select tests.reset_role();
select is((select p.name || ' ' || s.cycle || ' ' || s.price_paise from gym_subscriptions s join platform_plans p on p.id = s.plan_id join gyms g on g.id = s.gym_id where g.slug = 'flexzone'),
  'Starter monthly 99900', 'the new gym is on the plan and cycle it picked, at that price');

select * from finish();
rollback;
