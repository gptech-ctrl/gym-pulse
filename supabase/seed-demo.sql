-- Update 1.1 demo data for the GymPulse HQ console. LOCAL ONLY — never run on a live database.
-- Loaded by `pnpm db:reset` (DEMO=1) after seed.sql; the e2e database does not load it, so tests stay predictable.
--
-- HQ admins (password GymPulse@2026, like the demo staff). Each already has an authenticator set up with the demo
-- key below; add the key to an authenticator app, or print a current code with:
--   node -e "import('./scripts/standin/totp.ts').then(t=>console.log(t.totp(t.base32Decode(process.argv[1]),Date.now()/1000)))" <KEY>
--   maya@gympulse.in   super admin (first)   GPDEMOSUPERADMIN234567AB
--   sam@gympulse.in    support               GPDEMOSUPPORTTEAM234567A
--   bina@gympulse.in   billing               GPDEMOBILLINGTEAM234567A
--   ravi@gympulse.in   read-only             GPDEMOREADONLYUSER234567
set check_function_bodies = off;

do $demo$
declare
  pw text := extensions.crypt('GymPulse@2026', extensions.gen_salt('bf'));
  today date := public.platform_today();
  a record; gy record; uid uuid; maya uuid; g uuid; b uuid; s uuid; pl public.platform_plans; i int; n int;
  inv_no int := 1; due date; price int; act record;
