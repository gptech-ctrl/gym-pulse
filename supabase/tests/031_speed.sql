-- Speed: long lists come back in bounded pages.
begin;
select plan(7);

create temp table d (k text primary key, v jsonb) on commit drop;
grant all on d to authenticated;
insert into d select 'gym', to_jsonb(gym_id) from branches where name = 'Iron Temple Fitness';
create function pg_temp.v(key text) returns text language sql as $$ select v #>> '{}' from d where k = key $$;
grant execute on function pg_temp.v(text) to authenticated;

-- 45 old lost enquiries, 3 open ones.
insert into leads (gym_id, name, phone, stage, lost_reason, created_at)
select pg_temp.v('gym')::uuid, 'Old lead ' || i, '90000' || lpad(i::text, 5, '0'), 'lost', 'price', now() - (i || ' days')::interval
from generate_series(1, 45) i;
insert into leads (gym_id, name, phone, stage, created_at)
select pg_temp.v('gym')::uuid, 'Open lead ' || i, '91000' || lpad(i::text, 5, '0'), 'new', now() - interval '400 days'
from generate_series(1, 3) i;

-- 30 activity entries so there is more than one page.
insert into activity_log (gym_id, action, actor_label, details, at)
select pg_temp.v('gym')::uuid, 'speed.test', 'Speed test', '{}', now() - (i || ' minutes')::interval from generate_series(1, 30) i;

select tests.as_user(tests.staff_uid('Anand'));  -- owner

select is((select count(*) from jsonb_array_elements(public.portal_leads(null)->'rows') x where x->>'stage' = 'lost'), 30::bigint,
  'the Lost column shows only the latest 30');
select is((public.portal_leads(null)->'older'->>'lost')::int, (select count(*)::int - 30 from leads where gym_id = pg_temp.v('gym')::uuid and stage = 'lost'),
  'and says how many older ones are left out');
select ok((select bool_or(x->>'name' = 'Old lead 1') and not bool_or(x->>'name' = 'Old lead 45') from jsonb_array_elements(public.portal_leads(null)->'rows') x),
  'the newest lost enquiries are the ones shown');
select is((select count(*) from jsonb_array_elements(public.portal_leads(null)->'rows') x where x->>'name' like 'Open lead %'), 3::bigint,
  'open enquiries are always all shown, however old');

select is(jsonb_array_length(public.portal_activity(null, 'speed.test')->'rows'), 20, 'activity comes 20 to a page');
select is((public.portal_activity(null, 'speed.test')->>'more')::boolean, true, 'and says there is an older page');
select is(jsonb_array_length(public.portal_activity(null, 'speed.test', null, null, 20)->'rows'), 10, 'the second page has the rest');

select tests.reset_role();
select * from finish();
rollback;
