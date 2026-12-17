-- Phase 8: "Register your gym" (BUILD-SPEC §8.1 register-gym). The Edge Function creates the owner's auth user,
-- then calls auth_register_gym (service role only) to create everything else in one transaction.

create or replace function public.slug_reserved(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p = any (array['www','app','api','admin','m','t','register','site','help','support','mail','status','docs','blog',
                        'billing','privacy','terms','login','signin','demo','test','gympulse'])
$$;

-- Callable signed out by the register page: is this address free?
create or replace function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$', false)
     and not public.slug_reserved(p_slug)
     and not exists (select 1 from public.gyms g where g.slug = p_slug)
$$;

create or replace function public.auth_register_gym(p jsonb, p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_slug text := lower(trim(coalesce(p->>'slug', '')));
  v_name text := trim(coalesce(p->>'gym_name', ''));
  v_city text := trim(coalesce(p->>'city', ''));
  v_owner text := trim(coalesce(p->>'owner_name', ''));
  v_phone text := public.try_normalize_phone(p->>'phone');
  v_email text := nullif(lower(trim(coalesce(p->>'email', ''))), '');
  v_prefix text; g uuid; b uuid; s uuid;
begin
  perform public.require_service();
  if p_user is null then perform public.bad_input('user_required'); end if;
  if length(v_name) < 2 or length(v_name) > 60 then perform public.bad_input('gym_name'); end if;
  if length(v_city) < 2 or length(v_city) > 40 then perform public.bad_input('city'); end if;
  if length(v_owner) < 2 or length(v_owner) > 60 then perform public.bad_input('owner_name'); end if;
  if v_phone is null then perform public.bad_input('phone'); end if;
  if not public.slug_available(v_slug) then
    if v_slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' then raise exception 'slug_taken'; end if;
    perform public.bad_input('slug');
  end if;

  -- Member numbers start with the gym's initials: "Flex Zone Fitness" → FZF, "Muscleworks" → MU.
  v_prefix := upper(left(array_to_string(array(
                select left(w, 1) from regexp_split_to_table(regexp_replace(v_name, '[^A-Za-z0-9 ]', '', 'g'), '\s+') w where w <> ''), ''), 3));
  if length(v_prefix) < 2 then v_prefix := upper(left(regexp_replace(v_name, '[^A-Za-z0-9]', '', 'g'), 2)); end if;
  if length(v_prefix) < 2 then v_prefix := 'GP'; end if;

  begin
    insert into public.gyms (slug, name, short_name, phone, whatsapp, address, member_no_prefix, status, trial_ends_at)
    values (v_slug, v_name, left(v_name, 20), v_phone, v_phone, v_city, v_prefix, 'trial', now() + interval '14 days')
    returning id into g;
  exception when unique_violation then
    raise exception 'slug_taken';
  end;

  insert into public.branches (gym_id, name, area) values (g, v_name, v_city) returning id into b;
  insert into public.staff (gym_id, user_id, name, phone, email, role, permissions, status)
  values (g, p_user, v_owner, v_phone, v_email, 'owner', '{}', 'active') returning id into s;
  insert into public.staff_branches (staff_id, branch_id) values (s, b);
  update public.branches set manager_staff_id = s where id = b;

  insert into public.plans (gym_id, name, kind, price_paise, duration_months, sort) values
    (g, 'Monthly', 'membership', 150000, 1, 1),
    (g, 'Quarterly', 'membership', 399900, 3, 2),
    (g, 'Half-yearly', 'membership', 749900, 6, 3),
    (g, 'Yearly', 'membership', 1299900, 12, 4);

  insert into public.checklist_tasks (gym_id, branch_id, name, slot, assignee_role, proof, sort) values
    (g, b, 'Lights, AC and music on', 'opening', 'trainer', 'none', 1),
    (g, b, 'Cables, pins and benches safe', 'opening', 'trainer', 'none', 2),
    (g, b, 'Washrooms clean and stocked', 'opening', 'housekeeping', 'photo', 3),
    (g, b, 'Dumbbells racked', 'closing', 'trainer', 'none', 4),
    (g, b, 'Lights, AC off and doors locked', 'closing', 'trainer', 'none', 5);

  insert into public.activity_log (gym_id, actor_user, actor_label, action, entity, entity_id, details)
  values (g, p_user, v_owner, 'gym.registered', 'gym', g, jsonb_build_object('slug', v_slug));
  return jsonb_build_object('gym_id', g, 'slug', v_slug);
end $$;

-- Rate limit for the public register endpoint: 5 tries per IP per hour (every try counts).
create or replace function public.auth_register_attempt(p_ip inet) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  perform public.require_service();
  select count(*) into n from public.signin_attempts a
  where a.reason = 'register' and a.ip is not distinct from p_ip and a.created_at > now() - interval '1 hour';
  insert into public.signin_attempts (gym_id, phone, ip, ok, reason) values (null, null, p_ip, n < 5, 'register');
  return n < 5;
end $$;
