-- Phase 8: a member's data on request — export (JSON) and forget (personal data removed, accounts kept).
begin;
select plan(21);

create function pg_temp.mid() returns uuid language sql as $$ select tests.member_id('IT-1001') $$;
create function pg_temp.pays() returns bigint language sql security definer as $$ select count(*) from payments where member_id = tests.member_id('IT-1001') $$;
grant execute on function pg_temp.pays() to authenticated;
select pg_temp.pays() as before_pays \gset
select (select user_id from members where member_no = 'IT-1001') as uid \gset

-- ---------- Who may ----------
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select public.member_export(pg_temp.mid()) $$, '42501', null, 'a manager cannot export');
select throws_ok($$ select public.member_forget(pg_temp.mid(), '2468') $$, '42501', null, 'a manager cannot delete');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.member_export(pg_temp.mid()) $$, '42501', null, 'the member cannot call it (the gym answers requests)');
select tests.reset_role();

-- ---------- Export ----------
select tests.as_user(tests.staff_uid('Anand'));
select is(public.member_export(pg_temp.mid())->'profile'->>'member_no', 'IT-1001', 'export has the profile');
select is(jsonb_array_length(public.member_export(pg_temp.mid())->'payments'), :before_pays::int, 'and every payment');
select ok(public.member_export(pg_temp.mid()) ?& array['memberships','checkins','workouts','body','diet','events','feedback'], 'and the rest of her history');
select ok(not (public.member_export(pg_temp.mid())->'profile' ? 'user_id'), 'no internal account ids');
select tests.reset_role();
select is((select count(*) from activity_log where action = 'member.export' and entity_id = pg_temp.mid()), 4::bigint, 'each export is logged (4 above)');

-- ---------- Forget ----------
-- Traces of her elsewhere: her own actions in the log, a lead and a code request about her, a staff inbox line, a sign-in try.
insert into activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details) values
  ((select gym_id from members where member_no = 'IT-1001'), :'uid', 'Aparna R. (member)', 'freeze.requested', 'member', pg_temp.mid(), '{}'),
  ((select gym_id from members where member_no = 'IT-1001'), tests.staff_uid('Anand'), 'Anand (owner)', 'lead.created', 'lead', gen_random_uuid(), '{"name":"Aparna R."}'),
  ((select gym_id from members where member_no = 'IT-1001'), tests.staff_uid('Anand'), 'Anand (owner)', 'code.request_approve', 'code_request', gen_random_uuid(), '{"phone":"+919446022871"}');
insert into notifications (gym_id, user_id, app, category, title, body) values
  ((select gym_id from members where member_no = 'IT-1001'), tests.staff_uid('Anand'), 'admin', 'approval', 'Freeze request · Aparna R.', 'Aparna R. (+919446022871) asked to freeze');
insert into signin_attempts (gym_id, phone, ip, ok, reason) values ((select gym_id from members where member_no = 'IT-1001'), '+919446022871', '1.2.3.4', false, 'wrong_code');
select tests.as_user(tests.staff_uid('Anand'));
select is(public.member_forget(pg_temp.mid(), '0000')->>'error', 'wrong_pin', 'owner PIN required');
select is(public.member_forget(pg_temp.mid(), '2468')->>'ok', 'true', 'owner deletes her personal data');
select tests.reset_role();

select is((select name || '|' || coalesce(email, '-') || '|' || coalesce(dob::text, '-') || '|' || cardinality(health_notes) || '|' || coalesce(emergency_contact, '-')
           from members where id = pg_temp.mid()), 'Deleted member|-|-|0|-', 'personal fields are gone');
select ok((select phone !~ '^\+91\d{10}$' from members where id = pg_temp.mid()), 'phone removed (a placeholder keeps the row unique)');
select is((select user_id from members where id = pg_temp.mid()), null, 'unlinked from her account');
select is((select count(*) from auth.users where id = :'uid'), 0::bigint, 'and the account itself is deleted');
select is((select count(*) from member_codes where member_id = pg_temp.mid()) + (select count(*) from member_devices where member_id = pg_temp.mid())
          + (select count(*) from body_metrics where member_id = pg_temp.mid()) + (select count(*) from workout_logs where member_id = pg_temp.mid()), 0::bigint,
          'codes, devices, body and workout logs deleted');
select is(pg_temp.pays(), :before_pays::bigint, 'payments and receipts are kept for the accounts');
select is((select count(*) from activity_log where action = 'member.forget' and entity_id = pg_temp.mid()), 1::bigint, 'the deletion is logged');
select ok((select not (details::text ~ 'Aparna') from activity_log where action = 'member.forget' and entity_id = pg_temp.mid()), 'the log does not keep her name');

select is((select count(*) from activity_log where gym_id = (select gym_id from members where member_no = 'IT-1001') and (actor_label || details::text) ~ '(Aparna R\.|9446022871)'), 0::bigint,
          'her name and phone are gone from the activity log');
select is((select count(*) from notifications where gym_id = (select gym_id from members where member_no = 'IT-1001') and (title || coalesce(body, '')) ~ '(Aparna R\.|9446022871)'), 0::bigint,
          'and from staff inboxes');
select is((select count(*) from signin_attempts where phone = '+919446022871'), 0::bigint, 'and from sign-in records');

select * from finish();
rollback;
