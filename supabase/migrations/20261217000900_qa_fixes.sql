-- Update 1.1 senior-QA fixes (docs/QA-REPORT-1.1.md; tests: supabase/tests/048_qa_fixes.sql). Additive only.

-- ---------- QA-1: files follow the same rules as tables: no writes in a support view, none of the gym admin's
-- files while read-only, nothing while disabled. Reads are unchanged.
create or replace function public.storage_can_write(g uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.support_gym() is null
     and case when p_kind = 'business' then public.gym_is_writable(g) else public.gym_is_usable(g) end
$$;
revoke execute on function public.storage_can_write(uuid, text) from public, anon;
grant execute on function public.storage_can_write(uuid, text) to authenticated, service_role;

drop policy if exists branding_write on storage.objects;
drop policy if exists branding_events_write on storage.objects;
drop policy if exists checklist_files on storage.objects;
drop policy if exists receipt_files on storage.objects;
drop policy if exists members_files_write on storage.objects;

do $$
declare p record; op text;
begin
  for p in select * from (values
    ('branding', $c$bucket_id = 'branding' and public.has_perm(public.path_gym(name), 'settings')$c$, 'business'),
    ('branding_events', $c$bucket_id = 'branding' and (storage.foldername(name))[2] = 'events' and public.has_perm(public.path_gym(name), 'events')$c$, 'business'),
    ('checklist', $c$bucket_id = 'checklists' and public.is_staff(public.path_gym(name))$c$, 'activity'),
    ('receipt', $c$bucket_id = 'receipts' and public.has_perm(public.path_gym(name), 'expenses')$c$, 'business')
  ) v(nm, cond, kind) loop
    -- Reads as before ("for all" covered them); an upload also reads the new row back.
    execute format('create policy %I on storage.objects for select to authenticated using (%s)', p.nm || '_files_read', p.cond);
    foreach op in array array['insert', 'update', 'delete'] loop
      if op = 'insert' then
        execute format('create policy %I on storage.objects for insert to authenticated with check (%s and public.storage_can_write(public.path_gym(name), %L))', p.nm || '_files_' || op, p.cond, p.kind);
      elsif op = 'update' then
        execute format('create policy %I on storage.objects for update to authenticated using (%s and public.storage_can_write(public.path_gym(name), %L)) with check (%s and public.storage_can_write(public.path_gym(name), %L))', p.nm || '_files_' || op, p.cond, p.kind, p.cond, p.kind);
      else
        execute format('create policy %I on storage.objects for delete to authenticated using (%s and public.storage_can_write(public.path_gym(name), %L))', p.nm || '_files_' || op, p.cond, p.kind);
      end if;
    end loop;
  end loop;
end $$;
create policy members_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'members' and public.path_gym(name) in (select public.my_gym_ids())
              and (public.path_member(name) = public.my_member_id() or public.can_see_member(public.path_member(name)))
              and public.storage_can_write(public.path_gym(name), 'activity'));

-- ---------- QA-3: sign-in and PT side effects keep working in a read-only gym ----------
create or replace function public.guard_gym_writable() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  claims text := nullif(current_setting('request.jwt.claims', true), '');
  g uuid; st public.gym_status; changed text[];
begin
  if current_setting('gp.system', true) = '1' or claims is null then return coalesce(new, old); end if;
  g := case tg_argv[1]
    when 'gym' then (r ->> 'gym_id')::uuid
    when 'self' then (r ->> 'id')::uuid
    when 'member' then (select m.gym_id from public.members m where m.id = (r ->> 'member_id')::uuid)
    when 'staff' then (select s.gym_id from public.staff s where s.id = (r ->> 'staff_id')::uuid)
    when 'diet_plan' then (select p.gym_id from public.diet_plans p where p.id = (r ->> 'plan_id')::uuid)
    when 'workout_plan' then (select p.gym_id from public.workout_plans p where p.id = (r ->> 'plan_id')::uuid)
    when 'workout_day' then (select p.gym_id from public.workout_days d join public.workout_plans p on p.id = d.plan_id where d.id = (r ->> 'day_id')::uuid)
    when 'task' then (select t.gym_id from public.checklist_tasks t where t.id = (r ->> 'task_id')::uuid)
    when 'event' then (select e.gym_id from public.events e where e.id = (r ->> 'event_id')::uuid)
  end;
  if g is null then return coalesce(new, old); end if;

  if (select auth.jwt()) ->> 'aal' = 'aal2' and public.support_gym() is not null then
    raise exception 'support_read_only' using errcode = '22023';
  end if;
  select gy.status_v2 into st from public.gyms gy where gy.id = g;
  if st = 'disabled' then raise exception 'gym_disabled' using errcode = '22023'; end if;
  if st = 'read_only' and tg_argv[0] = 'business' then
    -- People keep their own profile up to date; sign-in marks codes used.
    if tg_op = 'UPDATE' and tg_table_name in ('members', 'staff') and (r ->> 'user_id')::uuid = (select auth.uid()) then return new; end if;
    if tg_op = 'UPDATE' and tg_table_name = 'member_codes' then return new; end if;
    -- Side effects of day-to-day activity and of sign-in (QA-3): only these columns may change.
    if tg_op = 'UPDATE' then
      select coalesce(array_agg(n.key), '{}') into changed from jsonb_each(to_jsonb(new)) n
      where n.value is distinct from (to_jsonb(old) -> n.key) and n.key <> 'updated_at';
      if tg_table_name = 'memberships' and changed <@ array['pt_sessions_used'] then return new; end if;
      if tg_table_name = 'members' and changed <@ array['user_id'] then return new; end if;
      if tg_table_name = 'staff' and changed <@ array['user_id', 'must_change_password', 'temp_password_hash', 'status']
         and (not 'status' = any(changed) or (to_jsonb(old) ->> 'status' = 'invited' and to_jsonb(new) ->> 'status' = 'active')) then return new; end if;
    end if;
    raise exception 'gym_read_only' using errcode = '22023';
  end if;
  return coalesce(new, old);
