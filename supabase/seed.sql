-- Demo gym from the prototype (BUILD-SPEC §16). Dates are relative to "today" in the gym timezone so
-- every status still shows whenever you seed. LOCAL ONLY: all demo staff use password GymPulse@2026.
set check_function_bodies = off;

do $seed$
declare
  g uuid := '10000000-0000-0000-0000-000000000001';
  b1 uuid := '20000000-0000-0000-0000-000000000001'; -- Iron Temple Fitness, Kadavanthra
  b2 uuid := '20000000-0000-0000-0000-000000000002'; -- Iron Temple Ladies, Edappally
  b3 uuid := '20000000-0000-0000-0000-000000000003'; -- PowerHouse Gym, Kakkanad
  today date;
  p_month uuid := '30000000-0000-0000-0000-000000000001';
  p_quarter uuid := '30000000-0000-0000-0000-000000000002';
  p_half uuid := '30000000-0000-0000-0000-000000000003';
  p_year uuid := '30000000-0000-0000-0000-000000000004';
  p_pt uuid := '30000000-0000-0000-0000-000000000005';
  p_locker uuid := '30000000-0000-0000-0000-000000000006';
  p_diet uuid := '30000000-0000-0000-0000-000000000007';
  pw text := extensions.crypt('GymPulse@2026', extensions.gen_salt('bf'));
  s record; m record;
  sid uuid; uid uuid; mid uuid; msid uuid;
  first_names text[] := array['Arun','Akhil','Anu','Athira','Bibin','Deepa','Fahad','Gokul','Hari','Irfan','Jithin','Keerthana','Lakshmi','Meera','Nandu','Navya','Nithin','Parvathy','Rohit','Sachin','Shabna','Sreejith','Sruthi','Tessa','Varun','Vineeth','Yamuna','Zainab','Abhijith','Reshmi','Manu','Nisha','Sanjay','Liya','Basil','Gopika','Ashwin','Neha','Jasna','Kevin'];
  initials text[] := array['A.','B.','C.','D.','G.','J.','K.','M.','N.','P.','R.','S.','T.','V.'];
  plans uuid[]; prices int[] := array[150000, 399900, 749900, 1299900]; months int[] := array[1,3,6,12];
  tname text; i int; k int; d date; pi int; br uuid; ends date; starts date; seq int := 0; rseq int := 0; fy text;
