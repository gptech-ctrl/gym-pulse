-- Phase 8: a member's data on request (BUILD-SPEC §17 Phase 8). Owner only. Export = everything the gym holds
-- about the member, as JSON. Forget = personal data removed; money records (memberships, payments, receipts) and
-- visit counts stay for the gym's accounts, under "Deleted member".

create or replace function public.member_export(p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; r jsonb;
begin
  select * into m from public.members where id = p_member;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  r := jsonb_build_object(
    'exported_at', now(),
    'gym', (select g.name from public.gyms g where g.id = m.gym_id),
    'profile', to_jsonb(m) - array['user_id', 'gym_id', 'created_by', 'lead_id', 'photo_path', 'notify', 'theme'],
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('plan', p.name, 'starts_on', ms.starts_on, 'ends_on', ms.ends_on, 'price_paise', ms.price_paise,
                       'discount_paise', ms.discount_paise, 'state', ms.state, 'frozen_from', ms.frozen_from, 'frozen_to', ms.frozen_to) order by ms.starts_on)
                     from public.memberships ms join public.plans p on p.id = ms.plan_id where ms.member_id = m.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('receipt_no', y.receipt_no, 'received_on', y.received_on, 'amount_paise', y.amount_paise,
                       'method', y.method, 'voided', y.voided_at is not null) order by y.received_on)
                     from public.payments y where y.member_id = m.id), '[]'),
    'checkins', coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'method', c.method) order by c.at) from public.checkins c where c.member_id = m.id), '[]'),
    'pt_sessions', coalesce((select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'status', s.status) order by s.starts_at) from public.pt_sessions s where s.member_id = m.id), '[]'),
    'workouts', coalesce((select jsonb_agg(jsonb_build_object('day', l.day, 'finished_at', l.finished_at,
                       'sets', (select coalesce(jsonb_agg(jsonb_build_object('exercise', s.exercise_name, 'set', s.set_no, 'reps', s.reps, 'kg', s.weight_kg) order by s.exercise_name, s.set_no), '[]')
                                from public.set_logs s where s.log_id = l.id)) order by l.day)
                     from public.workout_logs l where l.member_id = m.id), '[]'),
    'body', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'weight_kg', b.weight_kg, 'waist_cm', b.waist_cm, 'body_fat_pct', b.body_fat_pct) order by b.day)
                     from public.body_metrics b where b.member_id = m.id), '[]'),
    'diet', jsonb_build_object(
      'meals', coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'meal', x.meal, 'done', x.done) order by x.day) from public.meal_logs x where x.member_id = m.id), '[]'),
      'water', coalesce((select jsonb_agg(jsonb_build_object('day', w.day, 'glasses', w.glasses) order by w.day) from public.water_logs w where w.member_id = m.id), '[]')),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event', e.name, 'starts_on', e.starts_on, 'category', er.category, 'paid', er.paid, 'approved', er.approved))
                     from public.event_registrations er join public.events e on e.id = er.event_id where er.member_id = m.id), '[]'),
    'feedback', jsonb_build_object(
      'ratings', coalesce((select jsonb_agg(jsonb_build_object('stars', t.stars, 'text', t.text, 'reply', t.reply, 'at', t.created_at)) from public.ratings t where t.member_id = m.id), '[]'),
      'issues', coalesce((select jsonb_agg(jsonb_build_object('area', i.area, 'text', i.text, 'status', i.status, 'at', i.created_at)) from public.issues i where i.member_id = m.id), '[]')));
  perform public.log_activity(m.gym_id, 'member.export', 'member', m.id, jsonb_build_object('member_no', m.member_no));
  return r;
end $$;

create or replace function public.member_forget(p_member uuid, p_pin text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare m public.members; pin_ok text;
begin
  select * into m from public.members where id = p_member for update;
  if m.id is null or not public.is_owner(m.gym_id) then perform public.forbid(); end if;
  pin_ok := public.check_owner_pin(m.gym_id, p_pin);
  if pin_ok <> 'ok' then return jsonb_build_object('error', pin_ok); end if;

  delete from public.member_codes where member_id = m.id;
  delete from public.member_devices where member_id = m.id;
  delete from public.code_requests where member_id = m.id;
  delete from public.approvals where member_id = m.id;
  delete from public.body_metrics where member_id = m.id;
  delete from public.workout_logs where member_id = m.id;
  delete from public.meal_logs where member_id = m.id;
  delete from public.water_logs where member_id = m.id;
  delete from public.workout_plans where member_id = m.id;
  delete from public.diet_plans where member_id = m.id;
  delete from public.member_calls where member_id = m.id;
  delete from public.automation_sent where member_id = m.id;
  delete from public.leads where member_id = m.id;
  update public.ratings set text = null, reply = null where member_id = m.id;
  update public.issues set member_id = null, photo_path = null where member_id = m.id;
  update public.pt_sessions set note = null where member_id = m.id;
  update public.activity_log set details = details - array['name', 'phone'] where entity = 'member' and entity_id = m.id;

  update public.members set
    name = 'Deleted member', phone = 'deleted-' || m.id, email = null, gender = null, dob = null, height_cm = null, weight_kg = null,
    goal = null, level = null, health_notes = '{}', emergency_contact = null, preferred_time = null, days_per_week = null,
    trainer_id = null, on_leaderboard = false, notify = '{}', theme = null, notes = null, photo_path = null, user_id = null, lead_id = null
  where id = m.id;
  -- Their app account (a member-only account; never one a staff row also uses). Inbox and push go with it.
  if m.user_id is not null and not exists (select 1 from public.staff s where s.user_id = m.user_id) then
    delete from auth.users where id = m.user_id;
  end if;

  perform public.log_activity(m.gym_id, 'member.forget', 'member', m.id, jsonb_build_object('member_no', m.member_no));
  return jsonb_build_object('ok', true);
end $$;
