-- Phase 6 RPCs: permissions and branch scope per page, announcement audiences, lead conversion, sticker tokens, jobs dedupe.
begin;
select plan(66);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
insert into d select 'itf', to_jsonb(id) from branches where name = 'Iron Temple Fitness';
insert into d select 'ladies', to_jsonb(id) from branches where name = 'Iron Temple Ladies';
insert into d select 'ph', to_jsonb(id) from branches where name = 'PowerHouse Gym';
insert into d select 'gym', to_jsonb(gym_id) from branches where name = 'Iron Temple Fitness';
insert into d select 'manoj', to_jsonb(id) from staff where name = 'Manoj';
insert into d select 'vishnu', to_jsonb(id) from staff where name = 'Vishnu M.';
insert into d select 'treadmill', to_jsonb(id) from issues where text = 'Treadmill 3 belt slipping';
insert into d select 'rating', to_jsonb((select r.id from ratings r join members m on m.id = r.member_id where m.branch_id = (select id from branches where name = 'Iron Temple Fitness') limit 1));
insert into d select 'kiran', to_jsonb(tests.member_id('IT-1044'));
create function pg_temp.v(key text) returns text language sql as $$ select v #>> '{}' from d where k = key $$;
grant execute on function pg_temp.v(text) to authenticated;
create function pg_temp.inbox(no text, t text) returns bigint language sql security definer as $$
  select count(*) from notifications n where n.user_id = tests.member_uid(no) and n.title like t $$;
grant execute on function pg_temp.inbox(text, text) to authenticated;

-- ---------- Who may open which page ----------
select tests.as_user(tests.staff_uid('Neethu S.'));  -- trainer: members, events; no leads/announce/staff/expenses/reports
select throws_ok($$ select public.portal_leads(null) $$, '42501', null, 'trainer without leads cannot read leads');
select throws_ok($$ select public.portal_announcements(null) $$, '42501', null, 'trainer cannot read announcements');
select throws_ok($$ select public.portal_staff() $$, '42501', null, 'trainer cannot read staff & roles');
select throws_ok($$ select public.portal_expenses(null, null) $$, '42501', null, 'trainer cannot read expenses');
select throws_ok($$ select public.report_collections(null, current_date - 30, current_date) $$, '42501', null, 'trainer cannot read reports');
select throws_ok($$ select public.portal_activity() $$, '42501', null, 'trainer cannot read the activity log');
select throws_ok($$ select public.set_automations('{"review":true}') $$, '42501', null, 'trainer cannot change automations');
select tests.reset_role();
select tests.as_user(tests.member_uid('IT-1001'));
select throws_ok($$ select public.portal_feedback(null) $$, '42501', null, 'a member cannot read feedback admin');

-- ---------- Leads (Reshma: front desk, leads, Iron Temple Fitness only) ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Reshma K.'));
select throws_ok(format($$ select public.save_lead(jsonb_build_object('name', 'Meera', 'phone', '9876500001', 'branch_id', %L)) $$, pg_temp.v('ladies')), '42501', null, 'cannot add a lead to another branch');
select throws_ok(format($$ select public.save_lead(jsonb_build_object('name', 'Meera', 'phone', '12', 'branch_id', %L)) $$, pg_temp.v('itf')), '22023', 'phone_required', 'lead needs a valid phone');
insert into d select 'lead', to_jsonb(public.save_lead(jsonb_build_object('name', 'Meera Pillai', 'phone', '9876500001', 'source', 'Instagram', 'temperature', 'hot', 'branch_id', pg_temp.v('itf'))));
select ok((select bool_or(x->>'id' = pg_temp.v('lead') and x->>'stage' = 'new' and x->>'temperature' = 'hot') from jsonb_array_elements(public.portal_leads(null)->'rows') x), 'new lead listed as New, Hot');
select ok((select bool_and(x->>'branch_id' is null or x->>'branch_id' = pg_temp.v('itf')) from jsonb_array_elements(public.portal_leads(null)->'rows') x), 'front desk sees only her branch''s leads');
select lives_ok($$ select public.move_lead(pg_temp.v('lead')::uuid, 'contacted') $$, 'move to Contacted');
select lives_ok($$ select public.move_lead(pg_temp.v('lead')::uuid, 'trial') $$, 'move to Trial');
select lives_ok($$ select public.move_lead(pg_temp.v('lead')::uuid, 'joined') $$, 'move to Joined');
insert into d select 'newm', public.create_member(jsonb_build_object('name', 'Meera Pillai', 'phone', '9876500001', 'branch_id', pg_temp.v('itf'), 'lead_id', pg_temp.v('lead'))) -> 'member_id';
select is((select member_id::text from leads where id = pg_temp.v('lead')::uuid), pg_temp.v('newm'), 'Make member links the lead to the new member');
select throws_ok($$ select public.create_member(jsonb_build_object('name', 'Meera Again', 'phone', '9876500002', 'branch_id', pg_temp.v('itf'), 'lead_id', pg_temp.v('lead'))) $$,
                 'P0001', 'already_member', 'a converted lead cannot make a second member');