begin
  perform setseed(0.42);

  insert into public.gyms (id, slug, name, short_name, tagline, phone, whatsapp, address, member_no_prefix, weekly_off, grace_days, devices_per_code, member_color, trainer_color, member_theme, trainer_theme, owner_pin_hash, trial_ends_at, status)
  values (g, 'irontemple', 'Iron Temple Fitness', 'Iron Temple', 'Stronger every visit', '+919847000001', '+919847000001', 'Kadavanthra, Kochi', 'IT', '{0}', 7, 2, '#16181D', '#7C5CFF', 'light', 'dark',
          extensions.crypt('2468', extensions.gen_salt('bf')), null, 'active');
  -- Update 1.1: the demo gym is on Pro (three branches and room to add more in tests).
  update public.gym_subscriptions set plan_id = (select id from public.platform_plans where name = 'Pro'), price_paise = 4999000 where gym_id = g;
  today := public.gym_today(g);
  fy := case when extract(month from today) >= 4 then to_char(today, 'YY') || '-' || to_char(today + interval '1 year', 'YY')
             else to_char(today - interval '1 year', 'YY') || '-' || to_char(today, 'YY') end;

  insert into public.branches (id, gym_id, name, area, audience, hours, code) values
    (b1, g, 'Iron Temple Fitness', 'Kadavanthra', 'unisex', '5–11 am, 4–10 pm', 'KDV'),
    (b2, g, 'Iron Temple Ladies', 'Edappally', 'women', '6–11 am, 4–9 pm', 'EDP'),
    (b3, g, 'PowerHouse Gym', 'Kakkanad', 'unisex', '5:30–11 am, 4:30–10:30 pm', 'KKN');

  -- Holidays (dates per spec, rolled forward if already past)
  insert into public.holidays (gym_id, day, name, half_day) values
    (g, make_date(2026,12,25), 'Christmas', false),
    (g, make_date(2027,1,1), 'New Year', true),
    (g, make_date(2027,1,26), 'Republic Day', false),
    (g, make_date(2027,4,14), 'Vishu', false);

  insert into public.plans (id, gym_id, name, kind, price_paise, duration_months, sessions, per_month, sort) values
    (p_month, g, 'Monthly', 'membership', 150000, 1, null, false, 1),
    (p_quarter, g, 'Quarterly', 'membership', 399900, 3, null, false, 2),
    (p_half, g, 'Half-yearly', 'membership', 749900, 6, null, false, 3),
    (p_year, g, 'Yearly', 'membership', 1299900, 12, null, false, 4),
    (p_pt, g, 'PT 12 sessions', 'pt', 600000, null, 12, false, 5),
    (p_locker, g, 'Locker', 'addon', 30000, null, null, true, 6),
    (p_diet, g, 'Diet plan', 'addon', 50000, null, null, true, 7);
  plans := array[p_month, p_quarter, p_half, p_year];

  insert into public.offers (gym_id, name, description, kind, value, active) values
    (g, 'New Year 10% off', '10% off any membership in January', 'percent', 10, true),
    (g, 'Refer a friend', '15 free days for you and your friend', 'free_days', 15, true),
    (g, 'Students 15%', 'With a valid college ID', 'percent', 15, false),
    (g, 'Couple 20%', 'Two memberships together', 'percent', 20, false);

  -- Staff: (name, phone, email, role, perms, branches, shift)
  for s in select * from (values
    ('Anand', '+919847000001', 'anand@irontemple.in', 'owner', '{}'::text[], array[b1,b2,b3], 'General'),
    ('Reshma K.', '+919447011223', 'reshma@irontemple.in', 'front_desk', '{collect,members,codes,checkin,checklists,leads}'::text[], array[b1], 'Morning'),
    ('Vishnu M.', '+919895044210', null, 'trainer', '{workouts,members,collect,codes,checklists,events}'::text[], array[b1], 'Morning'),
    ('Neethu S.', '+919048077351', 'neethu@irontemple.in', 'trainer', '{workouts,members,codes,checklists,events}'::text[], array[b1,b2], 'Evening'),
    ('Akhil R.', '+919744028816', null, 'trainer', '{workouts,checklists}'::text[], array[b3], 'Evening'),
    ('Manoj', '+918113090457', null, 'housekeeping', '{checklists}'::text[], array[b1], 'Split'),
    ('Divya Nair', '+919946055102', 'divya@irontemple.in', 'manager', '{collect,members,codes,checkin,checklists,leads,announce,events,reports,expenses,staff}'::text[], array[b2], 'General')
  ) as t(name, phone, email, role, perms, brs, shift)
  loop
    sid := gen_random_uuid(); uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
            coalesce(s.email, 's-' || sid || '@staff.gympulse.invalid'), pw, now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('name', s.name, 'kind', 'staff'));
    insert into auth.identities (provider_id, user_id, identity_data, provider)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', coalesce(s.email, 's-' || sid || '@staff.gympulse.invalid')), 'email');
    insert into public.staff (id, gym_id, user_id, name, phone, email, role, permissions, status, shift, pay_type, pay_amount_paise, certifications, specialities, languages, bio, home_branch_id)
    values (sid, g, uid, s.name, s.phone, s.email, s.role::public.staff_role, s.perms, 'active', s.shift,
            'monthly', case s.role when 'owner' then null when 'trainer' then 2800000 else 1800000 end,
            case when s.role = 'trainer' then 'ACE CPT' end,
            case s.name when 'Neethu S.' then 'Fat loss, women''s strength' when 'Vishnu M.' then 'Strength, powerlifting' when 'Akhil R.' then 'Muscle gain' end,
            case when s.role = 'trainer' then 'English, Malayalam' end,
            case when s.role = 'trainer' then 'Here to help you train safely and stay consistent.' end,
            case when s.role = 'trainer' then s.brs[1] end);
    insert into public.staff_branches (staff_id, branch_id) select sid, unnest(s.brs);
  end loop;
  -- Reshma was given the temporary password at hand-over and must set her own at first sign-in.
  update public.staff st set must_change_password = true, temp_password_hash = md5(u.encrypted_password)
    from auth.users u where u.id = st.user_id and st.name = 'Reshma K.';
  update public.branches set manager_staff_id = (select id from public.staff where name = 'Reshma K.') where id = b1;
  update public.branches set manager_staff_id = (select id from public.staff where name = 'Divya Nair') where id = b2;

  -- The ten prototype members (plus trainer Neethu as a member): (no, name, phone, gender, branch, plan, ends offset, balance, trainer, code, devices, health, goal, weight, freeze)
  for m in select * from (values
    ('IT-1001', 'Aparna R.', '+919446022871', 'female', b1, p_year, 196, 0, 'Neethu S.', '418203', 1, '{Knee pain}'::text[], 'Fat loss', 76.2, false, true),
    ('IT-1101', 'Sneha Menon', '+919847011023', 'female', b2, p_month, 19, 150000, null, '552910', 1, '{}'::text[], 'Stay fit', 61.0, false, false),
    ('IT-1044', 'Kiran Das', '+919020088341', 'male', b1, p_quarter, 5, 0, 'Vishnu M.', '903114', 2, '{}'::text[], 'Muscle gain', 72.0, false, false),
    ('IT-1087', 'Divya P.', '+919447055120', 'female', b2, p_month, -5, 0, null, '660472', 1, '{}'::text[], 'Fat loss', 64.5, false, false),
    ('IT-1031', 'Ajay K.', '+919495061200', 'male', b1, p_month, 9, 250000, 'Vishnu M.', '271846', 1, '{Back pain}'::text[], 'Fat loss', 88.0, false, true),
    ('IT-0962', 'Joel Mathew', '+919745022981', 'male', b1, p_quarter, -19, 0, null, '551199', 0, '{}'::text[], 'Stay fit', 70.0, false, false),
    ('IT-1015', 'Mohammed A.', '+919961044102', 'male', b1, p_half, 83, 0, 'Vishnu M.', '734055', 1, '{}'::text[], 'Strength', 81.0, false, true),
    ('IT-1056', 'Rahul S.', '+919846077231', 'male', b1, p_quarter, 52, 0, 'Vishnu M.', '118520', 1, '{}'::text[], 'Muscle gain', 74.0, false, false),
    ('IT-1120', 'Anjali V.', '+918129033456', 'female', b2, p_month, 27, 0, 'Neethu S.', '271847', 1, '{Diabetes}'::text[], 'Fat loss', 69.0, false, true),
    ('IT-1098', 'Fathima N.', '+919048021567', 'female', b3, p_month, 11, 0, null, '331209', 1, '{}'::text[], 'Stay fit', 58.0, true, false),
    -- Trainer Neethu also trains here as a member: shows the "Open as" chooser.
    ('IT-9001', 'Neethu S.', '+919048077351', 'female', b1, p_quarter, 90, 0, null, '246810', 0, '{}'::text[], 'Strength', 60.0, false, false)
  ) as t(no, name, phone, gender, br, plan, ends_off, balance, trainer, code, devices, health, goal, weight, frozen, pt)
  loop
    mid := gen_random_uuid(); uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'm-' || mid || '@members.gympulse.invalid', now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('name', m.name, 'kind', 'member'));
    insert into public.members (id, gym_id, branch_id, member_no, user_id, name, phone, gender, dob, height_cm, weight_kg, goal, level, health_notes, emergency_contact, preferred_time, days_per_week, trainer_id, onboarded_at, joined_on)
    values (mid, g, m.br, m.no, uid, m.name, m.phone, m.gender, make_date(1990 + (random()*12)::int, 1 + (random()*11)::int, 1 + (random()*27)::int),
            case when m.gender = 'male' then 175 else 162 end, m.weight, m.goal, 'Intermediate', m.health, 'Parent · +919847099999', 'Evening', 4,
            (select id from public.staff where name = m.trainer), now() - interval '40 days', today - 200);
    select months[array_position(plans, m.plan)] into k;
    ends := today + m.ends_off; starts := (ends - make_interval(months => k))::date + 1;
    msid := gen_random_uuid();
    insert into public.memberships (id, gym_id, member_id, plan_id, starts_on, ends_on, price_paise, state, frozen_from, frozen_to, pt_sessions_total, pt_sessions_used, addons)
    values (msid, g, mid, m.plan, starts, ends, prices[array_position(plans, m.plan)] + case when m.pt then 600000 else 0 end,
            case when m.frozen then 'frozen' else 'active' end::public.membership_state,
            case when m.frozen then today - 3 end, case when m.frozen then today + 12 end,
            case when m.pt then 12 else 0 end, case when m.pt then 5 else 0 end, '[]');
    if prices[array_position(plans, m.plan)] + (case when m.pt then 600000 else 0 end) - m.balance > 0 then
      rseq := rseq + 1;
      insert into public.payments (gym_id, branch_id, member_id, membership_id, amount_paise, method, received_on, received_by, receipt_no)
      values (g, m.br, mid, msid, prices[array_position(plans, m.plan)] + (case when m.pt then 600000 else 0 end) - m.balance,
              'upi', starts, (select id from public.staff where name = 'Reshma K.'), format('IT/%s/%s', fy, lpad(rseq::text, 6, '0')));
    end if;
    if m.code is not null then
      insert into public.member_codes (gym_id, member_id, code_hash, last2, created_by)
      values (g, mid, extensions.crypt(m.code, extensions.gen_salt('bf')), right(m.code, 2), (select id from public.staff where name = 'Reshma K.'));
    end if;
    for k in 1..m.devices loop
      insert into public.member_devices (member_id, device_id, label) values (mid, 'seed-device-' || k || '-' || m.no, case k when 1 then 'Android · Chrome' else 'iPhone · Safari' end);
    end loop;
  end loop;

  -- ~300 generated members across branches
  for i in 1..300 loop
    mid := gen_random_uuid();
    br := case when i % 10 < 6 then b1 when i % 10 < 8 then b2 else b3 end;
    pi := 1 + (random() * 3)::int;
    ends := today + (-40 + (random() * 300)::int);
    starts := (ends - make_interval(months => months[pi]))::date + 1;
    tname := case when random() >= 0.4 then null when br = b1 then (case when random() < .5 then 'Vishnu M.' else 'Neethu S.' end) when br = b2 then 'Neethu S.' else 'Akhil R.' end;
    insert into public.members (id, gym_id, branch_id, member_no, name, phone, gender, goal, trainer_id, joined_on, onboarded_at, on_leaderboard)
    values (mid, g, br, 'IT-' || (2000 + i),
            first_names[1 + (random() * (array_length(first_names,1) - 1))::int] || ' ' || initials[1 + (random() * (array_length(initials,1) - 1))::int],
            '+9197' || lpad((10000000 + i * 37)::text, 8, '0'),
            case when br = b2 then 'female' when random() < 0.6 then 'male' else 'female' end,
            (array['Fat loss','Muscle gain','Strength','Stay fit'])[1 + (random()*3)::int],
            (select id from public.staff where name = tname),
            least(starts, today - 30), now() - interval '20 days', random() < 0.85);
    msid := gen_random_uuid();
    insert into public.memberships (id, gym_id, member_id, plan_id, starts_on, ends_on, price_paise)
    values (msid, g, mid, plans[pi], starts, ends, prices[pi]);
    rseq := rseq + 1;
    insert into public.payments (gym_id, branch_id, member_id, membership_id, amount_paise, method, received_on, received_by, receipt_no)
    values (g, br, mid, msid, case when random() < 0.08 then prices[pi] / 2 else prices[pi] end,
            (array['upi','upi','upi','cash','card'])[1 + (random()*4)::int]::public.pay_method,
            greatest(starts, today - 59), (select id from public.staff where name = 'Reshma K.'), format('IT/%s/%s', fy, lpad(rseq::text, 6, '0')));
  end loop;
  insert into public.counters (gym_id, key, value) values (g, 'member', 2300), (g, 'receipt:' || fy, rseq);

  -- ~60 days of check-ins (never on weekly off / full-day holidays)
  for d in select generate_series(today - 59, today, interval '1 day')::date loop
    continue when public.is_closed_day(g, null, d);
    insert into public.checkins (gym_id, branch_id, member_id, at, day, method)
    select g, mm.branch_id, mm.id,
           (d + make_interval(hours => (array[5,6,6,7,7,8,17,18,18,19,19,20])[1 + (random()*11)::int], mins => (random()*59)::int))::timestamp at time zone 'Asia/Kolkata',
           d, (case when random() < 0.85 then 'qr' else 'desk' end)::public.checkin_method
    from public.members mm
    join public.member_status_v sv on sv.member_id = mm.id
    where mm.gym_id = g and sv.status <> 'inactive' and random() < 0.45
      and not (d = today and random() < 0.6);
  end loop;

  -- Leads (all stages)
  insert into public.leads (gym_id, branch_id, name, phone, source, goal, gender, age_band, preferred_time, temperature, stage, lost_reason, follow_up_on, assigned_to) values
    (g, b1, 'Nikhil T.', '+919895011111', 'Instagram', 'Muscle gain', 'male', '18–25', 'Evening', 'hot', 'new', null, today, (select id from public.staff where name = 'Reshma K.')),
    (g, b1, 'Rinu P.', '+919447022222', 'Walk-in', 'Fat loss', 'female', '25–35', 'Morning', 'warm', 'contacted', null, today + 1, (select id from public.staff where name = 'Reshma K.')),
    (g, b1, 'Ameen B.', '+919037033333', 'Referral', 'Stay fit', 'male', '25–35', 'Evening', 'warm', 'trial', null, today + 3, (select id from public.staff where name = 'Reshma K.')),
    (g, b2, 'Sara J.', '+918129044444', 'Google', 'Fat loss', 'female', '35–45', 'Morning', 'hot', 'trial', null, today, (select id from public.staff where name = 'Divya Nair')),
    (g, b1, 'Arjun N.', '+919846055555', 'Walk-in', 'Strength', 'male', '25–35', 'Evening', 'hot', 'joined', null, null, (select id from public.staff where name = 'Reshma K.')),
    (g, b1, 'Hrithik V.', '+919961066666', 'Instagram', 'Muscle gain', 'male', '18–25', 'Evening', 'cold', 'lost', 'Price', null, null);

  insert into public.events (gym_id, branch_id, name, kind, starts_on, ends_on, fee_paise, categories, description, published, created_by) values
    (g, null, 'Deadlift Day', 'Strength competition', make_date(2027,1,12), null, 30000, '{Men 60–80 kg,Men 80+ kg,Women open}', 'Three attempts each. Trophy for the top 3 in each class.', true, (select id from public.staff where name = 'Anand')),
    (g, null, '10,000 Steps December', 'Challenge', make_date(2026,12,1), make_date(2026,12,31), 0, '{Everyone}', 'Hit 10k steps a day. Top 10 win a free month.', true, (select id from public.staff where name = 'Anand'));
  insert into public.event_registrations (event_id, member_id, category, paid, approved)
  select e.id, (select id from public.members where member_no = 'IT-1044'), 'Men 60–80 kg', false, false from public.events e where e.name = 'Deadlift Day';

  insert into public.announcements (gym_id, title, body, audience, send_at, sent_at, reach, created_by) values
    (g, 'Gym closed on 25 Dec', 'Merry Christmas! Streaks are safe.', 'all_members', now() - interval '3 days', now() - interval '3 days', 312, (select id from public.staff where name = 'Anand'));

  insert into public.issues (gym_id, branch_id, member_id, area, text, status, assigned_to) values
    (g, b1, (select id from public.members where member_no = 'IT-1001'), 'equipment', 'Treadmill 3 belt slipping', 'open', null),
    (g, b1, (select id from public.members where member_no = 'IT-1056'), 'cleanliness', 'Men''s washroom tap leaking', 'assigned', (select id from public.staff where name = 'Manoj'));
  insert into public.ratings (gym_id, member_id, stars, text) values
    (g, (select id from public.members where member_no = 'IT-1015'), 5, 'Great trainers, clean floor.'),
    (g, (select id from public.members where member_no = 'IT-1101'), 3, 'Too crowded at 7 pm.');

  insert into public.expenses (gym_id, branch_id, category, amount_paise, spent_on, note) values
    (g, b1, 'Rent', 8500000, date_trunc('month', today)::date, 'Kadavanthra building'),
    (g, null, 'Salaries', 14200000, date_trunc('month', today)::date, '11 staff'),
    (g, b1, 'Electricity', 1840000, date_trunc('month', today)::date + 2, 'KSEB'),
    (g, b1, 'Equipment', 2200000, date_trunc('month', today)::date + 4, 'Cable machine repair'),
    (g, null, 'Marketing', 600000, date_trunc('month', today)::date + 6, 'Instagram ads');

  insert into public.checklist_tasks (gym_id, branch_id, name, slot, assignee_role, assignee_staff, proof, sort) values
    (g, b1, 'Lights, AC and music on', 'opening', 'trainer', null, 'qr', 1),
    (g, b1, 'Cables, pins and benches safe', 'opening', 'trainer', null, 'qr', 2),
    (g, b1, 'Dumbbells racked', 'opening', 'trainer', null, 'photo', 3),
    (g, b1, 'Washrooms clean and stocked', 'opening', null, (select id from public.staff where name = 'Manoj'), 'photo', 4),
    (g, b1, 'Mop gym floor', 'midday', null, (select id from public.staff where name = 'Manoj'), 'photo', 5),
    (g, b1, 'Restock towels', 'midday', 'front_desk', null, 'qr', 6),
    (g, b1, 'Empty all bins', 'closing', null, (select id from public.staff where name = 'Manoj'), 'none', 7),
    (g, b1, 'Lights, AC off and doors locked', 'closing', 'trainer', null, 'qr', 8);
  insert into public.checklist_done (task_id, day, done_by)
  select t.id, today, case when t.assignee_staff is not null then t.assignee_staff else (select id from public.staff where name = 'Vishnu M.') end
  from public.checklist_tasks t where t.name in ('Lights, AC and music on', 'Washrooms clean and stocked');
