-- Public home page (update 1.1 §I): live pricing and contact details, website enquiries, and the plan a gym picks
-- when it registers. Additive only.

-- ---------- What the home page shows: plans on sale, trial length, sign-ups switch, support contact ----------
create or replace function public.site_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'description', p.description,
        'monthly_paise', p.monthly_paise, 'yearly_paise', p.yearly_paise, 'max_branches', p.max_branches,
        'max_members', p.max_members, 'max_staff', p.max_staff, 'features', p.features) order by p.sort, p.name)
      from public.platform_plans p where p.on_sale), '[]'),
    'trial_days', ps.trial_days,
    'allow_signups', ps.allow_signups,
    'support_phone', ps.support_phone,
    'support_email', ps.support_email)
  from public.platform_settings ps where ps.id = 1
$$;

-- ---------- Website enquiries (the home page's contact form) ----------
create table public.site_enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  phone text not null check (length(phone) between 8 and 20),
  email text check (length(email) <= 120),
  gym text check (length(gym) <= 80),
  message text not null check (length(message) between 1 and 2000),
  via text not null default 'whatsapp' check (via in ('whatsapp', 'call', 'email')),
  status text not null default 'new' check (status in ('new', 'contacted', 'done')),
  ip inet,
  created_at timestamptz not null default now()
);
create index site_enquiries_created_idx on public.site_enquiries (created_at desc);
create index site_enquiries_phone_idx on public.site_enquiries (phone, created_at);
alter table public.site_enquiries enable row level security;
-- No policies: visitors write through site_enquire, HQ reads through hq_enquiries.
revoke all on public.site_enquiries from anon, authenticated;

-- A visitor's message. "website" is a field people never see: a bot that fills it gets a quiet success and nothing
-- is saved. Limits: 3 a day per mobile, 5 an hour per network, 200 an hour in all.
create or replace function public.site_enquire(p jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip inet; ph text := public.normalize_phone(p ->> 'phone');
  nm text := btrim(coalesce(p ->> 'name', '')); msg text := btrim(coalesce(p ->> 'message', ''));
  em text := nullif(btrim(coalesce(p ->> 'email', '')), ''); vi text := lower(coalesce(nullif(p ->> 'via', ''), 'whatsapp'));
begin
  if nullif(btrim(coalesce(p ->> 'website', '')), '') is not null then return; end if;
  if length(nm) < 2 or ph is null or msg = '' or length(msg) > 2000 or length(nm) > 80 then perform public.bad_input('invalid'); end if;
  if vi not in ('whatsapp', 'call', 'email') then perform public.bad_input('invalid'); end if;
  if em is not null and (em !~ '^\S+@\S+\.\S+$' or length(em) > 120) then perform public.bad_input('invalid'); end if;
  begin
    v_ip := nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), '')::inet;
  exception when invalid_text_representation then v_ip := null;
  end;
  perform pg_advisory_xact_lock(hashtext('site_enquire'));
  if (select count(*) from public.site_enquiries e where e.phone = ph and e.created_at > now() - interval '1 day') >= 3
     or (v_ip is not null and (select count(*) from public.site_enquiries e where e.ip = v_ip and e.created_at > now() - interval '1 hour') >= 5)
     or (select count(*) from public.site_enquiries e where e.created_at > now() - interval '1 hour') >= 200 then
    raise exception 'rate_limited';
  end if;
  insert into public.site_enquiries (name, phone, email, gym, message, via, ip)
  values (nm, ph, em, nullif(left(btrim(coalesce(p ->> 'gym', '')), 80), ''), msg, vi, v_ip);
end $$;

create or replace function public.hq_enquiries(p_status text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.hq_require('support');
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'phone', e.phone, 'email', e.email, 'gym', e.gym,
      'message', e.message, 'via', e.via, 'status', e.status, 'created_at', e.created_at) order by e.created_at desc)
    from public.site_enquiries e
    where p_status is null or p_status in ('', 'all') or e.status = p_status), '[]');
end $$;

create or replace function public.hq_set_enquiry_status(p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare nm text;
begin
  perform public.hq_require('support');
  if p_status not in ('new', 'contacted', 'done') then perform public.bad_input('invalid'); end if;
  update public.site_enquiries set status = p_status where id = p_id returning name into nm;
  if nm is null then perform public.bad_input('not_found'); end if;
  perform public.platform_log('enquiry.' || p_status, null, nm, '{}');
end $$;

-- ---------- Register: the plan and cycle picked on the home page (on-sale plans only; Growth yearly otherwise) ----------
create or replace function public.auth_register_gym(p jsonb, p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb; pl public.platform_plans; cy text := lower(coalesce(p ->> 'cycle', ''));
begin
  perform public.require_service();
  if not coalesce((select ps.allow_signups from public.platform_settings ps where ps.id = 1), true) then
    perform public.bad_input('signups_closed');
  end if;
  r := public.auth_register_gym_core(p - 'plan_id' - 'cycle', p_user);
  if p ? 'plan_id' or cy <> '' then
    if cy not in ('monthly', 'yearly') then cy := 'yearly'; end if;
    begin
      select * into pl from public.platform_plans x where x.id = (p ->> 'plan_id')::uuid and x.on_sale;
    exception when invalid_text_representation then pl := null;
    end;
    if pl.id is null then select * into pl from public.platform_plans x where x.name = 'Growth'; end if;
    perform public.system_mode();
    update public.gym_subscriptions s set plan_id = pl.id, cycle = cy,
      price_paise = case when cy = 'monthly' then pl.monthly_paise else pl.yearly_paise end
    from public.gyms g where g.id = s.gym_id and g.slug = r ->> 'slug';
  end if;
  return r;
end $$;

grant execute on function public.site_info(), public.site_enquire(jsonb) to anon, authenticated;
grant execute on function public.hq_enquiries(text), public.hq_set_enquiry_status(uuid, text) to authenticated;
revoke execute on function public.auth_register_gym(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.auth_register_gym(jsonb, uuid) to service_role;