select throws_ok($$ select public.move_lead(pg_temp.v('lead')::uuid, 'lost', 'changed mind') $$, '22023', 'lead_converted', 'a converted lead stays Joined');

-- ---------- Retention + automations ----------
select ok((select jsonb_array_length(x->'expiring') > 0 and jsonb_array_length(x->'grace') >= 0 and x->'automations' ? 'absent5' and not (x->>'can_edit')::boolean
           from (select public.portal_retention(null) x) y), 'retention lists + automations; front desk cannot edit automations');
select ok((select bool_and(x->>'action' is not null) from jsonb_array_elements(public.portal_retention(null)->'absent') x), 'every at-risk member has a suggested action');
select throws_ok($$ select public.set_automations('{"review":true}') $$, '42501', null, 'front desk cannot change automations');
select lives_ok($$ select public.assign_trainer(pg_temp.v('kiran')::uuid, pg_temp.v('vishnu')::uuid) $$, 'assign an at-risk member to a trainer');
select tests.reset_role();
select ok(exists (select 1 from notifications n where n.user_id = tests.staff_uid('Vishnu M.') and n.title = 'Please call Kiran Das'), 'the trainer is told to call');
select tests.as_user(tests.staff_uid('Reshma K.'));
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.set_automations('{"review":true,"bogus":true}') $$, 'owner changes automations');
select is((select automations->>'review' from gyms where id = pg_temp.v('gym')::uuid), 'true', 'review request switched on');
select ok(not ((select automations from gyms where id = pg_temp.v('gym')::uuid) ? 'bogus'), 'unknown automation keys ignored');

-- ---------- Announcements ----------
select throws_ok($$ select public.save_announcement('{"title":"Hi","body":"x","audience":"all_members"}') $$, '22023', 'title_required', 'title needed');
select throws_ok($$ select public.save_announcement('{"title":"Hello all","body":"Body text","audience":"everyone"}') $$, '22023', 'bad_audience', 'audience must be one of the list');
select is((public.save_announcement('{"title":"Ladies batch","body":"New timing from Monday.","audience":"women"}')->>'reach')::int,
          (select count(*)::int from members m join member_status_v st on st.member_id = m.id where m.user_id is not null and m.gender = 'female' and st.status <> 'inactive'),
          'women: every woman with the app (not inactive) is reached');
select is(pg_temp.inbox('IT-1001', 'Ladies batch'), 1::bigint, 'a woman with the app gets it');
select is(pg_temp.inbox('IT-1044', 'Ladies batch'), 0::bigint, 'a man is not reached by a women-only announcement');
select is((public.save_announcement(format('{"title":"Fee reminder","body":"Please clear dues.","audience":"fee_due","branch_id":"%s"}', pg_temp.v('itf'))::jsonb)->>'reach')::int,
          (select count(*)::int from members m join member_status_v st on st.member_id = m.id where m.user_id is not null and m.branch_id = pg_temp.v('itf')::uuid and (st.status = 'fee_due' or st.balance_paise > 0)),
          'fee due + branch: only that branch''s members with dues');
