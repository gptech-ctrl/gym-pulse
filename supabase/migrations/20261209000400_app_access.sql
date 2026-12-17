-- §7.5 App access: codes and devices
create table public.member_codes (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  code_hash text not null,
  last2 text not null,
  created_by uuid references public.staff, created_at timestamptz default now(),
  revoked_at timestamptz
);
create unique index one_live_code on public.member_codes(member_id) where revoked_at is null;
create index on public.member_codes (member_id);
create index on public.member_codes (gym_id);
create index on public.member_codes (created_by);

create table public.member_devices (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  device_id text not null,
  label text,
  first_seen timestamptz default now(), last_seen timestamptz default now(),
  revoked_at timestamptz,
  allowed_by_approval uuid,
  unique (member_id, device_id)
);

create table public.code_requests (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid references public.members on delete cascade,
  phone text not null, name text,
  status text not null default 'open' check (status in ('open','verified','issued','sent','rejected')),
  note text, handled_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.code_requests (gym_id, status);
create index on public.code_requests (member_id);
create index on public.code_requests (handled_by);

create table public.signin_attempts (
  id bigint generated always as identity primary key,
  gym_id uuid references public.gyms on delete cascade, phone text, ip inet, ok boolean, reason text,
  created_at timestamptz default now()
);
create index on public.signin_attempts (gym_id, phone, created_at);
create index on public.signin_attempts (ip, created_at);
