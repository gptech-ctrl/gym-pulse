-- §7.7 Growth and communication
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid references public.branches,
  name text not null, phone text not null,
  source text, goal text, gender text, age_band text, preferred_time text, pt_interest boolean not null default false,
  temperature public.lead_temp not null default 'warm',
  stage public.lead_stage not null default 'new', lost_reason text,
  follow_up_on date, assigned_to uuid references public.staff,
  member_id uuid references public.members on delete set null, notes text,
  created_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.leads (gym_id, stage);
create index on public.leads (branch_id);
create index on public.leads (assigned_to);
create index on public.leads (member_id);
create index on public.leads (created_by);
alter table public.members add foreign key (lead_id) references public.leads on delete set null;

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid references public.branches,
  title text not null, body text not null,
  audience text not null check (audience in ('all_members','active','expiring','fee_due','pt','women','staff')),
  also_whatsapp boolean not null default false,
  send_at timestamptz not null default now(), sent_at timestamptz, reach int,
  created_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.announcements (gym_id, send_at);
create index on public.announcements (branch_id);
create index on public.announcements (created_by);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  app public.app_kind not null,
  category text not null,
  title text not null, body text, link text,
  read_at timestamptz, created_at timestamptz default now()
);
create index on public.notifications (user_id, app, created_at desc);
create index on public.notifications (gym_id);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  app public.app_kind not null,
  endpoint text unique not null, p256dh text not null, auth text not null,
  created_at timestamptz default now()
);
create index on public.push_subscriptions (user_id, app);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade, branch_id uuid references public.branches,
  member_id uuid references public.members on delete set null, reported_by_staff uuid references public.staff,
  area text not null check (area in ('equipment','cleanliness','staff','other')),
  text text not null, photo_path text,
  status public.issue_status not null default 'open', assigned_to uuid references public.staff,
  fixed_at timestamptz, created_at timestamptz default now()
);
create index on public.issues (gym_id, status);
create index on public.issues (branch_id);
create index on public.issues (member_id);
create index on public.issues (reported_by_staff);
create index on public.issues (assigned_to);

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  stars int not null check (stars between 1 and 5), text text,
  reply text, replied_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.ratings (gym_id);
create index on public.ratings (member_id);
create index on public.ratings (replied_by);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade, branch_id uuid references public.branches,
  name text not null, kind text,
  starts_on date not null, ends_on date,
  fee_paise int not null default 0 check (fee_paise >= 0), categories text[] not null default '{}',
  description text, cover_path text,
  published boolean not null default false,
  created_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.events (gym_id, starts_on);
create index on public.events (branch_id);
create index on public.events (created_by);

create table public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  category text, paid boolean not null default false, approved boolean not null default false,
  created_at timestamptz default now(), unique (event_id, member_id)
);
create index on public.event_registrations (member_id);
alter table public.payments add foreign key (event_registration_id) references public.event_registrations on delete set null;