end $$;

-- ---------- QA-2: a payment moves paid-till only for what it pays; a reference-less double entry is refused ----------
create or replace function public.hq_record_payment(p_gym uuid, p_amount_paise int, p_method text, p_reference text, p_received_on date)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; sub public.gym_subscriptions; inv public.platform_invoices; left_paise int := p_amount_paise;
  paid_count int := 0; pay_id uuid; till date; ref text := nullif(trim(coalesce(p_reference, '')), '');
begin
  perform public.hq_require('billing');
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if p_method not in ('upi', 'bank', 'cheque', 'cash', 'online') then raise exception 'bad_method' using errcode = '22023'; end if;
  if p_received_on is null or p_received_on > public.platform_today() then raise exception 'bad_date' using errcode = '22023'; end if;
  select * into g from public.gyms where id = p_gym for update;
  select * into sub from public.gym_subscriptions where gym_id = p_gym for update;
  if g.id is null or sub.gym_id is null then raise exception 'not_found' using errcode = '22023'; end if;
  if ref is not null and exists (select 1 from public.platform_payments where gym_id = p_gym and lower(reference) = lower(ref)) then
    raise exception 'duplicate_payment' using errcode = '22023';
  end if;
  -- Without a reference, the same amount, method and day again is taken as a double entry (QA-2).
  if ref is null and exists (select 1 from public.platform_payments where gym_id = p_gym and reference is null and amount_paise = p_amount_paise
                             and method = p_method and received_on = p_received_on) then
    raise exception 'duplicate_payment' using errcode = '22023';
  end if;
  perform public.system_mode();

  insert into public.platform_payments (gym_id, amount_paise, method, reference, received_on, recorded_by)
  values (p_gym, p_amount_paise, p_method, ref, p_received_on, (select auth.uid())) returning id into pay_id;

  till := sub.paid_till;
  for inv in select * from public.platform_invoices where gym_id = p_gym and status in ('open', 'overdue') order by due_on, invoice_no loop
    exit when left_paise < inv.amount_paise + inv.gst_paise;
    update public.platform_invoices set status = 'paid', paid_on = p_received_on where id = inv.id;
    update public.platform_payments set invoice_id = coalesce(invoice_id, inv.id) where id = pay_id;
    left_paise := left_paise - inv.amount_paise - inv.gst_paise;
    paid_count := paid_count + 1;
    till := greatest(coalesce(till, inv.period_to), inv.period_to);
  end loop;
  if paid_count = 0 then
    -- Nothing paid off: move paid-till a cycle only when nothing is open and the payment covers the plan price
    -- (paying ahead). A part payment or a top-up is recorded and moves no dates (QA-2).
    if not exists (select 1 from public.platform_invoices where gym_id = p_gym and status in ('open', 'overdue'))
       and p_amount_paise >= coalesce(sub.price_paise, 0) then
      till := coalesce(greatest(sub.paid_till, public.platform_today() - 1), public.platform_today() - 1)
              + case when sub.cycle = 'yearly' then interval '1 year' else interval '1 month' end;
    else
      till := null;
    end if;
  end if;
  if till is not null then
    update public.gym_subscriptions set paid_till = till, next_invoice_on = till + 1, trial_ends_on = null, updated_at = now() where gym_id = p_gym;
  end if;

  perform public.platform_log('payment.recorded', p_gym, g.name,
    jsonb_build_object('amount_paise', p_amount_paise, 'method', p_method, 'reference', ref, 'invoices_paid', paid_count));
  if g.status_v2 <> 'active' and not exists (select 1 from public.platform_invoices where gym_id = p_gym and status in ('open', 'overdue') and due_on < public.platform_today()) then
    update public.gyms set status_v2 = 'active', status_reason = null where id = p_gym;
    perform public.platform_log('gym.enabled', p_gym, g.name, jsonb_build_object('from', g.status_v2, 'to', 'active', 'reason', 'payment'));
  end if;
  return jsonb_build_object('payment_id', pay_id, 'invoices_paid', paid_count, 'paid_till', coalesce(till, sub.paid_till));
