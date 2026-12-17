-- Phase 8, updated in Phase 9 (no trial): paused and pending gyms (BUILD-SPEC §4: paused page for members, billing page for the owner).
begin;
select plan(12);

create function pg_temp.gym() returns uuid language sql as $$ select id from gyms where slug = 'irontemple' $$;

select is(public.gym_access(pg_temp.gym()), 'ok', 'active: ok');
select tests.as_user(tests.member_uid('IT-1001'));
select is(public.my_app_session('member', 'irontemple')->>'paused', 'false', 'member session: not paused');
select tests.reset_role();
select tests.as_anon();
select is(public.get_gym_public('irontemple')->>'access', 'ok', 'get_gym_public tells the apps');
select tests.reset_role();

update gyms set status = 'paused' where slug = 'irontemple';
select is(public.gym_access(pg_temp.gym()), 'paused', 'paused by GymPulse: paused');
select tests.as_user(tests.member_uid('IT-1001'));
select is(public.my_app_session('member', 'irontemple')->>'paused', 'true', 'member session: paused, live');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select is(public.my_app_session('admin', 'irontemple')->>'paused', 'true', 'owner session: paused, live');
select tests.reset_role();
select tests.as_anon();
select is(public.get_gym_public('irontemple')->>'access', 'paused', 'and the cached gym info');
select tests.reset_role();

-- Sign-in checks used by the Edge Functions (service role).
select tests.as_service();
select is(public.auth_staff_access((select id from staff where name = 'Anand')), null, 'the owner may still sign in (to reach billing)');
select is(public.auth_staff_access((select id from staff where name = 'Neethu S.')), 'paused', 'other staff may not');
select is(public.auth_gym_access('irontemple'), 'paused', 'member sign-in is told');
select tests.reset_role();

-- Update 1.1: the old 'pending' is a free trial now, and trials are open to everyone.
update gyms set status = 'pending' where slug = 'irontemple';
select tests.as_user(tests.member_uid('IT-1001'));
select is(public.my_app_session('member', 'irontemple')->>'gym_status', 'trial', 'member session: on trial, live');
select tests.reset_role();
select tests.as_service();
select is(public.auth_gym_access('irontemple'), 'ok', 'members of a trial gym may sign in');
select tests.reset_role();

select * from finish();
rollback;
