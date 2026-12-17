-- §7.2 Gym, branches, calendar · §7.3 People
create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]{3,30}$'),
  name text not null, short_name text, tagline text,
  logo_path text,
  phone text, whatsapp text, address text,
  member_color text not null default '#16181D', trainer_color text not null default '#7C5CFF',
  member_theme text not null default 'light' check (member_theme in ('light','dark','auto')),
  trainer_theme text not null default 'dark' check (trainer_theme in ('light','dark','auto')),
  devices_per_code int not null default 2 check (devices_per_code between 1 and 3),
  grace_days int not null default 7 check (grace_days between 0 and 30),
  weekly_off int[] not null default '{0}',
  timezone text not null default 'Asia/Kolkata',
  member_no_prefix text not null default 'GP',
  code_givers text[] not null default '{owner,manager,front_desk}',
  automations jsonb not null default '{"grace3":true,"absent5":true,"birthday":true,"renew7":true,"review":false}',
  rules jsonb not null default '{"owner_pin":true,"signout_after_shift":false,"strong_passwords":true}',
  owner_pin_hash text,
  trial_ends_at timestamptz default now() + interval '14 days',
  status text not null default 'trial' check (status in ('trial','active','paused')),
  created_at timestamptz default now()
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  name text not null, area text,
  audience text not null default 'unisex' check (audience in ('unisex','women','men')),
  hours text,
  manager_staff_id uuid,
  checkin_token text unique not null default encode(extensions.gen_random_bytes(16),'hex'),
  active boolean not null default true,
  created_at timestamptz default now()
);
create index on public.branches (gym_id);

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid references public.branches on delete cascade,
  day date not null, name text not null, half_day boolean not null default false,
  created_at timestamptz default now(),
  unique nulls not distinct (gym_id, branch_id, day)
);
create index on public.holidays (branch_id);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  user_id uuid unique references auth.users on delete set null,
  name text not null, phone text not null, email text,
  role public.staff_role not null, permissions text[] not null default '{}',
  status public.staff_status not null default 'invited',
  must_change_password boolean not null default false,
  shift text, pay_type text check (pay_type in ('monthly','per_session','hourly')),
  pay_amount_paise int, pt_commission_pct numeric(5,2),
  certifications text, specialities text, languages text, bio text,
  taking_clients boolean not null default true,
  theme text check (theme in ('light','dark','auto')),
  notify jsonb not null default '{}',
  photo_path text,
  created_at timestamptz default now(),
  unique (gym_id, phone)
);
alter table public.branches add foreign key (manager_staff_id) references public.staff on delete set null;
create index on public.branches (manager_staff_id);

create table public.staff_branches (
  staff_id uuid references public.staff on delete cascade,
  branch_id uuid references public.branches on delete cascade,
  primary key (staff_id, branch_id)
);
create index on public.staff_branches (branch_id);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid not null references public.branches,
  member_no text not null,
  user_id uuid unique references auth.users on delete set null,
  name text not null, phone text not null, email text,
  gender text check (gender in ('female','male','other')), dob date,
  height_cm numeric(5,1), weight_kg numeric(5,1),
  goal text, level text, health_notes text[] not null default '{}',
  emergency_contact text, preferred_time text, days_per_week int check (days_per_week between 1 and 7),
  trainer_id uuid references public.staff on delete set null,
  on_leaderboard boolean not null default true,
  language text default 'English',
  theme text check (theme in ('light','dark','auto')),
  notify jsonb not null default '{}',
  onboarded_at timestamptz, joined_on date not null default current_date,
  lead_id uuid,
  notes text, photo_path text,
  created_by uuid references public.staff, created_at timestamptz default now(),
  unique (gym_id, phone), unique (gym_id, member_no)
);
create index on public.members (branch_id);
create index on public.members (trainer_id);
create index on public.members (created_by);
create index on public.members (lead_id);