end
$seed$;

-- Global exercise library (gym_id null)
insert into public.exercises (name, muscles, equipment) values
('Back squat','{quads,glutes,hamstrings,core}','Barbell'),('Front squat','{quads,glutes,core}','Barbell'),('Goblet squat','{quads,glutes}','Dumbbell'),
('Leg press','{quads,glutes}','Machine'),('Hack squat','{quads,glutes}','Machine'),('Bulgarian split squat','{quads,glutes}','Dumbbell'),
('Walking lunge','{quads,glutes,hamstrings}','Dumbbell'),('Reverse lunge','{quads,glutes}','Dumbbell'),('Step-up','{quads,glutes}','Dumbbell'),
('Leg extension','{quads}','Machine'),('Lying leg curl','{hamstrings}','Machine'),('Seated leg curl','{hamstrings}','Machine'),
('Romanian deadlift','{hamstrings,glutes,back}','Barbell'),('Deadlift','{hamstrings,glutes,back,core}','Barbell'),('Sumo deadlift','{glutes,quads,hamstrings,back}','Barbell'),
('Hip thrust','{glutes,hamstrings}','Barbell'),('Glute bridge','{glutes,hamstrings}','Bodyweight'),('Cable kickback','{glutes}','Cable'),
('Hip abduction','{glutes}','Machine'),('Standing calf raise','{calves}','Machine'),('Seated calf raise','{calves}','Machine'),
('Bench press','{chest,triceps,shoulders}','Barbell'),('Incline bench press','{chest,shoulders,triceps}','Barbell'),('Dumbbell bench press','{chest,triceps,shoulders}','Dumbbell'),
('Incline dumbbell press','{chest,shoulders,triceps}','Dumbbell'),('Decline bench press','{chest,triceps}','Barbell'),('Chest fly machine','{chest}','Machine'),
('Cable crossover','{chest}','Cable'),('Dumbbell fly','{chest}','Dumbbell'),('Push-up','{chest,triceps,shoulders,core}','Bodyweight'),
('Chest dip','{chest,triceps}','Bodyweight'),('Machine chest press','{chest,triceps}','Machine'),('Pull-up','{back,biceps}','Bodyweight'),
('Chin-up','{back,biceps}','Bodyweight'),('Lat pulldown','{back,biceps}','Cable'),('Close-grip pulldown','{back,biceps}','Cable'),
('Seated cable row','{back,biceps}','Cable'),('Barbell row','{back,biceps}','Barbell'),('One-arm dumbbell row','{back,biceps}','Dumbbell'),
('T-bar row','{back,biceps}','Machine'),('Chest-supported row','{back,biceps}','Machine'),('Straight-arm pulldown','{back}','Cable'),
('Back extension','{back,glutes,hamstrings}','Bodyweight'),('Face pull','{shoulders,back}','Cable'),('Overhead press','{shoulders,triceps}','Barbell'),
('Seated dumbbell press','{shoulders,triceps}','Dumbbell'),('Arnold press','{shoulders,triceps}','Dumbbell'),('Machine shoulder press','{shoulders,triceps}','Machine'),
('Lateral raise','{shoulders}','Dumbbell'),('Cable lateral raise','{shoulders}','Cable'),('Rear delt fly','{shoulders,back}','Dumbbell'),
('Front raise','{shoulders}','Dumbbell'),('Upright row','{shoulders}','Barbell'),('Shrug','{back,shoulders}','Dumbbell'),
('Barbell curl','{biceps}','Barbell'),('Dumbbell curl','{biceps}','Dumbbell'),('Hammer curl','{biceps}','Dumbbell'),
('Preacher curl','{biceps}','Machine'),('Cable curl','{biceps}','Cable'),('Incline dumbbell curl','{biceps}','Dumbbell'),
('Concentration curl','{biceps}','Dumbbell'),('Triceps pushdown','{triceps}','Cable'),('Rope pushdown','{triceps}','Cable'),
('Overhead triceps extension','{triceps}','Dumbbell'),('Skull crusher','{triceps}','Barbell'),('Close-grip bench press','{triceps,chest}','Barbell'),
('Bench dip','{triceps}','Bodyweight'),('Plank','{core}','Bodyweight'),('Side plank','{core}','Bodyweight'),
('Crunch','{core}','Bodyweight'),('Hanging leg raise','{core}','Bodyweight'),('Cable crunch','{core}','Cable'),
('Russian twist','{core}','Bodyweight'),('Ab wheel rollout','{core}','Equipment'),('Dead bug','{core}','Bodyweight'),
('Mountain climber','{core,shoulders}','Bodyweight'),('Farmer''s carry','{core,back,shoulders}','Dumbbell'),('Kettlebell swing','{glutes,hamstrings,back}','Kettlebell'),
('Burpee','{quads,chest,core}','Bodyweight'),('Box jump','{quads,glutes,calves}','Box'),('Treadmill walk','{calves,quads}','Cardio'),
('Cycling','{quads,calves}','Cardio'),('Rowing machine','{back,quads,biceps}','Cardio'),('Skipping','{calves}','Rope');

