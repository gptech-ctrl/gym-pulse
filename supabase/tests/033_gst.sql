-- Phase 9: GST on receipts — settings, tax snapshot on bills, per-payment split, GST report.
begin;
select plan(24);

select set_config('t.g', (select id::text from gyms where slug = 'irontemple'), false);
select set_config('t.today', public.gym_today(current_setting('t.g')::uuid)::text, false);
insert into plans (gym_id, name, kind, price_paise, duration_months, sort) values (current_setting('t.g')::uuid, 'GST Monthly', 'membership', 180000, 1, 9);
insert into offers (gym_id, name, kind, value, active) values (current_setting('t.g')::uuid, 'Ten off', 'percent', 10, true);
select set_config('t.plan', (select id::text from plans where name = 'GST Monthly'), false);
select set_config('t.offer', (select id::text from offers where name = 'Ten off'), false);

create function pg_temp.collect(no text, amount int, part boolean, offer uuid default null) returns text language sql as $$
  select public.collect_payment(tests.member_id(no), current_setting('t.plan')::uuid, '{}', amount, 'cash', null, current_setting('t.today')::date, part, offer, null)->>'receipt_no' $$;
create function pg_temp.pay(r text) returns payments language sql as $$ select * from payments where receipt_no = r $$;
create function pg_temp.ms(r text) returns memberships language sql as $$ select ms.* from memberships ms join payments p on p.membership_id = ms.id where p.receipt_no = r $$;
create function pg_temp.gst(p jsonb) returns void language sql as $$ select public.update_gst_settings(p) $$;

-- ---------- Arithmetic (same as lib/gst.ts) ----------
select is((select row(taxable, cgst, sgst)::text from public.gst_split(180000, 1800)), '(152542,13729,13729)', '₹1,800 at 18% splits 152542 / 13729 / 13729');
select ok(public.gstin_valid('27AAPFU0939F1ZV'), 'a real GSTIN is valid');
select ok(not public.gstin_valid('27AAPFU0939F1ZW'), 'a wrong check character is not');
select ok(not exists (select 1 from generate_series(1, 5000) a, unnest(array[500, 1200, 1800, 2800]) r, public.gst_split(a, r) s
  where s.taxable + s.cgst + s.sgst <> a), 'every split adds back up to the amount');
select is(public.gst_on_top(180000, 1800), 32400, '18% on top of ₹1,800 is ₹324');

-- ---------- A bill from before GST was turned on ----------
select tests.as_user(tests.staff_uid('Anand'));
select set_config('t.pre', pg_temp.collect('IT-1056', 50000, true), false);

-- ---------- Settings ----------
select throws_ok($$ select pg_temp.gst('{"gst_enabled": true, "gstin": "27AAPFU0939F1ZW", "gst_legal_name": "Iron Temple Fitness LLP"}') $$, '22023', 'gstin_invalid', 'a bad GSTIN is refused');
select throws_ok($$ select pg_temp.gst('{"gst_enabled": true, "gstin": "27AAPFU0939F1ZV"}') $$, '22023', 'legal_name_required', 'the legal name is needed');
select lives_ok($$ select pg_temp.gst('{"gst_enabled": true, "gstin": "27aapfu0939f1zv", "gst_legal_name": "Iron Temple Fitness LLP", "gst_address": "Kadavanthra, Kochi", "gst_rate_bp": 1800, "gst_inclusive": true}') $$,
  'the owner turns GST on (prices include GST)');
select is((public.portal_settings()->'gym'->>'gstin'), '27AAPFU0939F1ZV', 'the GSTIN is stored in capitals');
select tests.reset_role();
select tests.as_user(tests.staff_uid('Divya Nair'));
select throws_ok($$ select pg_temp.gst('{"gst_enabled": false}') $$, '42501', null, 'a manager cannot change GST');

-- ---------- Inclusive ----------
select tests.reset_role();
select tests.as_user(tests.staff_uid('Anand'));
select set_config('t.inc', pg_temp.collect('IT-0962', 180000, false), false);
select is((select row(taxable_paise, cgst_paise, sgst_paise)::text from pg_temp.pay(current_setting('t.inc'))), '(152542,13729,13729)', 'the payment stores its split');
select is((pg_temp.ms(current_setting('t.inc'))).gst_rate_bp, 1800, 'the membership keeps the rate it was sold at');
select is((select (public.portal_collect_options(tests.member_id('IT-0962'))->'gst'->>'enabled')::boolean), true, 'collect options carry the GST setting');

-- The bill from before GST: paying its balance now stores no tax.
select set_config('t.pre2', (public.pay_balance(tests.member_id('IT-1056'), (select balance_paise from member_status_v where member_id = tests.member_id('IT-1056')), 'cash', null, current_setting('t.today')::date)->>'receipt_no'), false);
select ok((select cgst_paise is null and taxable_paise is null from pg_temp.pay(current_setting('t.pre2'))), 'a pre-GST bill paid later has no tax lines');

-- ---------- Exclusive ----------
select pg_temp.gst('{"gst_inclusive": false}');
select set_config('t.ex1', pg_temp.collect('IT-1087', 100000, true), false);
select is((select price_paise - discount_paise from pg_temp.ms(current_setting('t.ex1'))), 212400, 'GST on top: the ₹1,800 bill is ₹2,124');
select set_config('t.ex2', (public.pay_balance(tests.member_id('IT-1087'), 112400, 'upi', null, current_setting('t.today')::date)->>'receipt_no'), false);
select is((select sum(taxable_paise + cgst_paise + sgst_paise)::int from payments where receipt_no in (current_setting('t.ex1'), current_setting('t.ex2'))), 212400,
  'the two part payments split back to the whole bill');
select is((select balance_paise from member_status_v where member_id = tests.member_id('IT-1087')), 0, 'and nothing is left to pay');

select set_config('t.off', pg_temp.collect('IT-1015', 191160, false, current_setting('t.offer')::uuid), false);
select is((select row(price_paise, discount_paise)::text from pg_temp.ms(current_setting('t.off'))), '(209160,18000)', 'with 10% off, GST is worked out on the discounted price');

-- ---------- Old receipts never change ----------
select set_config('t.rec', (public.portal_receipt(null, current_setting('t.inc'))->'gst')::text, false);
select is(public.portal_receipt(null, current_setting('t.inc'))->'gst'->>'cgst_paise', '13729', 'the receipt shows the tax lines');
select pg_temp.gst('{"gst_enabled": false}');
select is((public.portal_receipt(null, current_setting('t.inc'))->'gst')::text, current_setting('t.rec'), 'turning GST off leaves that receipt as it was');
select ok(public.portal_receipt(null, current_setting('t.pre2'))->'gst' = 'null'::jsonb, 'a receipt without tax has no GST block');

-- ---------- Report ----------
select is((select sum((r->>'cgst_paise')::int) from jsonb_array_elements(public.report_gst(null, current_setting('t.today')::date, current_setting('t.today')::date)->'rows') r)::int,
  (select sum(cgst_paise)::int from payments where cgst_paise is not null and received_on = current_setting('t.today')::date), 'the month adds up to the payments');
select ok((public.void_payment((pg_temp.pay(current_setting('t.inc'))).id, 'Entered twice', '2468')->>'voided')::boolean, 'the owner voids a payment');
select ok(exists (select 1 from jsonb_array_elements(public.report_gst(null, current_setting('t.today')::date, current_setting('t.today')::date)->'rows') r
  where (r->>'voided')::boolean and (r->>'cgst_paise')::int = -13729 and (r->>'total_paise')::int = -180000), 'the void shows as a negative line in its month');

select * from finish();
rollback;