select is(pg_temp.inbox('IT-1101', 'Fee reminder'), 0::bigint, 'a Ladies-branch member with dues is not reached by an Iron Temple Fitness announcement');
insert into d select 'sched', public.save_announcement(jsonb_build_object('title', 'Holiday tomorrow', 'body', 'Closed for Onam.', 'audience', 'all_members', 'send_at', now() + interval '1 day'));
select ok((select (v->>'sent')::boolean = false from d where k = 'sched'), 'scheduled announcement is not sent yet');
select is(pg_temp.inbox('IT-1001', 'Holiday tomorrow'), 0::bigint, 'nothing in the inbox before the time');
select tests.reset_role();
select is(public.send_due_announcements(now() + interval '25 hours'), 1, 'the job sends it when due');
select is(pg_temp.inbox('IT-1001', 'Holiday tomorrow'), 1::bigint, 'member inbox has it');
select is(public.send_due_announcements(now() + interval '26 hours'), 0, 'a second run sends nothing again');
select ok((select reach > 0 and sent_at is not null from announcements where id = (select (v->>'id')::uuid from d where k = 'sched')), 'reach and sent time recorded');

-- ---------- Feedback & issues ----------
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.assign_issue(pg_temp.v('treadmill')::uuid, pg_temp.v('manoj')::uuid) $$, 'owner assigns the treadmill issue to Manoj');
select tests.reset_role();
select ok(exists (select 1 from notifications n where n.user_id = tests.staff_uid('Manoj') and n.title like 'Issue for you%' and n.app = 'trainer'), 'Manoj is told (trainer app)');
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.fix_issue(pg_temp.v('treadmill')::uuid) $$, 'mark fixed');
select tests.reset_role();
select ok(exists (select 1 from notifications n join issues i on i.id = pg_temp.v('treadmill')::uuid join members m on m.id = i.member_id
                  where n.user_id = m.user_id and n.title like 'Fixed: Treadmill%'), 'the reporting member is told it is fixed');
select tests.as_user(tests.staff_uid('Anand'));
select lives_ok($$ select public.reply_rating(pg_temp.v('rating')::uuid, 'Thank you!') $$, 'reply to a rating');

-- ---------- Checklist stickers: owners and managers only ----------
select ok(jsonb_array_length(public.checklist_stickers(null)) > 0 and (public.checklist_stickers(null)->0->>'qr_token') is not null, 'owner can print stickers');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select ok((select coalesce(bool_and(x->>'branch' = 'Iron Temple Ladies'), true) from jsonb_array_elements(public.checklist_stickers(null)) x), 'manager prints her branch''s stickers only');
select throws_ok(format($$ select public.save_checklist_task(jsonb_build_object('branch_id', %L, 'name', 'Mop floor', 'slot', 'closing')) $$, pg_temp.v('itf')), '42501', null,
                 'manager cannot add tasks to another branch');

-- ---------- Money is branch-scoped (Divya: Ladies only) ----------
select ok((select bool_and(x->>'branch' = 'Iron Temple Ladies') from jsonb_array_elements(public.report_collections(null, current_date - 400, current_date)->'rows') x),
          'manager''s collections report shows only her branch');
select throws_ok(format($$ select public.report_collections(%L, current_date - 30, current_date) $$, pg_temp.v('itf')), '42501', null, 'asking for another branch is refused');
select ok((select coalesce(bool_and(x->>'branch_id' = pg_temp.v('ladies')), true) from jsonb_array_elements(public.portal_expenses(null, null)->'rows') x), 'manager sees no gym-wide or other-branch expenses');

