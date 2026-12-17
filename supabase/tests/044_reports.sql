-- Update 1.1 (SUPER-ADMIN-AND-REPORTS §4, §6): report functions. Tiles agree with tables, branches add up,
-- closed days never count, permissions hold, and a year of 50,000 check-ins stays fast.
begin;
select plan(40);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.m0', date_trunc('month', gym_today(current_setting('t.g')::uuid))::date::text, false);
select set_config('t.today', gym_today(current_setting('t.g')::uuid)::text, false);
select set_config('t.sun', (current_date - extract(dow from current_date)::int)::text, false);

create temp table res (name text, branch text, j jsonb);
grant all on res to authenticated;
create or replace function pg_temp.kpi(j jsonb, k text) returns numeric language sql as $$
  select (x ->> 'value')::numeric from jsonb_array_elements(j -> 'kpis') x where x ->> 'key' = k $$;
create or replace function pg_temp.rsum(j jsonb, k text) returns numeric language sql as $$
  select coalesce(sum((x ->> k)::numeric), 0) from jsonb_array_elements(j -> 'rows') x $$;

-- Run every report as the gym admin: all branches and each branch, this month.
select tests.as_user(tests.staff_uid('Anand'));
do $$
declare g uuid := current_setting('t.g')::uuid; f date := current_setting('t.m0')::date; t date := current_setting('t.today')::date;
  b record; r text;
begin
  for b in select null::uuid id, 'all' nm union all select id, id::text from branches where gym_id = g loop
    foreach r in array array['new_joins', 'renewals', 'pt', 'expiring', 'freezes', 'dues', 'peak_hours', 'absentees', 'collections',
                             'payment_methods', 'profit', 'leads', 'retention', 'trainers', 'checklists'] loop
      execute format('insert into res select %L, %L, public.report_%s($1, $2, $3, $4)', r, b.nm, r) using g, b.id, f, t;
    end loop;
    insert into res select 'attendance_daily', b.nm, report_attendance_daily(g, b.id, t);
    insert into res select 'attendance_weekly', b.nm, report_attendance_weekly(g, b.id, t);
    insert into res select 'attendance_monthly', b.nm, report_attendance_monthly(g, b.id, t);
  end loop;
  insert into res select 'daily_sunday', 'all', report_attendance_daily(g, null, current_setting('t.sun')::date);
end $$;
select tests.reset_role();

-- Every report answers with tiles, a chart and rows.
select is((select count(*) from res where j ? 'kpis' and j ? 'chart' and j ? 'rows' and jsonb_typeof(j -> 'rows') = 'array'),
          (select count(*) from res), 'every report returns kpis, chart and rows');

-- Tiles equal the table, all branches (KPI ↔ rows).
select is((select pg_temp.kpi(j, k) from res where name = n and branch = 'all'),
          (select case when a = 'count' then jsonb_array_length(j -> 'rows')::numeric else pg_temp.rsum(j, a) end from res where name = n and branch = 'all'),
          n || ': ' || k || ' tile equals the table')
from (values ('new_joins', 'new_members', 'count'), ('renewals', 'renewed', 'count'), ('pt', 'clients', 'count'),
             ('expiring', 'listed', 'count'), ('freezes', 'freezes', 'count'), ('dues', 'total', 'due_paise'),
             ('peak_hours', 'checkins', 'checkins'), ('absentees', 'away5', 'count'), ('collections', 'collected', 'amount_paise'),
             ('payment_methods', 'total', 'amount_paise'), ('profit', 'collected', 'collected_paise'), ('leads', 'enquiries', 'enquiries'),
             ('trainers', 'pt_sessions', 'pt_sessions'), ('checklists', 'missed', 'missed'), ('attendance_daily', 'checkins', 'count'),
             ('attendance_weekly', 'checkins', 'checkins'), ('attendance_monthly', 'checkins', 'visits')) v(n, k, a);

select is((select pg_temp.kpi(j, 'net') from res where name = 'retention' and branch = 'all'),
          (select pg_temp.rsum(j, 'joined') - pg_temp.rsum(j, 'left') from res where name = 'retention' and branch = 'all'),
          'retention: net growth equals joined minus left');

-- All branches equals the sum of each branch.
select is((select pg_temp.kpi(j, k) from res where name = n and branch = 'all'),
          (select sum(pg_temp.kpi(j, k)) from res where name = n and branch <> 'all'),
          n || ': all branches equals the sum of the branches')
from (values ('collections', 'collected'), ('new_joins', 'new_members'), ('attendance_monthly', 'checkins'), ('dues', 'total')) v(n, k);

-- Against the source tables.
select is((select pg_temp.kpi(j, 'collected') from res where name = 'collections' and branch = 'all'),
          (select sum(amount_paise)::numeric from payments where gym_id = current_setting('t.g')::uuid and voided_at is null
             and received_on between current_setting('t.m0')::date and current_setting('t.today')::date),
          'collections equal the payments taken this month');
select is((select pg_temp.kpi(j, 'checkins') from res where name = 'attendance_monthly' and branch = 'all'),
          (select count(*)::numeric from checkins where gym_id = current_setting('t.g')::uuid
             and day >= current_setting('t.m0')::date and day < (current_setting('t.m0')::date + interval '1 month')),
          'monthly per-member visits add up to the check-ins of the month');

