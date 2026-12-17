-- Update 1.1: the first GymPulse HQ super admin, made once with the secret key (scripts/hq-first-admin.ts invites the
-- user through Auth first). Every later HQ admin is invited from the console by a super admin.
create or replace function public.hq_first_admin(p_user uuid, p_name text, p_email text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare em text := lower(trim(coalesce(p_email, ''))); nm text := left(trim(coalesce(p_name, '')), 80);
begin
  perform public.require_service();
  if exists (select 1 from public.hq_admins) then perform public.bad_input('hq_admin_exists'); end if;
  if p_user is null or nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform public.bad_input('bad_admin'); end if;
  insert into public.hq_admins (user_id, name, email, role, status, is_first) values (p_user, nm, em, 'super_admin', 'invited', true);
  perform public.platform_log('admin.added', null, em, jsonb_build_object('role', 'super_admin', 'first', true));
  return jsonb_build_object('user_id', p_user, 'email', em);
end $$;
revoke execute on function public.hq_first_admin(uuid, text, text) from public, anon, authenticated;
