begin;
select plan(20);

-- Status rules: same cases as tests/unit/status-cases.ts
select is(public.status_for('2026-12-09'::date, null, 7, 0, null, null), 'inactive', 'status: no membership');
select is(public.status_for('2026-12-09'::date, '2026-12-08'::date, 7, 0, null, null), 'in_grace', 'status: ended yesterday');
select is(public.status_for('2026-12-09'::date, '2026-12-02'::date, 7, 0, null, null), 'in_grace', 'status: last grace day');
select is(public.status_for('2026-12-09'::date, '2026-12-01'::date, 7, 0, null, null), 'inactive', 'status: day after grace');
select is(public.status_for('2026-12-09'::date, '2026-12-08'::date, 0, 0, null, null), 'inactive', 'status: zero grace, ended yesterday');
select is(public.status_for('2026-12-09'::date, '2027-01-08'::date, 7, 50000, null, null), 'fee_due', 'status: balance due, 30 days left');
select is(public.status_for('2026-12-09'::date, '2026-12-09'::date, 7, 0, null, null), 'expiring', 'status: ends today');
select is(public.status_for('2026-12-09'::date, '2026-12-16'::date, 7, 0, null, null), 'expiring', 'status: 7 days left');
select is(public.status_for('2026-12-09'::date, '2026-12-17'::date, 7, 0, null, null), 'active', 'status: 8 days left');
select is(public.status_for('2026-12-09'::date, '2026-11-01'::date, 7, 0, '2026-12-01'::date, '2026-12-15'::date), 'frozen', 'status: frozen beats expired');
select is(public.status_for('2026-12-20'::date, '2027-03-01'::date, 7, 0, '2026-12-01'::date, '2026-12-15'::date), 'active', 'status: freeze over');
select is(public.status_for('2026-12-09'::date, '2026-12-05'::date, 7, 50000, null, null), 'in_grace', 'status: in grace with balance stays in grace');


-- Phone normalisation
select is(public.normalize_phone('98470 00001'), '+919847000001', 'phone: spaces');
select is(public.normalize_phone('+91 98470-00001'), '+919847000001', 'phone: +91 with dash');
select is(public.normalize_phone('09847000001'), '+919847000001', 'phone: leading zero');
select throws_ok($$select public.normalize_phone('12345')$$, '22023', null, 'phone: too short rejected');

-- Counters
insert into public.gyms (id, slug, name, member_no_prefix) values ('00000000-0000-0000-0000-0000000000a1', 'testgym', 'Test Gym', 'TG');
select is(public.next_number('00000000-0000-0000-0000-0000000000a1', 'member'), 1::bigint, 'counter starts at 1');
select is(public.next_number('00000000-0000-0000-0000-0000000000a1', 'member'), 2::bigint, 'counter increments');

-- View on real rows
insert into public.branches (id, gym_id, name) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Main');
insert into public.plans (id, gym_id, name, kind, price_paise, duration_months) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Monthly', 'membership', 150000, 1);
insert into public.members (id, gym_id, branch_id, member_no, name, phone) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'TG-1', 'Paid Up', '+919000000001'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'TG-2', 'Owes', '+919000000002');
insert into public.memberships (id, gym_id, member_id, plan_id, starts_on, ends_on, price_paise) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', public.gym_today('00000000-0000-0000-0000-0000000000a1'), public.gym_today('00000000-0000-0000-0000-0000000000a1') + 30, 150000),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', public.gym_today('00000000-0000-0000-0000-0000000000a1'), public.gym_today('00000000-0000-0000-0000-0000000000a1') + 30, 150000);
insert into public.payments (gym_id, branch_id, member_id, membership_id, amount_paise, method, receipt_no) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1', 150000, 'upi', 'R1'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2', 50000, 'cash', 'R2'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2', 100000, 'cash', 'R3');
update public.payments set voided_at = now() where receipt_no = 'R3';
select is((select status from public.member_status_v where member_id = '00000000-0000-0000-0000-0000000000d1'), 'active', 'view: fully paid member is active');
select is((select balance_paise from public.member_status_v where member_id = '00000000-0000-0000-0000-0000000000d2'), 100000, 'view: voided payment does not count');

select * from finish();
rollback;
