-- §7.8 Operations
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade, branch_id uuid references public.branches,
  category text not null,
  amount_paise int not null check (amount_paise > 0), spent_on date not null, note text, receipt_path text,
  created_by uuid references public.staff, created_at timestamptz default now()
);
create index on public.expenses (gym_id, spent_on);
create index on public.expenses (branch_id);
create index on public.expenses (created_by);

create table public.checklist_tasks (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade, branch_id uuid not null references public.branches on delete cascade,
  name text not null, slot public.shift_slot not null,
  assignee_role public.staff_role, assignee_staff uuid references public.staff on delete set null,
  proof public.proof_kind not null default 'none',
  qr_token text unique default encode(extensions.gen_random_bytes(12),'hex'),
  active boolean not null default true, sort int not null default 0,
  created_at timestamptz default now(),
  check (assignee_role is null or assignee_staff is null)
);
create index on public.checklist_tasks (gym_id);
create index on public.checklist_tasks (branch_id, slot);
create index on public.checklist_tasks (assignee_staff);

create table public.checklist_done (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.checklist_tasks on delete cascade,
  day date not null, done_by uuid references public.staff, done_at timestamptz default now(),
  photo_path text, note text, client_id uuid unique,
  unique (task_id, day)
);
create index on public.checklist_done (done_by);

create table public.activity_log (
  id bigint generated always as identity primary key,
  gym_id uuid not null references public.gyms on delete cascade,
  actor_user uuid, actor_label text,
  action text not null,
  entity text, entity_id uuid, details jsonb, at timestamptz default now()
);
create index on public.activity_log (gym_id, at desc);