-- Member app demo data (Phase 4): Aparna's trainer plan and diet from Neethu, two weeks of workout logs, weekly weights.
do $$
declare
  g uuid := (select id from public.gyms where slug = 'irontemple');
  m uuid := (select id from public.members where member_no = 'IT-1001');
  tr uuid := (select id from public.staff where name = 'Neethu S.');
  today date := public.gym_today((select id from public.gyms where slug = 'irontemple'));
  wp uuid; dp uuid; d uuid; lg uuid; i int; k int;
  days text[] := array['Push', 'Leg day', 'Pull', 'Intervals'];
  items jsonb := '{
    "Push": [["Bench press",3,"10"],["Overhead press",3,"10"],["Incline dumbbell press",3,"12"],["Triceps pushdown",3,"12"]],
    "Leg day": [["Back squat",3,"10"],["Romanian deadlift",3,"10"],["Walking lunge",3,"12"],["Leg press",3,"12"],["Standing calf raise",3,"15"]],
    "Pull": [["Lat pulldown",3,"10"],["Seated cable row",3,"10"],["Face pull",3,"15"],["Dumbbell curl",3,"12"]],
    "Intervals": [["Treadmill walk",1,"20 min"],["Kettlebell swing",4,"15"],["Mountain climber",3,"30 s"],["Plank",3,"45 s"]]}';
  it jsonb; logs int[] := array[12, 10, 7, 5, 2]; base numeric;
