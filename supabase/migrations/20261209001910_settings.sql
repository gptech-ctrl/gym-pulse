-- Owner portal: settings (gym, holidays, apps, security rules, owner PIN), staff accounts, activity log.

create or replace function public.portal_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); gy public.gyms;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  select * into gy from public.gyms where id = g;
  return jsonb_build_object(
    'gym', jsonb_build_object('id', gy.id, 'slug', gy.slug, 'name', gy.name, 'short_name', gy.short_name, 'tagline', gy.tagline,
      'phone', gy.phone, 'whatsapp', gy.whatsapp, 'address', gy.address, 'weekly_off', to_jsonb(gy.weekly_off), 'grace_days', gy.grace_days,
      'member_color', gy.member_color, 'trainer_color', gy.trainer_color, 'member_theme', gy.member_theme, 'trainer_theme', gy.trainer_theme,
      'logo_path', gy.logo_path, 'rules', gy.rules - 'code_givers', 'pin_set', gy.owner_pin_hash is not null),
    'is_owner', public.is_owner(g),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name) from public.branches b where b.gym_id = g and b.active), '[]'),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'day', h.day, 'name', h.name, 'half_day', h.half_day, 'branch_id', h.branch_id,
        'branch', (select b.name from public.branches b where b.id = h.branch_id)) order by h.day)
        from public.holidays h where h.gym_id = g and h.day >= public.gym_today(g) - 30), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'who', l.actor_label, 'action', l.action, 'entity', l.entity) order by l.at desc)
        from (select * from public.activity_log l0 where l0.gym_id = g order by l0.at desc limit 100) l), '[]'));
end $$;

-- p: any of name, short_name, tagline, phone, whatsapp, address, weekly_off[], grace_days, member_color, trainer_color,
--    member_theme, trainer_theme, rules{owner_pin, signout_after_shift, strong_passwords} (rules: owner only).
create or replace function public.update_gym_settings(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); k text;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if p ? 'rules' and not public.is_owner(g) then perform public.forbid(); end if;
  if p ? 'name' and length(coalesce(trim(p->>'name'), '')) not between 2 and 80 then perform public.bad_input('gym_name'); end if;
  if p ? 'weekly_off' and (jsonb_typeof(p->'weekly_off') <> 'array'
     or exists (select 1 from jsonb_array_elements_text(p->'weekly_off') x where x !~ '^[0-6]$')) then perform public.bad_input('weekly_off'); end if;
  if p ? 'grace_days' and coalesce((p->>'grace_days')::int, -1) not between 0 and 30 then perform public.bad_input('grace_days'); end if;
  foreach k in array array['member_color', 'trainer_color'] loop
    if p ? k and coalesce(p->>k, '') !~ '^#[0-9a-fA-F]{6}$' then perform public.bad_input(k); end if;
  end loop;
  foreach k in array array['member_theme', 'trainer_theme'] loop
    if p ? k and coalesce(p->>k, '') not in ('light', 'dark', 'auto') then perform public.bad_input(k); end if;
  end loop;
  if p ? 'rules' and (jsonb_typeof(p->'rules') <> 'object'
     or exists (select 1 from jsonb_each(p->'rules') r where r.key not in ('owner_pin', 'signout_after_shift', 'strong_passwords') or jsonb_typeof(r.value) <> 'boolean')) then
    perform public.bad_input('rules');
  end if;
  update public.gyms set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    short_name = case when p ? 'short_name' then nullif(trim(p->>'short_name'), '') else short_name end,
    tagline = case when p ? 'tagline' then nullif(trim(p->>'tagline'), '') else tagline end,
    phone = case when p ? 'phone' then nullif(trim(p->>'phone'), '') else phone end,
    whatsapp = case when p ? 'whatsapp' then nullif(trim(p->>'whatsapp'), '') else whatsapp end,
    address = case when p ? 'address' then nullif(trim(p->>'address'), '') else address end,
    weekly_off = case when p ? 'weekly_off' then array(select distinct x::int from jsonb_array_elements_text(p->'weekly_off') x order by 1) else weekly_off end,
    grace_days = case when p ? 'grace_days' then (p->>'grace_days')::int else grace_days end,
    member_color = coalesce(p->>'member_color', member_color), trainer_color = coalesce(p->>'trainer_color', trainer_color),
    member_theme = coalesce(p->>'member_theme', member_theme), trainer_theme = coalesce(p->>'trainer_theme', trainer_theme),
    rules = case when p ? 'rules' then rules || (p->'rules') else rules end
  where id = g;
  perform public.log_activity(g, 'settings.updated', 'gym', g, jsonb_build_object('fields', (select jsonb_agg(x) from jsonb_object_keys(p) x)));
