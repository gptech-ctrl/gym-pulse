-- §7.6 Attendance, approvals, PT
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid not null references public.branches,
  member_id uuid not null references public.members on delete cascade,
  at timestamptz not null default now(), day date not null,
  method public.checkin_method not null, by_staff uuid references public.staff,
  unique (member_id, day)
);
create index on public.checkins (gym_id, day);
create index on public.checkins (branch_id, day);
create index on public.checkins (by_staff);

create table public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff on delete cascade,
  branch_id uuid not null references public.branches,
  started_at timestamptz not null default now(), ended_at timestamptz
);
create index on public.staff_shifts (staff_id, started_at desc);
create index on public.staff_shifts (branch_id);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  branch_id uuid references public.branches,
  kind public.approval_kind not null,
  member_id uuid references public.members on delete cascade,
  staff_id uuid references public.staff on delete cascade,
  payload jsonb not null default '{}',
  status public.approval_status not null default 'open',
  decided_by uuid references public.staff, decided_at timestamptz, decision_note text,
  created_at timestamptz default now()
);
create index on public.approvals (gym_id, status);
create index on public.approvals (branch_id);
create index on public.approvals (member_id);
create index on public.approvals (staff_id);
create index on public.approvals (decided_by);
alter table public.member_devices add foreign key (allowed_by_approval) references public.approvals on delete set null;
create index on public.member_devices (allowed_by_approval);

create table public.pt_sessions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  trainer_id uuid not null references public.staff, member_id uuid not null references public.members on delete cascade,
  starts_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','done','missed','cancelled')),
  note text, flagged_leave boolean not null default false,
  created_at timestamptz default now()
);
create index on public.pt_sessions (gym_id);
create index on public.pt_sessions (trainer_id, starts_at);
create index on public.pt_sessions (member_id);