begin
  insert into public.workout_plans (gym_id, member_id, author, created_by_staff, name, goal, notes, updated_at)
  values (g, m, 'trainer', tr, '28 days · fat loss', 'Fat loss', 'Go easy on the knee: no deep squats, stop if it hurts.', now() - interval '8 days')
  returning id into wp;
  for i in 1..4 loop
    insert into public.workout_days (plan_id, idx, name) values (wp, i - 1, days[i]) returning id into d;
    k := 0;
    for it in select * from jsonb_array_elements(items->days[i]) loop
      insert into public.workout_items (day_id, idx, exercise_id, exercise_name, sets, reps)
      values (d, k, (select e.id from public.exercises e where e.gym_id is null and e.name = it->>0), it->>0, (it->>1)::int, it->>2);
      k := k + 1;
    end loop;
  end loop;

  insert into public.diet_plans (gym_id, member_id, author, created_by_staff, name, kcal_target, notes, updated_at)
  values (g, m, 'trainer', tr, 'Fat loss · 1,600 kcal', 1600, 'Drink 8 glasses of water.', now() - interval '8 days') returning id into dp;
  insert into public.diet_meals (plan_id, meal, items) values
    (dp, 'breakfast', '{Oats with milk,1 banana,2 boiled eggs}'), (dp, 'lunch', '{2 chapati,Dal,Vegetable thoran,Curd}'),
    (dp, 'snack', '{Sprouts salad,Black coffee}'), (dp, 'dinner', '{Grilled fish,Salad,1 cup rice}');

  -- Five finished workouts cycling through the plan (Push, Leg day, Pull, Intervals, Push): today's is Leg day.
  for i in 1..5 loop
    select wd.id into d from public.workout_days wd where wd.plan_id = wp and wd.idx = (i - 1) % 4;
    insert into public.workout_logs (member_id, day_id, day, finished_at) values (m, d, today - logs[i], (today - logs[i]) + time '07:40')
    returning id into lg;
    for it in select * from jsonb_array_elements(items->days[((i - 1) % 4) + 1]) loop
      base := case it->>0 when 'Back squat' then 60 when 'Romanian deadlift' then 50 when 'Leg press' then 120 when 'Bench press' then 30
                when 'Overhead press' then 20 when 'Lat pulldown' then 35 when 'Seated cable row' then 35 when 'Standing calf raise' then 40 else 10 end;
      for k in 1..(it->>1)::int loop
        insert into public.set_logs (log_id, exercise_name, exercise_id, set_no, reps, weight_kg, done)
        values (lg, it->>0, (select e.id from public.exercises e where e.gym_id is null and e.name = it->>0), k,
                case when it->>2 ~ '^\d+$' then (it->>2)::int - (k - 1) end, base + case when k > 1 then 5 else 0 end, true);
      end loop;
    end loop;
  end loop;

  insert into public.body_metrics (member_id, day, weight_kg, waist_cm)
  select m, today - (w * 7), 76.2 + w * 0.4, 84 + w * 0.5 from generate_series(1, 6) w;
