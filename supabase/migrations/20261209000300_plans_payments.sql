-- §7.4 Plans, memberships, payments
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  name text not null, kind public.plan_kind not null,
  price_paise int not null check (price_paise >= 0),
  duration_months int, sessions int,
  per_month boolean not null default false,
  includes_pt boolean not null default false,
  active boolean not null default true, sort int not null default 0,
  created_at timestamptz default now()
);
create index on public.plans (gym_id);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  name text not null, description text,
  kind text not null check (kind in ('percent','free_days','flat')), value numeric not null check (value >= 0),
  applies_to uuid[],
  starts_on date, ends_on date, active boolean not null default true,
  created_at timestamptz default now()
);
create index on public.offers (gym_id);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  plan_id uuid not null references public.plans,
  starts_on date not null, ends_on date not null check (ends_on >= starts_on),
  price_paise int not null check (price_paise >= 0), discount_paise int not null default 0 check (discount_paise >= 0),
  offer_id uuid references public.offers,
  state public.membership_state not null default 'active',
  frozen_from date, frozen_to date,
  pt_sessions_total int not null default 0, pt_sessions_used int not null default 0,
  addons jsonb not null default '[]',
  created_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.memberships (gym_id);
create index on public.memberships (member_id, ends_on desc);
create index on public.memberships (plan_id);
create index on public.memberships (offer_id);
create index on public.memberships (created_by);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid not null references public.branches,
  member_id uuid not null references public.members on delete cascade,
  membership_id uuid references public.memberships on delete set null,
  event_registration_id uuid,
  amount_paise int not null check (amount_paise > 0),
  method public.pay_method not null, reference text,
  received_on date not null default current_date,
  received_by uuid references public.staff,
  receipt_no text not null,
  note text, voided_at timestamptz, void_reason text,
  created_at timestamptz default now(),
  unique (gym_id, receipt_no)
);
create index on public.payments (gym_id, received_on);
create index on public.payments (branch_id);
create index on public.payments (member_id);
create index on public.payments (membership_id);
create index on public.payments (received_by);
create index on public.payments (event_registration_id);

create table public.counters (
  gym_id uuid references public.gyms on delete cascade, key text, value bigint not null default 0,
  primary key (gym_id, key)
);
