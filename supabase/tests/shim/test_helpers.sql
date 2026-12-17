-- TEST-ONLY helpers to act as a given user inside pgTAP tests.
set check_function_bodies = off;
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role, supabase_auth_admin;

create or replace function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create or replace function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  execute 'set local role service_role';
end $$;

create or replace function tests.reset_role() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'reset role';
end $$;

-- Seed lookups (run as superuser before switching role).
create or replace function tests.staff_uid(staff_name text) returns uuid language sql stable as $$
  select user_id from public.staff where name = staff_name
$$;
create or replace function tests.member_uid(no text) returns uuid language sql stable as $$
  select user_id from public.members where member_no = no
$$;
create or replace function tests.member_id(no text) returns uuid language sql stable as $$
  select id from public.members where member_no = no
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role, supabase_auth_admin;

-- Update 1.1: an HQ admin. Creates the auth user + hq_admins row on first use (as superuser), then acts as them.
-- aal2 opens an HQ session (hq_sessions) so hq_role() answers; aal1 doesn't.
create or replace function tests.hq_uid(p_email text, p_role text default 'super_admin') returns uuid language plpgsql as $$
declare u uuid;
begin
  select id into u from auth.users where email = p_email;
  if u is null then
    insert into auth.users (email, role, aud) values (p_email, 'authenticated', 'authenticated') returning id into u;
  end if;
  if not exists (select 1 from public.hq_admins where user_id = u) then
    insert into public.hq_admins (user_id, name, email, role, status) values (u, split_part(p_email, '@', 1), p_email, p_role::public.hq_role, 'active');
  end if;
  return u;
end $$;

create or replace function tests.as_hq(p_email text, p_role text default 'super_admin', p_aal text default 'aal2') returns void language plpgsql as $$
declare u uuid := tests.hq_uid(p_email, p_role); sid uuid := gen_random_uuid();
begin
  if p_aal = 'aal2' then
    insert into public.hq_sessions (session_id, admin_id) values (sid, u);
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', p_aal, 'session_id', sid)::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role, supabase_auth_admin;