end $$;

-- Trainer app demo data (Phase 5): Neethu's PT sessions today (one done, two coming), a missed one this week,
-- a workout template, and Manoj owns the washroom task.
do $$
declare
  g uuid := (select id from public.gyms where slug = 'irontemple');
  tz text := (select timezone from public.gyms where slug = 'irontemple');
  tr uuid := (select id from public.staff where name = 'Neethu S.');
  today date := public.gym_today((select id from public.gyms where slug = 'irontemple'));
  wp uuid; d uuid; i int; k int; it jsonb;
  days text[] := array['Full body A', 'Full body B', 'Full body C'];
  items jsonb := '{
    "Full body A": [["Goblet squat",3,"12"],["Push-up",3,"10"],["Lat pulldown",3,"12"],["Plank",3,"30 s"]],
    "Full body B": [["Leg press",3,"12"],["Dumbbell bench press",3,"10"],["Seated cable row",3,"12"],["Dead bug",3,"10"]],
    "Full body C": [["Walking lunge",3,"10"],["Overhead press",3,"10"],["Dumbbell row",3,"10"],["Treadmill walk",1,"15 min"]]}';
begin
  insert into public.pt_sessions (gym_id, trainer_id, member_id, starts_at, status) values
    (g, tr, (select id from public.members where member_no = 'IT-1001'), (today + time '06:30') at time zone tz, 'done'),
    (g, tr, (select id from public.members where member_no = 'IT-1120'), (today + time '18:00') at time zone tz, 'scheduled'),
    (g, tr, (select id from public.members where member_no = 'IT-2001'), (today + time '19:30') at time zone tz, 'scheduled'),
    (g, tr, (select id from public.members where member_no = 'IT-2050'), (today - 3 + time '18:00') at time zone tz, 'missed'),
    (g, tr, (select id from public.members where member_no = 'IT-1120'), (today + 2 + time '18:00') at time zone tz, 'scheduled');

  insert into public.workout_plans (gym_id, member_id, author, created_by_staff, name, goal)
  values (g, null, 'trainer', tr, 'Beginner full body · 3 days', 'Stay fit') returning id into wp;
  for i in 1..3 loop
    insert into public.workout_days (plan_id, idx, name) values (wp, i - 1, days[i]) returning id into d;
    k := 0;
    for it in select * from jsonb_array_elements(items->days[i]) loop
      insert into public.workout_items (day_id, idx, exercise_id, exercise_name, sets, reps)
      values (d, k, (select e.id from public.exercises e where e.gym_id is null and e.name = it->>0), it->>0, (it->>1)::int, it->>2);
      k := k + 1;
    end loop;
  end loop;

  update public.checklist_tasks set assignee_staff = (select id from public.staff where name = 'Manoj'), assignee_role = null
  where name = 'Washrooms clean and stocked';
end $$;
