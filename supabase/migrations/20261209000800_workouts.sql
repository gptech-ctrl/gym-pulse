-- §7.9 Workouts, diet, progress (client_id = outbox idempotency key, §10.5)
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid references public.gyms on delete cascade,
  name text not null, muscles text[] not null default '{}',
  equipment text, video_url text,
  created_at timestamptz default now()
);
create index on public.exercises (gym_id);

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid references public.members on delete cascade,
  author text not null check (author in ('trainer','member')),
  created_by_staff uuid references public.staff on delete set null,
  name text not null, goal text, notes text,
  active boolean not null default true, created_at timestamptz default now(), updated_at timestamptz default now()
);
create index on public.workout_plans (gym_id);
create index on public.workout_plans (member_id);
create index on public.workout_plans (created_by_staff);

create table public.workout_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.workout_plans on delete cascade, idx int not null, name text not null,
  created_at timestamptz default now()
);
create index on public.workout_days (plan_id);

create table public.workout_items (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.workout_days on delete cascade, idx int not null,
  exercise_id uuid references public.exercises on delete set null, exercise_name text not null,
  sets int not null default 3 check (sets between 1 and 20), reps text not null default '10', rest_sec int, note text,
  created_at timestamptz default now()
);
create index on public.workout_items (day_id);
create index on public.workout_items (exercise_id);

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  day_id uuid references public.workout_days on delete set null,
  day date not null, finished_at timestamptz, client_id uuid unique,
  created_at timestamptz default now()
);
create index on public.workout_logs (member_id, day);
create index on public.workout_logs (day_id);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references public.workout_logs on delete cascade,
  exercise_name text not null, exercise_id uuid references public.exercises on delete set null,
  set_no int not null, reps int, weight_kg numeric(6,2), done boolean not null default true,
  client_id uuid unique,
  created_at timestamptz default now()
);
create index on public.set_logs (log_id);
create index on public.set_logs (exercise_id);

create table public.diet_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms on delete cascade,
  member_id uuid references public.members on delete cascade,
  author text not null check (author in ('trainer','member')),
  created_by_staff uuid references public.staff on delete set null,
  name text not null, kcal_target int, notes text, active boolean not null default true,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index on public.diet_plans (gym_id);
create index on public.diet_plans (member_id);
create index on public.diet_plans (created_by_staff);

create table public.diet_meals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.diet_plans on delete cascade,
  meal text not null check (meal in ('breakfast','lunch','snack','dinner')),
  items text[] not null default '{}',
  created_at timestamptz default now()
);
create index on public.diet_meals (plan_id);

create table public.meal_logs (
  member_id uuid references public.members on delete cascade, day date, meal text check (meal in ('breakfast','lunch','snack','dinner')),
  done boolean not null default true, client_id uuid unique,
  created_at timestamptz default now(),
  primary key (member_id, day, meal)
);
create table public.water_logs (
  member_id uuid references public.members on delete cascade, day date, glasses int not null default 0 check (glasses between 0 and 30),
  client_id uuid unique, created_at timestamptz default now(),
  primary key (member_id, day)
);
create table public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  day date not null, weight_kg numeric(5,1), waist_cm numeric(5,1), body_fat_pct numeric(4,1),
  client_id uuid unique, created_at timestamptz default now(),
  unique (member_id, day)
);

-- RLS on: policies come in the RLS migration. Until then nothing is readable.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
revoke insert, update, delete, truncate on all tables in schema public from anon;