-- Closed days.
delete from checkins where gym_id = current_setting('t.g')::uuid and day = current_setting('t.sun')::date;
select tests.as_user(tests.staff_uid('Anand'));
select is((report_attendance_daily(current_setting('t.g')::uuid, null, current_setting('t.sun')::date) ->> 'closed')::boolean, true,
          'Daily on the weekly off says closed');
select is(pg_temp.kpi(report_attendance_daily(current_setting('t.g')::uuid, null, current_setting('t.sun')::date), 'checkins'), 0::numeric,
          'Daily on the weekly off shows 0 check-ins');
select is((select bool_and((p ->> 'closed')::boolean)
           from jsonb_array_elements(report_attendance_monthly(current_setting('t.g')::uuid, null, current_setting('t.today')::date) -> 'chart' -> 'points') p
           where extract(dow from (current_setting('t.m0')::date + (p ->> 'label')::int - 1)) = 0),
          true, 'Monthly chart greys every Sunday');
select tests.reset_role();

-- Absentees: days away counts open days only (no Sundays, no holidays).
select is((select bool_and((x ->> 'days_away')::int = (
              select count(*) from generate_series(coalesce((x ->> 'last_visit')::date, m.joined_on - 1) + 1, current_setting('t.today')::date - 1, interval '1 day') d
              where not is_closed_day(m.gym_id, m.branch_id, d::date)))
           from res, jsonb_array_elements(j -> 'rows') x join members m on m.id = (x ->> 'member_id')::uuid
           where res.name = 'absentees' and branch = 'all' and (x ->> 'days_away')::int < 120),
          true, 'absentees: days away skip closed days');
select ok((select bool_and((x ->> 'days_away')::int >= 5) from res, jsonb_array_elements(j -> 'rows') x where name = 'absentees' and branch = 'all'),
          'absentees lists only members away 5+ open days');

-- Branch scope and permission.
select tests.as_user(tests.staff_uid('Divya Nair'));
select is((select count(*) from jsonb_array_elements(report_collections(current_setting('t.g')::uuid, null, current_setting('t.m0')::date, current_setting('t.today')::date) -> 'rows') x
           where x ->> 'branch' not in (select b.name from branches b join staff_branches sb on sb.branch_id = b.id join staff s on s.id = sb.staff_id where s.name = 'Divya Nair')), 0::bigint,
          'a manager''s "All branches" is only their branch');
select throws_ok(format($$ select report_collections(%L::uuid, (select id from branches where gym_id = %L::uuid and name not in
                   (select b.name from branches b join staff_branches sb on sb.branch_id = b.id join staff s on s.id = sb.staff_id where s.name = 'Divya Nair') limit 1), current_date - 7, current_date) $$,
                 current_setting('t.g'), current_setting('t.g')), '42501', null, 'a branch they do not work in is refused');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Vishnu M.'));
select throws_ok(format($$ select report_new_joins(%L::uuid, null, current_date - 7, current_date) $$, current_setting('t.g')), '42501', null,
                 'a trainer without reports is refused');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select throws_ok(format($$ select report_profit(%L::uuid, null, current_date, current_date - 1) $$, current_setting('t.g')), '22023', 'bad_range',
                 'a period that ends before it starts is refused');
select tests.reset_role();

-- Scheduled emails.
select tests.as_user(tests.staff_uid('Anand'));
select is(report_schedule_set('attendance_daily', 'daily', array['Accounts@IronTemple.in', 'accounts@irontemple.in']) -> 'emails',
          '["accounts@irontemple.in"]'::jsonb, 'a daily schedule is saved with emails cleaned and de-duplicated');
select throws_ok($$ select report_schedule_set('collections', 'monthly', array['not-an-email']) $$, '22023', 'bad_email', 'a bad email is refused');
select is(jsonb_array_length(report_schedules()), 1, 'the gym admin sees their schedule');
select tests.reset_role();

-- 50,000 check-ins over a year: peak hours for the year in under 2 seconds.
insert into checkins (gym_id, branch_id, member_id, at, day, method)
select m.gym_id, m.branch_id, m.id, (d + time '06:00' + make_interval(mins => abs(hashtext(m.id::text || d::text)) % 900)) at time zone 'Asia/Kolkata', d::date, 'qr'
from members m, generate_series(current_date - 364, current_date - 1, interval '1 day') d
where m.gym_id = current_setting('t.g')::uuid and abs(hashtext(m.id::text || d::text)) % 100 < 55
on conflict do nothing;
select ok((select count(*) from checkins where gym_id = current_setting('t.g')::uuid) >= 50000, 'at least 50,000 check-ins in the year');
select refresh_checkins_daily();
select tests.as_user(tests.staff_uid('Anand'));
select set_config('t.t0', clock_timestamp()::text, false);
select set_config('t.peak', report_peak_hours(current_setting('t.g')::uuid, null, current_date - 364, current_date)::text, false);
select ok(clock_timestamp() - current_setting('t.t0')::timestamptz < interval '2 seconds', 'peak hours for the year runs in under 2 seconds');
select tests.reset_role();
select is(pg_temp.kpi(current_setting('t.peak')::jsonb, 'checkins'),
          (select count(*)::numeric from checkins where gym_id = current_setting('t.g')::uuid and day between current_date - 364 and current_date),
          'the yearly summary counts every check-in');

select * from finish();
rollback;
