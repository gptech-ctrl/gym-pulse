-- Sign-in decisions for the Edge Functions. Execute is granted only to service_role (lockdown keeps them off the
-- authenticated whitelist). Every attempt is written to signin_attempts; rate limits count failures only.

-- normalize_phone raises on bad input; sign-in must answer "wrong code", never error out.
create or replace function public.try_normalize_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  return public.normalize_phone(p);
exception when others then
  return null;
end $$;

-- Normalised identifier: e-mail lower-cased, otherwise a phone in +91XXXXXXXXXX form.
create or replace function public.auth_ident(p text) returns text
language sql immutable set search_path = '' as $$
  select case when position('@' in coalesce(p, '')) > 0 then lower(trim(p)) else public.try_normalize_phone(p) end
$$;

-- Snapshot of a temporary password (md5 of the bcrypt hash, so staff managers who can read staff rows learn nothing):
-- my_password_changed clears must_change_password only after the password really changed.
alter table public.staff add column if not exists temp_password_hash text;

-- Limits on counted failures: 5 per identifier per 15 min, 15 per identifier per day, 30 per IP per hour, and a
-- gym-wide ceiling of 300 per hour (a spray across many phones puts the gym's sign-in on hold).
create or replace function public.auth_rate_limited(g uuid, ident text, ip inet) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.signin_attempts a
          where a.gym_id = g and a.phone = ident and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '15 minutes') >= 5
      or (select count(*) from public.signin_attempts a
          where a.gym_id = g and a.phone = ident and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 day') >= 15
      or (select count(*) from public.signin_attempts a
          where a.gym_id = g and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 hour') >= 300
      or (ip is not null and (select count(*) from public.signin_attempts a
          where a.ip = auth_rate_limited.ip and not a.ok and a.reason in ('wrong_code', 'wrong_password', 'unknown')
            and a.created_at > now() - interval '1 hour') >= 30)
$$;

create or replace function public.auth_record_attempt(p_slug text, p_identifier text, p_ip inet, p_ok boolean, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := (select id from public.gyms where slug = lower(p_slug)); ident text := public.auth_ident(p_identifier);
begin
  insert into public.signin_attempts (gym_id, phone, ip, ok, reason) values (g, ident, p_ip, p_ok, p_reason);
  if p_ok then -- an invited staff member who has set a password and signed in is now active
    update public.staff s set status = 'active'
    where s.gym_id = g and s.status = 'invited' and (s.phone = ident or lower(s.email) = ident);
  end if;
end $$;

create or replace function public.auth_member_signin(p_slug text, p_phone text, p_code text, p_device_id text, p_device_label text, p_ip inet)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; v_phone text := public.try_normalize_phone(p_phone); m public.members; c public.member_codes; live int; st public.member_status_v;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null then return jsonb_build_object('error', 'no_gym'); end if;
  if public.auth_rate_limited(g.id, v_phone, p_ip) then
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

create or replace function public.auth_request_code(p_slug text, p_phone text, p_name text, p_ip inet) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare g public.gyms; v_phone text := public.try_normalize_phone(p_phone); m public.members;
begin
  select * into g from public.gyms where slug = lower(p_slug);
  if g.id is null then return jsonb_build_object('error', 'no_gym'); end if;
  if v_phone is null then return jsonb_build_object('error', 'invalid'); end if;
  if (select count(*) from public.signin_attempts a where a.gym_id = g.id and a.phone = v_phone and a.reason = 'code_request'
      and a.created_at > now() - interval '1 hour') >= 3
     or (p_ip is not null and (select count(*) from public.signin_attempts a where a.ip = p_ip and a.reason = 'code_request'
      and a.created_at > now() - interval '1 hour') >= 30) then
    return jsonb_build_object('error', 'rate_limited');
  end if;
  insert into public.signin_attempts (gym_id, phone, ip, ok, reason) values (g.id, v_phone, p_ip, true, 'code_request');
  if exists (select 1 from public.code_requests r where r.gym_id = g.id and r.phone = v_phone and r.status = 'open') then
    return jsonb_build_object('ok', true);
  end if;
  select * into m from public.members where gym_id = g.id and phone = v_phone;
  insert into public.code_requests (gym_id, member_id, phone, name) values (g.id, m.id, v_phone, nullif(trim(coalesce(p_name, '')), ''));
  perform public.notify_staff(g.id, 'codes', m.branch_id, 'codes', 'App code request',
    coalesce(m.name, nullif(trim(coalesce(p_name, '')), ''), v_phone) || case when m.id is null then ' (not a member yet)' else '' end || ' asked for an app code',
    '/admin/codes/');
  return jsonb_build_object('ok', true);
end $$;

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
  where st.gym_id = g and (st.phone = ident or lower(st.email) = ident or lower(u.email) = ident) limit 1;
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

create or replace function public.auth_can_manage_staff(p_actor uuid, p_gym uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = p_actor and s.gym_id = p_gym and s.status = 'active'
                 and (s.role = 'owner' or 'staff' = any(s.permissions)))
$$;

-- p: {name, phone, email?, role, permissions?, branch_ids[], must_change_password}. Same limits for managers as update_staff.
create or replace function public.auth_create_staff(p_actor uuid, p_gym uuid, p_user uuid, p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me public.staff; v_phone text := public.normalize_phone(p->>'phone'); br uuid[]; sid uuid; perms text[];
begin
  select * into me from public.staff where user_id = p_actor and gym_id = p_gym and status = 'active';
  if me.id is null or not public.auth_can_manage_staff(p_actor, p_gym) then perform public.forbid(); end if;
  br := array(select jsonb_array_elements_text(coalesce(p->'branch_ids', '[]')))::uuid[];
  perms := case when p ? 'permissions' then array(select jsonb_array_elements_text(p->'permissions')) end;
  if me.role <> 'owner' and (p->>'role' in ('owner', 'manager')
       or exists (select 1 from unnest(br) b where not exists (select 1 from public.staff_branches sb where sb.staff_id = me.id and sb.branch_id = b))
       or exists (select 1 from unnest(coalesce(perms, '{}')) k where not k = any(me.permissions))) then
    perform public.forbid();
  end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then perform public.bad_input('name_required'); end if;
  if v_phone is null then perform public.bad_input('phone_required'); end if;
  if exists (select 1 from unnest(br) b where not exists (select 1 from public.branches x where x.id = b and x.gym_id = p_gym)) then
    perform public.bad_input('unknown_branch');
  end if;
  if exists (select 1 from public.staff s where s.gym_id = p_gym and s.phone = v_phone) then raise exception 'phone_exists'; end if;
  insert into public.staff (gym_id, user_id, name, phone, email, role, permissions, status, must_change_password)
  values (p_gym, p_user, trim(p->>'name'), v_phone, nullif(lower(trim(coalesce(p->>'email', ''))), ''), (p->>'role')::public.staff_role,
          coalesce(perms, '{}'), case when coalesce((p->>'must_change_password')::boolean, false) then 'active' else 'invited' end::public.staff_status,
          coalesce((p->>'must_change_password')::boolean, false))
  returning id into sid;
  insert into public.staff_branches (staff_id, branch_id) select sid, b from unnest(br) b;
  insert into public.activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details)
  values (p_gym, p_actor, me.name, 'staff.invited', 'staff', sid, jsonb_build_object('role', p->>'role'));
  return sid;
end $$;


create or replace function public.auth_link_staff_user(p_staff uuid, p_user uuid) returns void
language sql volatile security definer set search_path = '' as $$
  update public.staff set user_id = p_user,
    temp_password_hash = case when must_change_password then (select md5(coalesce(u.encrypted_password, '')) from auth.users u where u.id = p_user) end
  where id = p_staff and user_id is null and not exists (select 1 from public.staff s where s.user_id = p_user)
$$;

-- A failed invite must not leave a staff row without an account (it would block the phone for a retry).
create or replace function public.auth_delete_staff_row(p_staff uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.staff where id = p_staff and user_id is null
$$;

-- For staff-reset: the target's auth account, if the actor may manage them (only an owner may reset an owner or manager).
create or replace function public.auth_staff_account(p_actor uuid, p_gym uuid, p_staff uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.staff; t public.staff; v_email text;
begin
  select * into me from public.staff where user_id = p_actor and gym_id = p_gym and status = 'active';
  select * into t from public.staff where id = p_staff and gym_id = p_gym;
  if me.id is null or t.id is null or not public.auth_can_manage_staff(p_actor, p_gym)
     or (me.role <> 'owner' and (t.role in ('owner', 'manager')
         or not exists (select 1 from public.staff_branches a join public.staff_branches b on a.branch_id = b.branch_id
                        where a.staff_id = me.id and b.staff_id = t.id))) then
    perform public.forbid();
  end if;
  select email into v_email from auth.users where id = t.user_id;
  return jsonb_build_object('staff_id', t.id, 'user_id', t.user_id, 'email', v_email, 'role', t.role,
    'slug', (select slug from public.gyms where id = p_gym), 'synthetic', coalesce(v_email like '%@staff.gympulse.invalid', true));
end $$;

create or replace function public.auth_mark_must_change(p_staff uuid, p_value boolean) returns void
language sql volatile security definer set search_path = '' as $$
  update public.staff s set must_change_password = p_value,
    temp_password_hash = case when p_value then (select md5(coalesce(u.encrypted_password, '')) from auth.users u where u.id = s.user_id) end
  where s.id = p_staff
$$;

-- Sign a user out everywhere (staff "sign out of all devices"; inactive members in the nightly job).
create or replace function public.auth_revoke_sessions(p_user uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from auth.refresh_tokens where user_id::text = p_user::text;
  delete from auth.sessions where user_id = p_user;
$$;

-- Called by a signed-in staff member right after supabase.auth.updateUser({password}). Returns false (and changes
-- nothing) while the password is still the temporary one. Invited staff who have set a password become active.
create or replace function public.my_password_changed() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare cur text := (select md5(coalesce(u.encrypted_password, '')) from auth.users u where u.id = (select auth.uid()));
begin
  if exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.temp_password_hash = cur) then
    return false;
  end if;
  update public.staff set must_change_password = false, temp_password_hash = null,
    status = case when status = 'invited' then 'active'::public.staff_status else status end
  where user_id = (select auth.uid());
  return found;
end $$;

-- Supabase Auth hook (config.toml [auth.hook.password_verification_attempt]): every password check, including
-- direct /auth/v1/token calls that skip the staff-signin Edge Function, gets the same lockout and disabled check.
create or replace function public.hook_password_verification_attempt(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := (event->>'user_id')::uuid; valid boolean := coalesce((event->>'valid')::boolean, false);
        s public.staff; k text := 'user:' || (event->>'user_id');
begin
  select * into s from public.staff where user_id = uid;
  if s.id is null then return jsonb_build_object('decision', 'continue'); end if;
  if (select count(*) from public.signin_attempts a where a.phone = k and not a.ok and a.reason = 'wrong_password'
      and a.created_at > now() - interval '15 minutes') >= 5 then
    insert into public.signin_attempts (gym_id, phone, ok, reason) values (s.gym_id, k, false, 'rate_limited');
    return jsonb_build_object('decision', 'reject', 'message', 'Too many tries. Wait 15 minutes and try again.', 'should_logout_user', false);
  end if;
  if not valid then
    insert into public.signin_attempts (gym_id, phone, ok, reason) values (s.gym_id, k, false, 'wrong_password');
    return jsonb_build_object('decision', 'continue');
  end if;
  if s.status = 'disabled' then
    return jsonb_build_object('decision', 'reject', 'message', 'Invalid login credentials', 'should_logout_user', true);
  end if;
  return jsonb_build_object('decision', 'continue');
end $$;

create or replace function public.auth_gym_slug(p_gym uuid) returns text
language sql stable security definer set search_path = '' as $$ select slug from public.gyms where id = p_gym $$;

create or replace function public.auth_user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$ select id from auth.users where lower(email) = lower(p_email) limit 1 $$;