end $$;

-- p: {id?, day, name, half_day?, branch_id? (null = every branch)}
create or replace function public.upsert_holiday(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); hid uuid; b uuid := nullif(p->>'branch_id', '')::uuid;
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  if (p->>'day') is null or length(coalesce(trim(p->>'name'), '')) not between 2 and 60 then perform public.bad_input('holiday'); end if;
  if b is not null and not exists (select 1 from public.branches x where x.id = b and x.gym_id = g) then perform public.forbid(); end if;
  if p ? 'id' then
    update public.holidays set day = (p->>'day')::date, name = trim(p->>'name'), half_day = coalesce((p->>'half_day')::boolean, false), branch_id = b
     where id = (p->>'id')::uuid and gym_id = g returning id into hid;
    if hid is null then perform public.forbid(); end if;
  else
    insert into public.holidays (gym_id, branch_id, day, name, half_day)
    values (g, b, (p->>'day')::date, trim(p->>'name'), coalesce((p->>'half_day')::boolean, false)) returning id into hid;
  end if;
  perform public.log_activity(g, 'holiday.saved', 'holiday', hid, p - 'id');
  return hid;
end $$;

create or replace function public.delete_holiday(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null or not public.has_perm(g, 'settings') then perform public.forbid(); end if;
  delete from public.holidays where id = p_id and gym_id = g;
  if not found then perform public.forbid(); end if;
  perform public.log_activity(g, 'holiday.deleted', 'holiday', p_id, '{}');
end $$;

-- Owner only. The old PIN is needed once a PIN is set.
create or replace function public.set_owner_pin(p_old text, p_new text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym(); h text;
begin
  if g is null or not public.is_owner(g) then perform public.forbid(); end if;
  select owner_pin_hash into h from public.gyms where id = g;
  if h is not null and (p_old is null or extensions.crypt(p_old, h) <> h) then raise exception 'wrong_pin' using errcode = '28P01'; end if;
  if coalesce(p_new, '') !~ '^\d{4,6}$' then perform public.bad_input('pin_format'); end if;
  update public.gyms set owner_pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf')) where id = g;
  perform public.log_activity(g, 'settings.pin_changed', 'gym', g, '{}');
end $$;

-- Staff accounts for Settings → Users & access (owners and staff managers). No secrets.
create or replace function public.portal_users(p_kind text default 'staff') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g uuid := public.my_staff_gym();
begin
  if g is null or not (public.has_perm(g, 'settings') or public.has_perm(g, 'staff')) then perform public.forbid(); end if;
  if p_kind <> 'staff' then perform public.bad_input('kind'); end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'status', s.status,
      'phone', s.phone, 'email', s.email, 'sign_in', case when s.email is not null then 'email' else 'phone' end,
      'has_account', s.user_id is not null, 'must_change_password', s.must_change_password,
      'last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = s.user_id),
      'branches', (select coalesce(jsonb_agg(b.name order by b.name), '[]') from public.staff_branches sb join public.branches b on b.id = sb.branch_id where sb.staff_id = s.id))
      order by s.role, s.name) from public.staff s where s.gym_id = g), '[]'));
end $$;

-- My profile: adds the display name to the fields staff may change about themselves.
create or replace function public.update_my_staff_profile(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p ? 'name' and length(coalesce(trim(p->>'name'), '')) not between 2 and 80 then perform public.bad_input('name_required'); end if;
  update public.staff set
    name = case when p ? 'name' then trim(p->>'name') else name end,
    theme = case when p ? 'theme' then nullif(p->>'theme', '') else theme end,
    notify = case when p ? 'notify' then notify || (p->'notify') else notify end,
    photo_path = case when p ? 'photo_path' then nullif(p->>'photo_path', '') else photo_path end,
    bio = case when p ? 'bio' then p->>'bio' else bio end,
    certifications = case when p ? 'certifications' then p->>'certifications' else certifications end,
    specialities = case when p ? 'specialities' then p->>'specialities' else specialities end,
    languages = case when p ? 'languages' then p->>'languages' else languages end,
    taking_clients = case when p ? 'taking_clients' then (p->>'taking_clients')::boolean else taking_clients end
  where user_id = (select auth.uid()) and status = 'active';
  if not found then perform public.forbid(); end if;
end $$;