begin
  -- Known demo passwords and two-step keys: refuse anywhere but the local stand-in (a real Supabase project has these roles).
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'seed-demo.sql is for local databases only (it creates HQ admins with known demo credentials)';
  end if;
  -- ---------- HQ admins ----------
  for a in select * from (values
    ('Maya', 'maya@gympulse.in', 'super_admin', true, 'GPDEMOSUPERADMIN234567AB'),
    ('Sam', 'sam@gympulse.in', 'support', false, 'GPDEMOSUPPORTTEAM234567A'),
    ('Bina', 'bina@gympulse.in', 'billing', false, 'GPDEMOBILLINGTEAM234567A'),
    ('Ravi', 'ravi@gympulse.in', 'read_only', false, 'GPDEMOREADONLYUSER234567')
  ) t(name, email, role, first, secret) loop
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', a.email, pw, now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('name', a.name, 'kind', 'hq'));
    insert into auth.identities (provider_id, user_id, identity_data, provider)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', a.email), 'email');
    insert into public.hq_admins (user_id, name, email, role, status, is_first, created_at)
    values (uid, a.name, a.email, a.role::public.hq_role, 'active', a.first, now() - interval '13 months');
    insert into auth.mfa_factors (user_id, friendly_name, secret, status) values (uid, 'Demo authenticator', a.secret, 'verified');
    if a.first then maya := uid; end if;
  end loop;

  -- ---------- Demo gyms, one per status (Iron Temple from seed.sql is the active Pro gym) ----------
  for gy in select * from (values
    ('flexzone', 'FlexZone Studio', 'Thrissur', 'FZ', 'trial', 'Growth', 'monthly', 9, 0, 'Lekha P', '+919400100201'),
    ('ironbay', 'Iron Bay Gym', 'Kozhikode', 'IB', 'trial', 'Starter', 'monthly', 2, 0, 'Shafeeq M', '+919400100202'),
    ('pulsefit', 'Pulse Fitness', 'Kottayam', 'PF', 'active', 'Starter', 'monthly', 0, 140, 'Jomon K', '+919400100203'),
    ('coreclub', 'Core Club', 'Thiruvananthapuram', 'CC', 'active', 'Growth', 'yearly', 0, 220, 'Anitha R', '+919400100204'),
    ('musclehub', 'Muscle Hub', 'Palakkad', 'MH', 'overdue', 'Growth', 'monthly', 0, 180, 'Rajesh V', '+919400100205'),
    ('fitnation', 'Fit Nation', 'Kannur', 'FN', 'read_only', 'Starter', 'monthly', 0, 95, 'Sabitha T', '+919400100206'),
    ('powerplus', 'Power Plus', 'Alappuzha', 'PP', 'disabled', 'Starter', 'monthly', 0, 60, 'Vinod S', '+919400100207')
  ) t(slug, name, city, prefix, status, plan, cycle, trial_left, members, owner, phone) loop
    select * into pl from public.platform_plans where name = gy.plan;
    insert into public.gyms (slug, name, short_name, phone, whatsapp, address, city, member_no_prefix, status_v2, status_reason, created_at)
    values (gy.slug, gy.name, left(gy.name, 20), gy.phone, gy.phone, gy.city, gy.city, gy.prefix, gy.status::public.gym_status,
            case gy.status when 'read_only' then 'Unpaid for 9 days' when 'disabled' then 'Unpaid for 20 days' end,
            now() - make_interval(days => case gy.status when 'trial' then 14 - gy.trial_left else 200 + gy.members end))
    returning id into g;
    insert into public.branches (gym_id, name, area) values (g, gy.name, gy.city) returning id into b;
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', gy.slug || '@demo.gympulse.in', pw, now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('name', gy.owner, 'kind', 'staff'));
    insert into auth.identities (provider_id, user_id, identity_data, provider)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', gy.slug || '@demo.gympulse.in'), 'email');
    insert into public.staff (gym_id, user_id, name, phone, email, role, permissions, status)
    values (g, uid, gy.owner, gy.phone, gy.slug || '@demo.gympulse.in', 'owner', '{}', 'active') returning id into s;
    insert into public.staff_branches (staff_id, branch_id) values (s, b);
    for i in 1..gy.members loop
      insert into public.members (gym_id, branch_id, member_no, name, phone, gender, joined_on)
      values (g, b, gy.prefix || '-' || (1000 + i), 'Member ' || i, '+91970' || lpad(i::text, 7, '0'),
              case when i % 2 = 0 then 'female' else 'male' end, today - (i % 300));
    end loop;

    price := case when gy.cycle = 'yearly' then pl.yearly_paise else pl.monthly_paise end;
    update public.gym_subscriptions set plan_id = pl.id, cycle = gy.cycle, price_paise = price,
      trial_ends_on = case when gy.status = 'trial' then today + gy.trial_left end,
      paid_till = case gy.status when 'trial' then null when 'active' then today + case when gy.cycle = 'yearly' then 200 else 18 end
                                  when 'overdue' then today - 3 when 'read_only' then today - 9 else today - 20 end,
      next_invoice_on = case gy.status when 'trial' then today + gy.trial_left when 'active' then today + case when gy.cycle = 'yearly' then 201 else 19 end
                                       else today - case gy.status when 'overdue' then 2 when 'read_only' then 8 else 19 end end
    where gym_id = g;

    -- Paid history: the last 6 periods (monthly) or the last year (yearly); overdue gyms owe the latest one.
    if gy.status <> 'trial' then
      for i in reverse (case when gy.cycle = 'yearly' then 1 else 6 end)..1 loop
        due := today - case when gy.cycle = 'yearly' then 165 else 12 + (i - 1) * 30 end
                     - case gy.status when 'overdue' then 3 when 'read_only' then 9 when 'disabled' then 20 else 0 end;
        insert into public.platform_invoices (invoice_no, gym_id, plan_id, period_from, period_to, issued_on, due_on, amount_paise, status, paid_on)
        values ('GP/26-27/' || lpad(inv_no::text, 4, '0'), g, pl.id, due, due + case when gy.cycle = 'yearly' then 364 else 29 end, due - 7, due, price,
                case when i = 1 and gy.status in ('overdue', 'read_only', 'disabled') then 'overdue' else 'paid' end,
                case when i = 1 and gy.status in ('overdue', 'read_only', 'disabled') then null else due - 2 end);
        if not (i = 1 and gy.status in ('overdue', 'read_only', 'disabled')) then
          insert into public.platform_payments (gym_id, invoice_id, amount_paise, method, reference, received_on, recorded_by)
          select g, id, price, case when inv_no % 3 = 0 then 'bank' else 'upi' end, 'DEMO-' || inv_no, due - 2, maya
          from public.platform_invoices where invoice_no = 'GP/26-27/' || lpad(inv_no::text, 4, '0');
          insert into public.platform_audit (at, actor_user, actor_name, actor_role, action, gym_id, target, details)
          values ((due - 2)::timestamptz + interval '11 hours', maya, 'Maya', 'Super admin', 'payment.recorded', g, gy.name,
                  jsonb_build_object('amount_paise', price, 'method', 'upi', 'invoices_paid', 1));
        end if;
        inv_no := inv_no + 1;
      end loop;
    end if;
    insert into public.platform_audit (at, actor_user, actor_name, actor_role, action, gym_id, target, details)
    values ((select created_at from public.gyms where id = g), maya, 'Maya', 'Super admin', 'gym.added', g, gy.name,
            jsonb_build_object('via', 'hq', 'plan', gy.plan, 'cycle', gy.cycle, 'trial', gy.status = 'trial'));
    if gy.status in ('overdue', 'read_only', 'disabled') then
      insert into public.platform_audit (at, actor_user, actor_name, actor_role, action, gym_id, target, details)
      values (now() - interval '1 day', null, 'System', 'System', 'gym.' || gy.status, g, gy.name, jsonb_build_object('to', gy.status));
    end if;
  end loop;
  perform setval('public.platform_invoice_seq', inv_no); -- the next real invoice follows the demo ones

  -- ---------- A year of HQ activity (sign-ins, plan edits, reminders, support visits) ----------
  for i in 0..364 by 3 loop
    insert into public.platform_audit (at, actor_user, actor_name, actor_role, action, target, details)
    values (now() - make_interval(days => i) + interval '9 hours', maya, 'Maya', 'Super admin', 'sign_in', 'maya@gympulse.in', '{}');
  end loop;
  for act in select * from (values
    (300, 'plan.edited', 'Growth'), (240, 'price.changed', 'Starter'), (120, 'settings.changed', null), (45, 'announcement.sent', 'New: scheduled report emails'),
    (30, 'reminder.sent', null), (20, 'support.view_started', 'Core Club'), (20, 'support.view_ended', null), (7, 'trial.extended', 'FlexZone Studio')
  ) t(days, action, target) loop
    insert into public.platform_audit (at, actor_user, actor_name, actor_role, action, target, details)
    values (now() - make_interval(days => act.days), maya, 'Maya', 'Super admin', act.action, act.target, '{}');
  end loop;

  -- A ticket from Muscle Hub, waiting on HQ.
  insert into public.support_tickets (gym_id, subject, priority, status, raised_by)
  select g2.id, 'How do I pay by bank transfer?', 'high', 'open', st.id
  from public.gyms g2 join public.staff st on st.gym_id = g2.id and st.role = 'owner' where g2.slug = 'musclehub';
  insert into public.support_messages (ticket_id, from_hq, author_name, body)
  select t.id, false, 'Rajesh V', 'Our invoice is overdue. Please share the bank details so we can pay today.' from public.support_tickets t where t.subject = 'How do I pay by bank transfer?';
end $demo$;
