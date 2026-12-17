-- Update 1.1 (T8): the app session carries the plan's features (menus hide what the plan doesn't include).
begin;
select plan(3);

select tests.as_user(tests.staff_uid('Anand'));
select ok(my_app_session('admin', 'irontemple') -> 'features' ? 'events', 'the gym admin''s session lists features');
reset role;
update gyms set feature_overrides = coalesce(feature_overrides, '{}') || '{"leads": false}' where slug = 'irontemple';
select tests.as_user(tests.staff_uid('Anand'));
select is(my_app_session('admin', 'irontemple') -> 'features' ->> 'leads', 'false', 'a switched-off feature shows as false');
reset role;
select tests.as_user(tests.member_uid('IT-1001'));
select ok(my_app_session('member', 'irontemple') ? 'features', 'members get it too');

select * from finish();
rollback;