end $$;

-- ---------- QA-4: a gym keeps its plan's limits and features until renewal or a plan change ----------
alter table public.gym_subscriptions add column if not exists plan_terms jsonb;

create or replace function public.plan_terms_of(p_plan uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('max_branches', p.max_branches, 'max_members', p.max_members, 'max_staff', p.max_staff, 'features', p.features)
  from public.platform_plans p where p.id = p_plan
$$;

create or replace function public.gym_plan_terms(g uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(s.plan_terms, public.plan_terms_of(s.plan_id)) from public.gym_subscriptions s where s.gym_id = g
$$;

create or replace function public.gym_subscriptions_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.plan_id is distinct from old.plan_id or new.plan_terms is null then
    new.plan_terms := public.plan_terms_of(new.plan_id);
  end if;
  return new;
end $$;
create trigger gym_subscriptions_terms before insert or update on public.gym_subscriptions
  for each row execute function public.gym_subscriptions_terms();
update public.gym_subscriptions s set plan_terms = public.plan_terms_of(s.plan_id) where s.plan_terms is null;

create or replace function public.gym_limit(g uuid, kind text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare t jsonb; gy public.gyms; base int;
begin
  select * into gy from public.gyms where id = g;
  t := public.gym_plan_terms(g);
  base := (t ->> ('max_' || kind))::int;
  if kind = 'branches' and not public.gym_feature(g, 'multi_branch') then base := least(coalesce(base, 1), 1); end if;
  return greatest(coalesce(base, 0), coalesce((gy.limit_overrides ->> kind)::int, 0));
end $$;

create or replace function public.gym_feature(g uuid, key text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare o jsonb; f jsonb;
begin
  select gy.feature_overrides into o from public.gyms gy where gy.id = g;
  f := public.gym_plan_terms(g) -> 'features';
  return coalesce((o ->> key)::boolean, (f ->> key)::boolean, false);
end $$;

-- ---------- QA-5: renewal invoices are raised 7 days before they are due, so 7/3/1-day reminders can fire ----------
create or replace function public.hq_raise_invoices(p_today date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare today date := coalesce(p_today, public.platform_today()); s public.gym_subscriptions; p public.platform_plans;
  price int; n int := 0; gst boolean := (select ps.gstin is not null from public.platform_settings ps where ps.id = 1); inv_no text;
  period_to date;
begin
  perform public.system_mode();
  for s in select sub.* from public.gym_subscriptions sub join public.gyms g on g.id = sub.gym_id
           where sub.next_invoice_on <= today + 7 and g.status_v2 <> 'disabled'
             and not exists (select 1 from public.platform_invoices i where i.gym_id = sub.gym_id and i.period_from = sub.next_invoice_on)
           for update of sub loop
    if s.pending_plan_id is not null then
      update public.gym_subscriptions set plan_id = s.pending_plan_id, cycle = coalesce(s.pending_cycle, s.cycle), pending_plan_id = null, pending_cycle = null
      where gym_id = s.gym_id returning * into s;
    end if;
    select * into p from public.platform_plans where id = s.plan_id;
    price := case when s.cycle = 'yearly' then p.yearly_paise else p.monthly_paise end;
    -- Renewal: the plan's current price, limits and features apply from this invoice (QA-4).
    update public.gym_subscriptions set price_paise = price, plan_terms = public.plan_terms_of(p.id), updated_at = now() where gym_id = s.gym_id;
    period_to := (s.next_invoice_on + case when s.cycle = 'yearly' then interval '1 year' else interval '1 month' end)::date - 1;
    inv_no := public.next_invoice_no();
    insert into public.platform_invoices (invoice_no, gym_id, plan_id, period_from, period_to, issued_on, due_on, amount_paise, gst_paise)
    values (inv_no, s.gym_id, p.id, s.next_invoice_on, period_to, today, s.next_invoice_on, price, case when gst then round(price * 0.18)::int else 0 end);
    perform public.platform_log('invoice.raised', s.gym_id, inv_no, jsonb_build_object('amount_paise', price, 'plan', p.name, 'cycle', s.cycle));
    n := n + 1;
  end loop;
  return jsonb_build_object('raised', n);
end $$;

-- ---------- QA-6: HQ's "allow sign-ups" and trial length ----------
create or replace function public.platform_init_gym(g uuid, p_existing boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.platform_plans; gy public.gyms; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into gy from public.gyms where id = g;
  if exists (select 1 from public.gym_subscriptions where gym_id = g) then return; end if;
  select * into p from public.platform_plans where name = 'Growth';
  insert into public.gym_subscriptions (gym_id, plan_id, cycle, price_paise, trial_ends_on, paid_till, next_invoice_on)
  values (g, p.id, 'yearly', p.yearly_paise,
          case when gy.status_v2 = 'trial' then today + (select ps.trial_days from public.platform_settings ps where ps.id = 1) end,
          case when gy.status_v2 <> 'trial' then today + 365 end,
          case when gy.status_v2 = 'trial' then today + (select ps.trial_days from public.platform_settings ps where ps.id = 1) else today + 365 end);
  if p_existing then
    update public.gyms set
      limit_overrides = public.platform_backfill_overrides(g),
      feature_overrides = '{"events":true,"diet":true,"leads":true,"multi_branch":true,"scheduled_reports":true}'
    where id = g;
  end if;
end $$;

alter function public.auth_register_gym(jsonb, uuid) rename to auth_register_gym_core;
create or replace function public.auth_register_gym(p jsonb, p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.require_service();
  if not coalesce((select ps.allow_signups from public.platform_settings ps where ps.id = 1), true) then
    perform public.bad_input('signups_closed');
  end if;
  return public.auth_register_gym_core(p, p_user);
end $$;

-- ---------- QA-7: Monthly attendance counts a visit at the branch visited, like the chart ----------
create or replace function public.report_attendance_monthly(p_gym uuid, p_branch uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  sc uuid[] := public.report_scope(p_gym, p_branch, m0, m1); grace int; weeks numeric := ((m1 - m0 + 1) / 7.0); r jsonb; pts jsonb; total bigint; open_days int;
begin
  select g.grace_days into grace from public.gyms g where g.id = p_gym;
  select coalesce(jsonb_agg(jsonb_build_object('member_no', m.member_no, 'name', m.name, 'plan', v.plan_name, 'visits', coalesce(x.n, 0),
           'per_week', round(coalesce(x.n, 0) / weeks, 1), 'last_visit', x.last, 'member_id', m.id) order by coalesce(x.n, 0) desc, m.name), '[]')
  into r
  from public.members m join public.member_status_v v on v.member_id = m.id
  left join lateral (select count(*) n, max(c.day) last from public.checkins c where c.member_id = m.id and c.day between m0 and m1 and c.branch_id = any(sc)) x on true
  where m.gym_id = p_gym and (m.branch_id = any(sc) or x.n > 0)
    and (x.n > 0 or m.branch_id = any(sc) and exists (select 1 from public.memberships ms where ms.member_id = m.id and ms.state <> 'cancelled' and ms.starts_on <= m1 and ms.ends_on + grace >= m0));
  select jsonb_agg(jsonb_build_object('label', extract(day from d)::int, 'value',
           (select count(*) from public.checkins c where c.gym_id = p_gym and c.branch_id = any(sc) and c.day = d::date),
           'closed', public.scope_closed(p_gym, sc, d::date)) order by d)
  into pts from generate_series(m0, m1, interval '1 day') d;
  total := public.rows_sum(r, 'visits');
  select count(*) into open_days from jsonb_array_elements(pts) z where not (z ->> 'closed')::boolean;
  return public.report_out(jsonb_build_array(
      public.rk('checkins', 'Check-ins', total, 'count'),
      public.rk('daily_avg', 'Daily average', case when open_days = 0 then 0 else round(total::numeric / open_days, 1) end, 'count'),
      public.rk('came', 'Members who came', public.pct((select count(*) from jsonb_array_elements(r) y where (y ->> 'visits')::int > 0), jsonb_array_length(r)), 'pct'),
      public.rk('regulars', 'Regulars (3+ a week)', (select count(*) from jsonb_array_elements(r) y where (y ->> 'per_week')::numeric >= 3), 'count')),
    'bar', pts, r, jsonb_build_object('month', m0));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.plan_terms_of(uuid)', 'public.gym_plan_terms(uuid)', 'public.gym_subscriptions_terms()',
                           'public.auth_register_gym(jsonb, uuid)', 'public.auth_register_gym_core(jsonb, uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
