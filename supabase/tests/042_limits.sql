-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §2.5, §6): plan limits and feature switches, refused on the server.
begin;
select plan(10);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.br', (select branch_id::text from members where member_no = 'IT-1001'), false);
-- Put the demo gym (3 branches, 300+ members, leads) on Starter with no overrides.
update gym_subscriptions set plan_id = (select id from platform_plans where name = 'Starter') where gym_id = current_setting('t.g')::uuid;
update gyms set limit_overrides = '{}', feature_overrides = '{}' where id = current_setting('t.g')::uuid;

select is(gym_limit(current_setting('t.g')::uuid, 'members'), 300, 'Starter allows 300 members');
select is(gym_feature(current_setting('t.g')::uuid, 'leads'), false, 'Starter has no leads');

select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select create_member(jsonb_build_object('name', 'One Too Many', 'phone', '9847055502', 'branch_id', current_setting('t.br'))) $$,
  '22023', 'plan_limit:members:300', 'a member beyond the plan limit is refused');
select throws_ok($$ select upsert_branch('{"name":"Iron Temple Kaloor","area":"Kaloor","audience":"unisex","hours":"6–10"}') $$,
  '22023', 'plan_limit:branches:1', 'a branch beyond the plan limit is refused');
select throws_ok($$ select save_lead(jsonb_build_object('name', 'Meera', 'phone', '9876500001', 'branch_id', current_setting('t.br'))) $$,
  '22023', 'feature_off:leads', 'leads are off on Starter');
select is((my_gym_features('irontemple') ->> 'leads')::boolean, false, 'the apps are told leads are off');
select tests.reset_role();

-- A per-gym switch overrides the plan.
update gyms set feature_overrides = '{"leads":true}', limit_overrides = '{"members":5000}' where id = current_setting('t.g')::uuid;
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select save_lead(jsonb_build_object('name', 'Meera', 'phone', '9876500001', 'branch_id', current_setting('t.br'))) $$,
  'switching leads on for the gym lets it add leads');
select lives_ok($$ select create_member(jsonb_build_object('name', 'Now Fits', 'phone', '9847055503', 'branch_id', current_setting('t.br'))) $$,
  'a higher member limit for the gym lets it add members');
select tests.reset_role();

-- Pro: room to grow.
update gym_subscriptions set plan_id = (select id from platform_plans where name = 'Pro') where gym_id = current_setting('t.g')::uuid;
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select upsert_branch('{"name":"Iron Temple Kaloor","area":"Kaloor","audience":"unisex","hours":"6–10"}') $$, 'Pro allows another branch');
select is((my_gym_features('irontemple') ->> 'events')::boolean, true, 'Pro has events');
select tests.reset_role();

select * from finish();
rollback;
