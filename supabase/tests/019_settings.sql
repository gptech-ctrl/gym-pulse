-- Settings: gym, holidays, owner PIN, users, log.
begin;
select plan(15);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
update public.gyms set weekly_off = '{}';
delete from public.holidays;

select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok($$ select public.update_gym_settings('{"tagline":"x"}') $$, '42501', null, 'front desk cannot change gym settings');
select throws_ok($$ select public.portal_users('staff') $$, '42501', null, 'front desk cannot list staff accounts');

select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok($$ select public.set_owner_pin('0000', '1357') $$, '28P01', null, 'wrong old PIN refused');
select throws_ok($$ select public.set_owner_pin('2468', '12') $$, '22023', null, 'PIN must be 4 digits');
select lives_ok($$ select public.set_owner_pin('2468', '1357') $$, 'owner changes the PIN');
select tests.reset_role();
select is(public.check_owner_pin((select id from public.gyms where slug = 'irontemple'), '1357'), 'ok', 'new PIN works');
select tests.as_user(tests.staff_uid('Anand'));

select throws_ok($$ select public.update_gym_settings('{"member_color":"red"}') $$, '22023', null, 'colour must be #rrggbb');
select throws_ok($$ select public.update_gym_settings('{"weekly_off":[7]}') $$, '22023', null, 'weekly off days are 0–6');
select lives_ok($$ select public.update_gym_settings('{"member_color":"#12ab3C","tagline":"Lift more","grace_days":5,"rules":{"signout_after_shift":true}}') $$, 'owner saves gym settings');

select lives_ok($$ select public.upsert_holiday(jsonb_build_object('day', public.gym_today(public.my_staff_gym()) + 1, 'name', 'Onam eve', 'half_day', true)) $$, 'half-day holiday added');
select lives_ok($$ select public.upsert_holiday(jsonb_build_object('day', public.gym_today(public.my_staff_gym()) + 2, 'name', 'Onam')) $$, 'full-day holiday added');
insert into d values ('s', public.portal_settings());
select ok((select v->'gym'->>'member_color' = '#12ab3C' and v->'gym'->>'tagline' = 'Lift more' and (v->'gym'->'rules'->>'signout_after_shift')::boolean
                  and (v->'gym'->>'pin_set')::boolean and not (v->'gym' ? 'owner_pin_hash') from d where k = 's'), 'settings saved; PIN hash never returned');
select ok((select count(*) = 2 from d, jsonb_array_elements(v->'holidays') x where k = 's'), 'both holidays listed');
select tests.reset_role();
select ok((select not public.is_closed_day(g.id, '20000000-0000-0000-0000-000000000001', public.gym_today(g.id) + 1)
          and public.is_closed_day(g.id, '20000000-0000-0000-0000-000000000001', public.gym_today(g.id) + 2) from public.gyms g where g.slug = 'irontemple'),
          'a half day stays open; a full day is closed');

select tests.as_user(tests.staff_uid('Anand'));
insert into d values ('u', public.portal_users('staff'));
select ok((select count(*) >= 6 and bool_and(x ? 'role' and x ? 'status' and x ? 'sign_in') and not bool_or(x::text like '%$2%') from d, jsonb_array_elements(v->'rows') x where k = 'u'),
          'staff accounts listed without secrets');

select * from finish();
rollback;