-- ---------- Review fixes: branch scope on cross-branch writes and the activity log ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok(format($$ select public.assign_trainer(%L, (select id from staff where name = 'Akhil R.')) $$, tests.member_id('IT-1001')), '22023', 'unknown_trainer',
                 'a trainer from another branch cannot be assigned');
select throws_ok(format($$ select public.assign_issue(%L, (select id from staff where name = 'Akhil R.')) $$, (select id from issues where text like 'Men''s washroom%')), '22023', 'unknown_staff',
                 'an issue cannot go to staff who do not work in its branch');
select lives_ok(format($$ select public.save_expense(jsonb_build_object('branch_id', %L, 'category', 'Supplies', 'amount_paise', 12345, 'spent_on', current_date)) $$, pg_temp.v('itf')), 'owner logs a branch expense');
select lives_ok($$ select public.save_expense(jsonb_build_object('branch_id', null, 'category', 'Marketing', 'amount_paise', 54321, 'spent_on', current_date)) $$, 'owner logs a gym-wide expense');
select is((select count(*) from jsonb_array_elements(public.portal_activity(null, 'expense.saved')->'rows') x where x->'details'->>'amount_paise' in ('12345', '54321')), 2::bigint,
          'owner sees both in the activity log');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select is((select count(*) from jsonb_array_elements(public.portal_activity(null, 'expense.saved')->'rows') x where x->'details'->>'amount_paise' in ('12345', '54321')), 0::bigint,
          'manager does not see another branch''s or gym-wide money in the activity log');
select lives_ok(format($$ select public.save_expense(jsonb_build_object('branch_id', %L, 'category', 'Supplies', 'amount_paise', 22222, 'spent_on', current_date)) $$, pg_temp.v('ladies')), 'manager logs her branch expense');
select is((select count(*) from jsonb_array_elements(public.portal_activity(null, 'expense.saved')->'rows') x where x->'details'->>'amount_paise' = '22222'), 1::bigint,
          'manager sees her branch''s activity');
select throws_ok(format($$ select public.assign_trainer(%L, %L) $$, tests.member_id('IT-1101'), pg_temp.v('vishnu')), '22023', 'unknown_trainer',
                 'manager cannot hand her member to a trainer from another branch');
select lives_ok(format($$ select public.update_staff((select id from staff where name = 'Neethu S.'), jsonb_build_object('shift', 'Morning', 'branch_ids', jsonb_build_array(%L, %L))) $$, pg_temp.v('ladies'), pg_temp.v('itf')),
                'manager can edit staff who also work in a branch she does not manage');
select tests.reset_role();
select is((select count(*) from staff_branches sb join staff s on s.id = sb.staff_id where s.name = 'Neethu S.'), 2::bigint, 'their other branch is kept');

-- ---------- Jobs: re-running never notifies twice ----------
select tests.reset_role();
update memberships set ends_on = public.gym_today(gym_id) - 1 where id = (select current_membership_id from member_status_v where member_id = tests.member_id('IT-1001'));
-- IT-1015 owes money and the plan ends in 7 days: fee_due outranks expiring, but the renewal reminder still goes.
update memberships set ends_on = public.gym_today(gym_id) + 7, price_paise = price_paise + 50000 where id = (select current_membership_id from member_status_v where member_id = tests.member_id('IT-1015'));
select ok(public.refresh_statuses() > 0, 'nightly status job notifies');
select is(pg_temp.inbox('IT-1001', 'Your plan has ended'), 1::bigint, 'grace reminder on day 1');
select is(pg_temp.inbox('IT-1015', 'Your plan ends in 7 days'), 1::bigint, 'renewal reminder reaches a member who also owes fees');
select tests.as_user(tests.staff_uid('Anand'));
select ok(exists (select 1 from jsonb_array_elements(public.portal_retention(null)->'expiring') x where x->>'no' = 'IT-1015'), 'retention lists them as ending soon');
select tests.reset_role();
select is(public.refresh_statuses(), 0, 'a second run the same day notifies nobody');

select * from finish();
rollback;
