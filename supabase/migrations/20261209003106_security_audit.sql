-- Security audit (December 2026).
-- 1. Plans: a plan for a member may only be written in that member's own gym (an owner of gym B could write into a
--    gym-A member's plan list). Templates (no member) are unchanged.
create or replace function public.can_write_plan(plan_gym uuid, plan_member uuid, plan_author text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (plan_member is null or exists (select 1 from public.members m where m.id = plan_member and m.gym_id = plan_gym))
     and ((plan_author = 'member' and plan_member is not null and plan_member = public.my_member_id())
       or (plan_author = 'trainer' and public.has_perm(plan_gym, 'workouts')
           and (plan_member is null or public.is_my_member(plan_member) or public.is_owner(plan_gym))))
$$;

-- 2. Sign-in limits: the gym-wide ceiling (300 failures an hour) is there to slow a spray across many phones, but it
--    also locked out every real member and the owner. It now holds back only sign-ins that prove nothing: a member on
--    a phone already registered to them, and a lookup of a real staff account, go on to the per-account and per-IP
--    limits, which still apply to everyone. Member sign-ins always pass a device ('' if none), so only staff lookups
--    pass null.
-- 3. Staff lookup: a contact email copied onto another staff row no longer captures the owner's sign-in.
drop function public.auth_rate_limited(uuid, text, inet);
create function public.auth_rate_limited(g uuid, ident text, ip inet, device text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.signin_attempts a
          where a.gym_id = g and a.phone = ident and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '15 minutes') >= 5
      or (select count(*) from public.signin_attempts a
          where a.gym_id = g and a.phone = ident and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 day') >= 15
      or ((select count(*) from public.signin_attempts a
          where a.gym_id = g and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 hour') >= 300
          and not exists (select 1 from public.members m join public.member_devices d on d.member_id = m.id
                          where m.gym_id = g and m.phone = ident and d.device_id = device and d.revoked_at is null)
          and not (device is null and exists (select 1 from public.staff s left join auth.users u on u.id = s.user_id
                          where s.gym_id = g and s.user_id is not null and s.status <> 'disabled'
                            and (s.phone = ident or lower(s.email) = ident or lower(u.email) = ident))))
      or (ip is not null and (select count(*) from public.signin_attempts a
          where a.ip = auth_rate_limited.ip and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 hour') >= 30)
$$;

create or replace function public.auth_member_signin(p_slug text, p_phone text, p_code text, p_device_id text, p_device_label text, p_ip inet)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; v_phone text := public.try_normalize_phone(p_phone); m public.members; c public.member_codes; live int; st public.member_status_v;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null then return jsonb_build_object('error', 'no_gym'); end if;
  if public.auth_rate_limited(g.id, v_phone, p_ip, coalesce(p_device_id, '')) then
    perform public.auth_record_attempt(p_slug, v_phone, p_ip, false, 'rate_limited');
    return jsonb_build_object('error', 'rate_limited');
  end if;

  -- Row lock: two new phones signing in at once must not both pass the device count.
  select * into m from public.members where gym_id = g.id and phone = v_phone for update;
  select * into c from public.member_codes where member_id = m.id and revoked_at is null;
  if c.id is null then
    -- Same bcrypt work as a real check, so response time doesn't reveal whether the phone is a member.
    perform extensions.crypt(coalesce(p_code, ''), '$2a$06$GymPulseConstantSaltForTiming.');
  end if;
  if m.id is null or c.id is null or coalesce(p_code, '') !~ '^\d{6}$' or extensions.crypt(p_code, c.code_hash) <> c.code_hash then
    perform public.auth_record_attempt(p_slug, v_phone, p_ip, false, 'wrong_code');
    return jsonb_build_object('error', 'wrong_code');
  end if;

  if not public.member_can_use_app(m.id) then
    select * into st from public.member_status_v where member_id = m.id;
    perform public.auth_record_attempt(p_slug, v_phone, p_ip, false, 'expired');
    return jsonb_build_object('error', 'expired', 'ends_on', st.ends_on, 'gym_phone', g.phone, 'whatsapp', g.whatsapp);
  end if;

  if exists (select 1 from public.member_devices d where d.member_id = m.id and d.device_id = p_device_id and d.revoked_at is null) then
    update public.member_devices set last_seen = now() where member_id = m.id and device_id = p_device_id;
  else
    select count(*) into live from public.member_devices d where d.member_id = m.id and d.revoked_at is null;
    if live >= g.devices_per_code then
      if not exists (select 1 from public.approvals a where a.member_id = m.id and a.kind = 'device' and a.status = 'open'
                     and a.payload->>'device_id' = p_device_id) then
        insert into public.approvals (gym_id, branch_id, kind, member_id, payload)
        values (g.id, m.branch_id, 'device', m.id, jsonb_build_object('device_id', p_device_id, 'device_label', p_device_label));
        perform public.notify_desk(g.id, m.branch_id, 'approvals',
          'Sign-in alert: ' || (live + 1) || case (live + 1) % 10 when 1 then 'st' when 2 then 'nd' when 3 then 'rd' else 'th' end
            || ' phone tried for ' || m.name, p_device_label, '/admin/approvals/');
      end if;
      perform public.auth_record_attempt(p_slug, v_phone, p_ip, false, 'device_limit');
      return jsonb_build_object('error', 'device_limit', 'limit', g.devices_per_code);
    end if;
    insert into public.member_devices (member_id, device_id, label) values (m.id, p_device_id, left(p_device_label, 80))
    on conflict (member_id, device_id) do update set revoked_at = null, last_seen = now(), label = excluded.label, allowed_by_approval = null;
  end if;

  perform public.auth_record_attempt(p_slug, v_phone, p_ip, true, 'member');
  return jsonb_build_object('ok', true, 'member_id', m.id, 'user_id', m.user_id, 'gym_id', g.id, 'name', m.name,
    'first_time', m.onboarded_at is null,
    'also_staff', exists (select 1 from public.staff s where s.gym_id = g.id and s.phone = v_phone and s.status = 'active'));
end $$;

create or replace function public.auth_link_member_user(p_member uuid, p_user uuid) returns void
language sql volatile security definer set search_path = '' as $$
  update public.members set user_id = p_user where id = p_member and (user_id is null or user_id = p_user)
$$;

create or replace function public.auth_staff_lookup(p_slug text, p_identifier text, p_ip inet) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := (select id from public.gyms where slug = lower(p_slug)); ident text := public.auth_ident(p_identifier); s public.staff; v_email text;
begin
  if g is null then return jsonb_build_object('error', 'no_gym'); end if;
  if public.auth_rate_limited(g, ident, p_ip) then
    perform public.auth_record_attempt(p_slug, ident, p_ip, false, 'rate_limited');
    return jsonb_build_object('error', 'rate_limited');
  end if;
  select st.* into s from public.staff st left join auth.users u on u.id = st.user_id
  where st.gym_id = g and (st.phone = ident or lower(st.email) = ident or lower(u.email) = ident)
  -- The account's sign-in email, then the (unique) phone, then the contact email someone else may have copied.
  order by (lower(u.email) = ident) desc nulls last, (st.phone = ident) desc, st.created_at limit 1;
  if s.id is null or s.user_id is null then
    perform public.auth_record_attempt(p_slug, ident, p_ip, false, 'unknown');
    return jsonb_build_object('error', 'unknown');
  end if;
  -- "disabled" is returned with ok: the Edge Function reveals it only after the password checks out.
  select email into v_email from auth.users where id = s.user_id;
  return jsonb_build_object('ok', true, 'staff_id', s.id, 'user_id', s.user_id, 'email', v_email, 'disabled', s.status = 'disabled');
end $$;

create or replace function public.auth_staff_contexts(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'gym_id', g.id, 'slug', g.slug, 'gym_name', g.name, 'staff_id', s.id, 'name', s.name, 'role', s.role,
    'permissions', s.permissions, 'must_change_password', s.must_change_password,
    'branch_ids', (select coalesce(jsonb_agg(sb.branch_id), '[]') from public.staff_branches sb where sb.staff_id = s.id)
  ) order by g.name), '[]')
  from public.staff s join public.gyms g on g.id = s.gym_id
  where s.user_id = p_user and s.status in ('active', 'invited')
$$;
