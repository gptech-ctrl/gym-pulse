# GymPulse — Build Specification

> **For the AI coding tool (Claude Code, Cursor, etc.):** this file is the single source of truth for building GymPulse.
> Read it fully before writing code. Build **phase by phase** (section 17). At the end of each phase, stop, run the checks listed for that phase, and summarise what was built and what's left. Never skip Row Level Security. **GymPulse is a Progressive Web App for every type of user** (section 10): build it PWA-first from Phase 0. Never build it as a plain website and add PWA features at the end. If something here is ambiguous, pick the simplest option that fits the rules in this file, and list the assumption in `docs/DECISIONS.md`.
>
> A clickable HTML prototype exists (`docs/prototype/` — `index.html`, `member.html`, `trainer.html`, `owner.html`, `shared.css`, `shared.js`). Use it as the reference for **screens, copy, flows and look**. Do not copy its code structure — it is a single-file demo with fake data in `localStorage`.

---

## 1. Product in one page

GymPulse is a gym management product sold to gym owners (India first, Kerala launch). Each gym gets its own branded web app, installable as a **PWA**. One product, three apps:

| App | Who | Device | Where it lives |
|---|---|---|---|
| **Member app** | Gym members | Phone (PWA) | `https://{gym}.gympulse.app/m` |
| **Trainer app** | Trainers (and other floor staff) | Phone (PWA) | `https://{gym}.gympulse.app/t` |
| **Owner portal** | Owner, manager, front desk | Computer / tablet (PWA) | `https://{gym}.gympulse.app/admin` |

Plus a small public site at `https://gympulse.app` with **Register your gym** (14-day free trial).

### Core ideas (do not change without asking)
1. **No paid SMS OTP.** Members sign in with **mobile number + a 6-digit gym code** that the owner or permitted staff generate and share (WhatsApp/in person). The code works until the membership ends **plus the grace period** (default 7 days). Max phones per code is set by the gym (1/2/3, default 2).
2. **Staff and owners** sign in with **mobile or email + password**. Password reset by email (Supabase). Staff without an email get a reset done by the owner.
3. **Multi-branch.** A gym (business) can have several branches. Staff are assigned to branches. The owner sees all branches or filters by one. Each branch has its own check-in QR.
4. **Payments in MVP are manual**: staff "mark as paid" with method (UPI / cash / card / bank / other). Online payments (Razorpay) and trainer earnings are **Phase 2** (show "Coming soon" where the prototype shows them).
5. **Expired members** get a grace period (gym setting, default 7 days) then become **inactive**: they can't sign in until they renew.
6. **Owner brands the apps**: gym name, logo, member-app colour, trainer-app colour, light/dark default. Every user can switch **Light / Dark / Auto**.
7. **A PWA for every type of user**: members, trainers, housekeeping, front desk, managers and owners. All of them install it from the browser (no app store), get it full screen with the gym's icon, and can use it offline where it makes sense. Everyone sees an install prompt the first time they open it (Android, iPhone and computer instructions). Section 10 is mandatory.

---

## 2. Tech stack

Use the latest stable versions. Check each library's current docs before using APIs — do not rely on memory for exact function names.

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript (strict)** | One Next.js app serves all three apps under `/m`, `/t`, `/admin` |
| Styling | **Tailwind CSS** with CSS variables for tokens (section 5) | No component kit is required; small shadcn/ui-style primitives are fine if restyled to the tokens |
| Backend | **Supabase**: Postgres, Auth, Storage, Edge Functions (Deno), Realtime, `pg_cron`, `pg_net` | Use the Supabase CLI with local dev (`supabase start`) and migrations in `supabase/migrations` |
| Supabase client | `@supabase/supabase-js` + `@supabase/ssr` | Browser client for apps, server client for route handlers |
| Data fetching | **TanStack Query** | Persist the query cache to IndexedDB for the member/trainer apps (offline reads) |
| Forms | React Hook Form + Zod | Zod schemas shared between client and Edge Functions where possible |
| PWA | **Serwist** (`@serwist/next`) or an equivalent Workbox setup | One service worker per app scope (section 10) |
| Push | Web Push with VAPID keys, sent from an Edge Function (`web-push` compatible library for Deno) | |
| Charts | Recharts (or lightweight SVG components) | |
| QR | Generate: `qrcode`. Scan: `@zxing/browser` or `html5-qrcode` | |
| Dates | `date-fns` + `date-fns-tz`. **Business timezone = gym timezone (default `Asia/Kolkata`)** | "Today" always means today in the gym's timezone |
| Money | Store **integer paise** (`amount_paise`). Format with `Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})` | |
| Tests | Vitest (units), Playwright (e2e, mobile viewport 393×852), `supabase test db` with pgTAP (RLS) | |
| Hosting | Vercel (wildcard domain `*.gympulse.app`) + Supabase cloud (region: Mumbai `ap-south-1`) | |

### Environment variables
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=      # (older projects call this the anon key)
SUPABASE_SECRET_KEY=                       # server only, never shipped to the browser (older: service_role)
NEXT_PUBLIC_ROOT_DOMAIN=gympulse.app
NEXT_PUBLIC_DEV_GYM_SLUG=irontemple        # used on localhost when there is no subdomain
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=                         # Edge Function secret
VAPID_SUBJECT=mailto:support@gympulse.app
```

---

## 3. Repository layout

```
gympulse/
├─ app/
│  ├─ (site)/                      # gympulse.app: landing, register gym
│  ├─ m/                           # Member app (scope /m/)
│  │  ├─ layout.tsx                # phone shell, bottom nav, theme, install sheet
│  │  ├─ (auth)/welcome, signin, details, device-blocked, choose, expired
│  │  ├─ onboarding/
│  │  ├─ page.tsx                  # Home
│  │  ├─ plan/ workout/ diet/ progress/ lifts/ membership/ events/ inbox/ feedback/ profile/
│  │  └─ manifest.webmanifest/route.ts
│  ├─ t/                           # Trainer app (scope /t/)
│  │  ├─ (auth)/signin, forgot
│  │  ├─ checkin/                  # start-of-shift checklist
│  │  ├─ page.tsx                  # Today
│  │  ├─ members/ members/[id]/ plans/ events/ add-member/ collect-fee/ codes/ inbox/ earnings/ profile/
│  │  └─ manifest.webmanifest/route.ts
│  ├─ admin/                       # Owner portal (scope /admin/)
│  │  ├─ (auth)/signin, forgot, reset, choose-role
│  │  ├─ page.tsx                  # Dashboard
│  │  ├─ attendance/ collect-fee/ approvals/ members/ members/[id]/ codes/ retention/ leads/
│  │  ├─ announcements/ feedback/ events/ checklists/ staff/ plans/ expenses/ reports/
│  │  ├─ branches/ settings/ activity/
│  │  └─ manifest.webmanifest/route.ts
│  ├─ icons/[app]/[size]/route.tsx # generated PWA icons per gym (ImageResponse)
│  └─ api/                         # small route handlers only (most logic is in Supabase)
├─ components/
│  ├─ ui/                          # Button, Card, Chip, Segmented, Switch, Tag, Sheet, Modal, Toast, Table, Avatar, Stat, Bars, Donut
│  ├─ shell/                       # PhoneShell, BottomNav, Sidebar, BranchFilter, ThemeSwitch, InstallPrompt, UpdateToast
│  └─ feature/                     # grouped by feature (members, fees, workouts …)
├─ lib/
│  ├─ supabase/ (client.ts, server.ts, middleware.ts, types.ts ← generated)
│  ├─ tenant.ts                    # resolve gym from host
│  ├─ auth/ (member.ts, staff.ts, device.ts)
│  ├─ money.ts dates.ts perms.ts status.ts
│  └─ pwa/ (register.ts, push.ts, install.ts)
├─ supabase/
│  ├─ migrations/                  # numbered SQL migrations
│  ├─ functions/                   # Edge Functions (section 8)
│  ├─ tests/                       # pgTAP RLS tests
│  └─ seed.sql                     # demo gym from the prototype (section 16)
├─ docs/
│  ├─ prototype/                   # the HTML prototype (reference only)
│  ├─ DECISIONS.md
│  └─ BUILD-SPEC.md                # this file
├─ middleware.ts
└─ worker/                         # service worker sources per app
```

---

## 4. Tenancy and routing

- **Tenant = gym**, resolved from the subdomain: `irontemple.gympulse.app` → `gyms.slug = 'irontemple'`. On `localhost`, use `NEXT_PUBLIC_DEV_GYM_SLUG`, or `?gym=slug` (store in a cookie).
- `middleware.ts`:
  1. Resolves the slug, rewrites nothing, sets an `x-gym-slug` header/cookie.
  2. Refreshes the Supabase session (`@supabase/ssr` pattern).
  3. Unknown slug → "This gym isn't on GymPulse" page.
  4. Gym trial expired / suspended → friendly "Gym account paused" page for members; owner sees a billing page.
- Gym public info (name, logo, colours, tagline, weekly off, devices per code) is read through an RPC `get_gym_public(slug)` that is callable without signing in and returns **only** branding fields.
- Every table holds `gym_id`. Every query is filtered by RLS, never only by the client.

---

## 5. Design system (match the prototype)

### Fonts
- Headings and big numbers: **Barlow Condensed** 700/800, uppercase (`.bc` in the prototype).
- Body: **Inter** 400–800.
- Load with `next/font/google`.

### Colour tokens (CSS variables on `:root` and `html.dark`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F3F4F7` | `#0F1012` | page background |
| `--card` | `#FFFFFF` | `#1B1D21` | cards |
| `--tile` | `#F3F4F7` | `#24262B` | inset tiles |
| `--fill` | `#E8E9EE` | `#2A2C32` | inputs, empty bars |
| `--ink` | `#16181D` | `#F3F4F6` | main text |
| `--ink2` | `#3A3C42` | `#D3D5DA` | secondary text |
| `--mut` | `#6B6E76` | `#9C9FA7` | muted text |
| `--line` | `#D5D7DD` | `#3B3E45` | borders |
| `--sep` | `#ECEDF1` | `#2B2D33` | list separators |
| `--pri` | `#16181D` | `#D4FF3A` | primary button |
| `--onpri` | `#FFFFFF` | `#101114` | text on primary |
| `--tint` | `#ECF9C4` | `rgba(212,255,58,.16)` | selected / highlight |
| `--red` / `--redt` | `#D70015` / `#FDE7E9` | `#FF6B6B` / `rgba(255,80,80,.16)` | errors, overdue |
| `--ora` / `--orat` | `#C93400` / `#FFF0DC` | `#FFA65C` / `rgba(255,160,80,.16)` | warnings, closed days |
| `--grn` / `--grnt` | `#248A3D` / `#E3F5E7` | `#5BD97A` / `rgba(90,217,122,.15)` | success, paid |
| `--vio` / `--viot` | `#7C5CFF` / `#EEE9FF` | `#A48CFF` / `rgba(164,140,255,.18)` | accents |
| `--sky` / `--skyt` | `#2F80D6` / `#E3F1FF` | `#6CB6FF` / `rgba(108,182,255,.16)` | info |
| `--shadow` | `0 6px 24px rgba(22,24,29,.07)` | `0 6px 24px rgba(0,0,0,.35)` | card shadow |

Brand: **volt `#D4FF3A`**, **ink `#16181D`**, **violet `#7C5CFF`**.

Background glow (light): `radial-gradient(900px 520px at 0% 0%, rgba(212,255,58,.30), transparent 62%), radial-gradient(760px 620px at 100% 8%, rgba(150,128,255,.24), transparent 60%), radial-gradient(820px 560px at 40% 100%, rgba(255,170,120,.18), transparent 62%)` (dark uses the same shapes at lower opacity — copy from `docs/prototype/shared.css`).

Stat-card gradients: violet `#C7B9FF→#7C5CFF`, peach `#FFD9B0→#FF8A5B`, sky `#C6ECFF→#4DA8FF`, pink `#FFC8DE→#FF5C9A`, lime `#B6E83A→#6FBF2A`, ink `#3A3D47→#16181D` (135°).

### Gym branding
- `gyms.member_color` and `gyms.trainer_color` override the splash/header accent and the PWA `theme_color` of each app.
- `gyms.member_theme` / `trainer_theme` (`light` | `dark` | `auto`) is the default; the user's own choice (stored per device in `localStorage` and on their profile) wins.

### Components (build these first, in `components/ui`)
Card, Button (primary / soft / line / volt / red / small), Chip group (single + multi select), Segmented control, Switch row (label + note), Tag (green / orange / red / violet / sky / grey), Input, Select, Date input, Sheet (bottom sheet on phones), Modal (desktop), Toast, Avatar with initials and gradient, Stat tile, Bar chart, Donut, Table (desktop, horizontally scrollable on small screens), Empty state, Skeleton loader.

### Phone layout rules (the bug the prototype had — get this right)
- Use `min-height: 100dvh` and `viewport-fit=cover`.
- The **bottom nav is `position: fixed`** with `bottom: max(12px, env(safe-area-inset-bottom))`, outside the scrolling content. Content gets bottom padding equal to nav height + safe area so the last item is never hidden.
- Top padding respects `env(safe-area-inset-top)` (notch / Dynamic Island).
- Sheets and toasts also respect the safe areas.
- Design target: **iPhone 16 (393 × 852)**. Test also at 360 × 780 (small Android) and 430 × 932.
- Tap targets ≥ 44 px. Inputs ≥ 16 px font (prevents iOS zoom).

### Owner portal layout
- Left sidebar grouped as **DAILY** (Dashboard, Attendance, Collect fee, Approvals & alerts) · **MEMBERS** (Members, App codes, Retention, Leads, Announcements, Feedback & issues, Events) · **TEAM** (Daily checklists, Staff & roles) · **BUSINESS** (Plans & offers, Expenses, Reports, Branches, Settings, Activity). Count badges on Approvals and Feedback.
- Branch filter chips at the top of data pages: each branch + **All branches**.
- Below 900 px the sidebar collapses to a top bar + drawer.

### Copy style
Short, plain, friendly. Indian English. Numbers in Indian grouping (₹1,25,000). Dates like "Wed 9 Dec". Use the same wording as the prototype where it exists.

---

## 6. Roles and permissions

### Staff roles
`owner`, `manager`, `front_desk`, `trainer`, `housekeeping`. A gym can have more than one owner.

### Permission keys (stored per staff member, editable by owner; defaults by role)

| Key | Meaning | owner | manager | front_desk | trainer | housekeeping |
|---|---|---|---|---|---|---|
| `members` | View/add/edit members | ✓ | ✓ | ✓ | ✓ (assigned + add) | |
| `collect` | Collect fees, mark paid | ✓ | ✓ | ✓ | optional | |
| `codes` | Give / reset member app codes | ✓ | ✓ | ✓ | optional | |
| `checkin` | Desk check-in | ✓ | ✓ | ✓ | | |
| `workouts` | Workout and diet plans | ✓ | | | ✓ | |
| `checklists` | Do daily checklist tasks | ✓ | ✓ | ✓ | ✓ | ✓ |
| `leads` | Leads / enquiries | ✓ | ✓ | ✓ | | |
| `announce` | Send announcements | ✓ | ✓ | | | |
| `events` | Create and manage events | ✓ | ✓ | | ✓ | |
| `reports` | Reports and dashboard money | ✓ | ✓ | | | |
| `expenses` | Expenses | ✓ | ✓ | | | |
| `staff` | Manage staff | ✓ | ✓ (own branches) | | | |
| `settings` | Gym settings, branches, plans | ✓ | | | | |

- **Owner** has everything and all branches.
- Everyone else is limited to the branches in `staff_branches`.
- Which app each role uses: owner/manager/front_desk → `/admin` (front desk sees a reduced sidebar). trainer/housekeeping → `/t`. Owners and managers may also open `/t`.
- Enforce permissions in **three places**: RLS / RPC checks (the real guard), UI hiding, and route guards.

---

## 7. Database (Supabase Postgres)

Write this as numbered migrations. Use `uuid` keys (`gen_random_uuid()`), `timestamptz` for moments, `date` for calendar days, `created_at timestamptz default now()` everywhere. Add indexes on every foreign key and on `(gym_id, …)` lookup columns. Enable RLS on **every** table in `public`.

### 7.1 Enums
```sql
create type staff_role as enum ('owner','manager','front_desk','trainer','housekeeping');
create type staff_status as enum ('invited','active','disabled');
create type plan_kind as enum ('membership','pt','addon');
create type pay_method as enum ('upi','cash','card','bank','other');
create type membership_state as enum ('active','frozen','cancelled');
create type approval_kind as enum ('freeze','renew','leave','plan_change','device');
create type approval_status as enum ('open','approved','rejected');
create type lead_stage as enum ('new','contacted','trial','joined','lost');
create type lead_temp as enum ('hot','warm','cold');
create type issue_status as enum ('open','assigned','fixed');
create type shift_slot as enum ('opening','midday','closing');
create type proof_kind as enum ('none','qr','photo');
create type checkin_method as enum ('qr','desk');
create type app_kind as enum ('member','trainer','admin');
```

### 7.2 Gym, branches, calendar
```sql
create table gyms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9-]{3,30}$'),
  name text not null, short_name text, tagline text,
  logo_path text,                                   -- storage: branding/{gym_id}/logo.png
  member_color text default '#16181D', trainer_color text default '#7C5CFF',
  member_theme text default 'light' check (member_theme in ('light','dark','auto')),
  trainer_theme text default 'dark' check (trainer_theme in ('light','dark','auto')),
  devices_per_code int not null default 2 check (devices_per_code between 1 and 3),
  grace_days int not null default 7 check (grace_days between 0 and 30),
  weekly_off int[] not null default '{0}',          -- 0 = Sunday … 6 = Saturday
  timezone text not null default 'Asia/Kolkata',
  member_no_prefix text not null default 'GP',      -- e.g. IT → IT-1001
  automations jsonb not null default '{"grace3":true,"absent5":true,"birthday":true,"renew7":true,"review":false}',
  rules jsonb not null default '{"owner_pin":true,"signout_after_shift":false,"strong_passwords":true}',
  owner_pin_hash text,
  trial_ends_at timestamptz default now() + interval '14 days',
  status text not null default 'trial' check (status in ('trial','active','paused')),
  created_at timestamptz default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  name text not null, area text,
  audience text not null default 'unisex' check (audience in ('unisex','women','men')),
  hours text,                                       -- display text, e.g. "5–11 am, 4–10 pm"
  manager_staff_id uuid,                            -- FK added after staff table
  checkin_token text unique not null default encode(gen_random_bytes(16),'hex'),
  active boolean not null default true,
  created_at timestamptz default now()
);

create table holidays (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid references branches on delete cascade,  -- null = all branches
  day date not null, name text not null, half_day boolean not null default false,
  unique (gym_id, branch_id, day)
);
```

### 7.3 People
```sql
create table staff (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  user_id uuid unique references auth.users on delete set null,
  name text not null, phone text not null, email text,
  role staff_role not null, permissions text[] not null default '{}',
  status staff_status not null default 'invited',
  shift text, pay_type text check (pay_type in ('monthly','per_session','hourly')),
  pay_amount_paise int, pt_commission_pct numeric(5,2),
  certifications text, specialities text, languages text, bio text,   -- shown to members (trainers)
  taking_clients boolean not null default true,
  notify jsonb not null default '{}',
  photo_path text,
  created_at timestamptz default now(),
  unique (gym_id, phone)
);
alter table branches add foreign key (manager_staff_id) references staff on delete set null;

create table staff_branches (
  staff_id uuid references staff on delete cascade,
  branch_id uuid references branches on delete cascade,
  primary key (staff_id, branch_id)
);

create table members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid not null references branches,
  member_no text not null,                           -- IT-1001, from next_number()
  user_id uuid unique references auth.users on delete set null,
  name text not null, phone text not null, email text,
  gender text check (gender in ('female','male','other')), dob date,
  height_cm numeric(5,1), weight_kg numeric(5,1),
  goal text, level text, health_notes text[] not null default '{}',  -- e.g. {'Knee pain','BP'}
  emergency_contact text, preferred_time text, days_per_week int,
  trainer_id uuid references staff on delete set null,
  on_leaderboard boolean not null default true,
  language text default 'English',
  notify jsonb not null default '{}',
  onboarded_at timestamptz, joined_on date not null default current_date,
  lead_id uuid,                                      -- FK after leads
  notes text, photo_path text,
  created_by uuid references staff, created_at timestamptz default now(),
  unique (gym_id, phone), unique (gym_id, member_no)
);
```
> Health notes are sensitive. Only staff with `members` permission for that branch, the assigned trainer and the member can read them.

### 7.4 Plans, memberships, payments
```sql
create table plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  name text not null, kind plan_kind not null,
  price_paise int not null check (price_paise >= 0),
  duration_months int,          -- membership
  sessions int,                 -- pt
  per_month boolean default false, -- addon billed monthly
  includes_pt boolean default false,
  active boolean not null default true, sort int default 0,
  created_at timestamptz default now()
);

create table offers (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  name text not null, description text,
  kind text not null check (kind in ('percent','free_days','flat')), value numeric not null,
  applies_to uuid[] ,           -- plan ids; null = all
  starts_on date, ends_on date, active boolean not null default true
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid not null references members on delete cascade,
  plan_id uuid not null references plans,
  starts_on date not null, ends_on date not null,
  price_paise int not null, discount_paise int not null default 0, offer_id uuid references offers,
  state membership_state not null default 'active',
  frozen_from date, frozen_to date,
  pt_sessions_total int default 0, pt_sessions_used int default 0,
  addons jsonb not null default '[]',               -- [{plan_id, name, price_paise}]
  created_by uuid references staff, created_at timestamptz default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid not null references branches,
  member_id uuid not null references members,
  membership_id uuid references memberships,
  event_registration_id uuid,
  amount_paise int not null check (amount_paise > 0),
  method pay_method not null, reference text,
  received_on date not null default current_date,
  received_by uuid references staff,
  receipt_no text not null,                         -- per gym sequence, e.g. IT/26-27/000123
  note text, voided_at timestamptz, void_reason text,
  created_at timestamptz default now()
);

create table counters (gym_id uuid references gyms on delete cascade, key text, value bigint not null default 0, primary key (gym_id, key));
-- next_number(gym_id, key) → bigint, atomic (update … returning)
```

**Derived member status** — create view `member_status_v` (security invoker) returning per member:
`current_membership_id, plan_name, ends_on, balance_paise, status, days_left, last_visit_at, visits_14d`.

Status rules (in this order):
1. `frozen` — current membership state is frozen and today is within the freeze dates.
2. `inactive` — no membership, or `today > ends_on + grace_days`.
3. `in_grace` — `ends_on < today ≤ ends_on + grace_days`.
4. `fee_due` — balance > 0 (price − discount − paid).
5. `expiring` — `ends_on − today ≤ 7`.
6. `active`.

UI labels: Active, Expiring, Fee due, In grace, Inactive, Frozen (tag colours as in the prototype).

Freezing extends `ends_on` by the frozen days when the freeze ends.

### 7.5 App access (codes and devices)
```sql
create table member_codes (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid not null references members on delete cascade,
  code_hash text not null,                          -- crypt(code, gen_salt('bf'))
  last2 text not null,                              -- show as ••••03
  created_by uuid references staff, created_at timestamptz default now(),
  revoked_at timestamptz
);
create unique index one_live_code on member_codes(member_id) where revoked_at is null;

create table member_devices (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members on delete cascade,
  device_id text not null,                          -- random id saved on the phone
  label text,                                       -- "Android · Chrome"
  first_seen timestamptz default now(), last_seen timestamptz default now(),
  revoked_at timestamptz,
  unique (member_id, device_id)
);

create table code_requests (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid references members,                -- null if phone not found
  phone text not null, name text,
  status text not null default 'open' check (status in ('open','verified','issued','sent','rejected')),
  note text, handled_by uuid references staff, created_at timestamptz default now()
);

create table signin_attempts (
  id bigint generated always as identity primary key,
  gym_id uuid, phone text, ip inet, ok boolean, reason text, created_at timestamptz default now()
);
```

### 7.6 Attendance, approvals, PT
```sql
create table checkins (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid not null references branches,
  member_id uuid not null references members on delete cascade,
  at timestamptz not null default now(), day date not null,   -- day in gym timezone
  method checkin_method not null, by_staff uuid references staff,
  unique (member_id, day)                                      -- one check-in a day
);

create table staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references staff on delete cascade,
  branch_id uuid not null references branches,
  started_at timestamptz not null default now(), ended_at timestamptz
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid references branches,
  kind approval_kind not null,
  member_id uuid references members on delete cascade,
  staff_id uuid references staff on delete cascade,
  payload jsonb not null default '{}',   -- freeze:{from,to,reason} renew:{plan_id,pay_at_desk} leave:{from,to,reason,cover_staff_id} device:{device_label}
  status approval_status not null default 'open',
  decided_by uuid references staff, decided_at timestamptz, decision_note text,
  created_at timestamptz default now()
);

create table pt_sessions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  trainer_id uuid not null references staff, member_id uuid not null references members on delete cascade,
  starts_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','done','missed','cancelled')),
  note text
);
```

### 7.7 Growth and communication
```sql
create table leads (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid references branches,
  name text not null, phone text not null,
  source text,                 -- Walk-in, Instagram, Google, Referral, Other
  goal text, gender text, age_band text, preferred_time text, pt_interest boolean default false,
  temperature lead_temp not null default 'warm',
  stage lead_stage not null default 'new', lost_reason text,
  follow_up_on date, assigned_to uuid references staff,
  member_id uuid references members, notes text,
  created_by uuid references staff, created_at timestamptz default now()
);
alter table members add foreign key (lead_id) references leads on delete set null;

create table announcements (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid references branches,
  title text not null, body text not null,
  audience text not null check (audience in ('all_members','active','expiring','fee_due','pt','women','staff')),
  also_whatsapp boolean default false,
  send_at timestamptz not null default now(), sent_at timestamptz, reach int,
  created_by uuid references staff, created_at timestamptz default now()
);

create table notifications (                         -- the in-app inbox
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  app app_kind not null,
  category text not null,      -- gym, trainer, offers, fees, events, members, codes, tasks, approvals
  title text not null, body text, link text,
  read_at timestamptz, created_at timestamptz default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  app app_kind not null,
  endpoint text unique not null, p256dh text not null, auth text not null,
  created_at timestamptz default now()
);

create table issues (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade, branch_id uuid references branches,
  member_id uuid references members on delete set null, reported_by_staff uuid references staff,
  area text not null check (area in ('equipment','cleanliness','staff','other')),
  text text not null, photo_path text,
  status issue_status not null default 'open', assigned_to uuid references staff,
  fixed_at timestamptz, created_at timestamptz default now()
);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid not null references members on delete cascade,
  stars int not null check (stars between 1 and 5), text text,
  reply text, replied_by uuid references staff, created_at timestamptz default now()
);

create table events (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade, branch_id uuid references branches,
  name text not null, kind text,                    -- Strength competition, Challenge, Workshop…
  starts_on date not null, ends_on date,
  fee_paise int not null default 0, categories text[] not null default '{}',
  description text, cover_path text,
  published boolean not null default false,
  created_by uuid references staff, created_at timestamptz default now()
);
create table event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events on delete cascade,
  member_id uuid not null references members on delete cascade,
  category text, paid boolean not null default false, approved boolean not null default false,
  created_at timestamptz default now(), unique (event_id, member_id)
);
```

### 7.8 Operations
```sql
create table expenses (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade, branch_id uuid references branches,
  category text not null,      -- Rent, Salaries, Electricity, Equipment, Marketing, Supplies, Other
  amount_paise int not null, spent_on date not null, note text, receipt_path text,
  created_by uuid references staff, created_at timestamptz default now()
);

create table checklist_tasks (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade, branch_id uuid not null references branches,
  name text not null, slot shift_slot not null,
  assignee_role staff_role, assignee_staff uuid references staff,   -- one of the two
  proof proof_kind not null default 'none',
  qr_token text unique default encode(gen_random_bytes(12),'hex'),   -- sticker for proof = qr
  active boolean not null default true, sort int default 0
);
create table checklist_done (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references checklist_tasks on delete cascade,
  day date not null, done_by uuid references staff, done_at timestamptz default now(),
  photo_path text, note text, unique (task_id, day)
);

create table activity_log (
  id bigint generated always as identity primary key,
  gym_id uuid not null references gyms on delete cascade,
  actor_user uuid, actor_label text,    -- "Reshma (front desk)", "Aparna R. (member)"
  action text not null,                 -- payment.collected, code.issued, member.created …
  entity text, entity_id uuid, details jsonb, at timestamptz default now()
);
```

### 7.9 Workouts, diet, progress
```sql
create table exercises (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid references gyms on delete cascade,   -- null = global library
  name text not null, muscles text[] not null default '{}',  -- quads, glutes, hamstrings, chest, back, shoulders, biceps, triceps, core, calves
  equipment text, video_url text
);

create table workout_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid references members on delete cascade,  -- null = template
  author text not null check (author in ('trainer','member')),
  created_by_staff uuid references staff,
  name text not null, goal text, notes text,
  active boolean not null default true, created_at timestamptz default now()
);
create table workout_days (id uuid primary key default gen_random_uuid(), plan_id uuid not null references workout_plans on delete cascade, idx int not null, name text not null);
create table workout_items (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references workout_days on delete cascade, idx int not null,
  exercise_id uuid references exercises, exercise_name text not null,   -- name kept for custom exercises
  sets int not null default 3, reps text not null default '10', rest_sec int, note text
);

create table workout_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members on delete cascade,
  day_id uuid references workout_days on delete set null,
  day date not null, finished_at timestamptz
);
create table set_logs (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null references workout_logs on delete cascade,
  exercise_name text not null, exercise_id uuid references exercises,
  set_no int not null, reps int, weight_kg numeric(6,2), done boolean not null default true,
  created_at timestamptz default now()
);

create table diet_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  member_id uuid references members on delete cascade,   -- null = template
  author text not null check (author in ('trainer','member')),
  created_by_staff uuid references staff,
  name text not null, kcal_target int, notes text, active boolean not null default true
);
create table diet_meals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references diet_plans on delete cascade,
  meal text not null check (meal in ('breakfast','lunch','snack','dinner')),
  items text[] not null default '{}'
);
create table meal_logs (member_id uuid references members on delete cascade, day date, meal text, done boolean default true, primary key (member_id, day, meal));
create table water_logs (member_id uuid references members on delete cascade, day date, glasses int not null default 0, primary key (member_id, day));
create table body_metrics (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members on delete cascade,
  day date not null, weight_kg numeric(5,1), waist_cm numeric(5,1), body_fat_pct numeric(4,1),
  unique (member_id, day)
);
```

### 7.10 Helper functions (security definer, `set search_path = ''`)
```sql
-- current staff row for this gym (null if none)
create function public.my_staff_id(g uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s where s.gym_id = g and s.user_id = (select auth.uid()) and s.status = 'active'
$$;
create function public.is_owner(g uuid) returns boolean ...      -- role = 'owner'
create function public.has_perm(g uuid, p text) returns boolean ... -- owner OR p = any(permissions)
create function public.in_branch(b uuid) returns boolean ...      -- owner of that gym OR staff_branches row
create function public.my_member_id() returns uuid ...            -- members.id where user_id = auth.uid()
create function public.member_can_use_app(m uuid) returns boolean ... -- status not inactive
create function public.next_number(g uuid, k text) returns bigint ...
create function public.log_activity(g uuid, action text, entity text, id uuid, details jsonb) returns void ...
```
Wrap `auth.uid()` as `(select auth.uid())` in policies for performance.

### 7.11 RLS — the rules to implement (write pgTAP tests for each)

| Table | Member (own) | Trainer | Front desk / Manager | Owner |
|---|---|---|---|---|
| gyms | read branding | read | read | read + update |
| branches | read own gym | read | read | all |
| members | read/update **own** row (limited columns via RPC) | read assigned + branch; insert (if `members`) | read/write in their branches | all |
| memberships, payments | read own | read assigned (no amounts unless `collect`) | read/write in branches if `collect` | all |
| member_codes | none (never readable) | via RPC only (`codes`) | via RPC only | via RPC only |
| checkins | read own; insert via RPC | read branch | read/write branch | all |
| approvals | read own; insert own (freeze/renew) | read own leave; insert leave | read/decide branch | all |
| leads | — | — | `leads` + branch | all |
| notifications | own rows only (all roles) | | | |
| workout/diet plans | read own + trainer-made; CRUD own (`author='member'`) | CRUD for assigned members + templates | read | all |
| logs (workout/meal/water/body) | CRUD own | read assigned | — | read |
| issues | insert + read own | insert, read branch | read/assign branch | all |
| ratings | insert/read own | — | read | read + reply |
| expenses | — | — | `expenses` | all |
| checklist_* | — | read tasks for role/branch; insert done | read/insert | all |
| activity_log | — | — | read if `reports` | read |

**All writes that change money, codes, status or another person's data go through RPCs** (section 8.2), not direct table writes. RPCs check permissions and write `activity_log`.

### 7.12 Storage buckets
- `branding` (public read): logos, event covers.
- `members` (private): member photos, issue photos. Path `{gym_id}/{member_id}/…`.
- `checklists` (private): proof photos. Path `{gym_id}/{yyyy-mm-dd}/{task_id}.jpg`.
- `receipts` (private): expense bills.
Storage policies mirror table RLS using the path's `gym_id`. Compress photos on the client to ≤ 1280 px, JPEG 0.8.

---

## 8. Server logic

### 8.1 Edge Functions (Deno, in `supabase/functions`)

| Function | Auth | What it does |
|---|---|---|
| `member-signin` | public | Input `{slug, phone, code, device_id, device_label}`. Steps: (1) rate limit — max 5 failed attempts per phone per 15 min and 30 per IP per hour (`signin_attempts`); (2) find member by gym + normalised phone; (3) check a live code exists and `crypt(code, code_hash) = code_hash`; (4) check status is not `inactive` → else return `{error:'expired'}`; (5) device check: if `device_id` already registered → ok; else if live devices < `gyms.devices_per_code` → register; else return `{error:'device_limit'}`, insert an `approvals(kind='device')` row and notify owner/front desk ("Sign-in alert: 3rd phone tried for Aparna R."); (6) get or create the auth user for the member (email `m-{member_id}@members.gympulse.invalid`, `email_confirm: true`, link `members.user_id`); (7) `auth.admin.generateLink({type:'magiclink', email})` and return `{token_hash, first_time: onboarded_at is null, also_staff: boolean}`. The client calls `supabase.auth.verifyOtp({type:'magiclink', token_hash})` to get a session. Never email anything. |
| `member-request-code` | public | Input `{slug, phone, name?}`. Rate limited. Creates `code_requests` row (member_id if phone matches) and notifies staff with `codes` permission. Always answers "Request sent — the gym will share your code" (don't reveal whether the phone exists). |
| `staff-signin` | public | Input `{slug, identifier, password}`. If identifier is a phone, look up the staff row's auth email (real or synthetic `s-{staff_id}@staff.gympulse.invalid`), then `signInWithPassword` server-side and return the session; client calls `supabase.auth.setSession`. Same rate limits. Returns the list of roles/gyms for the role chooser. |
| `staff-invite` | owner/`staff` perm | Creates the auth user + staff row. With email → `inviteUserByEmail` (they set a password). Phone only → owner sets a temporary password shown once; must change on first sign-in. |
| `staff-reset` | owner/`staff` perm | Sends a reset email, or sets a new temporary password for phone-only staff. Also "sign out of all devices". |
| `register-gym` | public | Creates gym, first branch, owner auth user + staff row, default plans, default checklist, default exercises link. Returns the subdomain. |
| `send-push` | internal (DB webhook on `notifications` insert, or `pg_net`) | Sends Web Push to the user's subscriptions for that app; deletes subscriptions that return 404/410. |
| `run-automations` | cron | See 8.3. |
| `send-announcements` | cron (every 5 min) | Sends due announcements: builds the audience, inserts `notifications`, sets `sent_at`, `reach`. |

Use the secret key only inside Edge Functions. Validate every input with Zod. Return friendly error codes the UI maps to copy.

### 8.2 Database RPCs (Postgres functions, `security definer`, permission checked inside)

- `issue_member_code(member_id) → text` — `codes` perm; revokes old code, generates 6 random digits, stores hash + last2, returns the plain code **once** (UI shows it with Copy and "Share on WhatsApp" (`https://wa.me/91XXXXXXXXXX?text=…`)). Marks related `code_requests` as `issued`.
- `reset_member_devices(member_id)` — removes devices (signs the member out of all phones).
- `create_member(payload) → member` — `members` perm. Generates `member_no`, optional first membership + payment, optional code. Used by owner portal and trainer "Add member". Optional `lead_id` converts the lead (`stage = 'joined'`).
- `update_my_profile(payload)` — member edits own allowed fields (name, email, dob, emergency, height, goal, leaderboard, language, notify).
- `collect_payment(member_id, plan_id, addons[], amount_paise, method, reference, received_on, part_payment boolean, offer_id?) → {receipt_no}` — `collect` perm. Creates/extends the membership (renewal starts the day after the current `ends_on`, or today if inactive), records payment, writes activity, notifies the member ("Payment received ₹… · receipt …"), closes an open `renew` approval.
- `void_payment(payment_id, reason)` — owner only (owner PIN if `rules.owner_pin`).
- `check_in_qr(branch_token)` — member; validates token belongs to the member's gym, member can use app, gym not closed today (weekly off / full-day holiday) → one row per day. Returns streak.
- `desk_check_in(member_id, branch_id)` — `checkin` perm.
- `request_freeze(from, to, reason)`, `request_renewal(plan_id)` — member; creates approval, notifies staff.
- `request_leave(from, to, reason, cover_staff_id)` — trainer.
- `decide_approval(id, approve boolean, note)` — owner/manager. Freeze → set membership frozen; leave → mark staff off; device → allow extra device once. Notifies the requester.
- `assign_issue(id, staff_id)`, `fix_issue(id)`, `reply_rating(id, text)`.
- `send_plan(member_id, workout_days[], diet_meals[])` — trainer with `workouts`; replaces the member's active trainer plan; notifies member "New plan from Neethu".
- `publish_event(...)`, `register_for_event(event_id, category)`, `approve_registration(id)`, `mark_registration_paid(id)`.
- `complete_checklist_task(task_id, qr_token?, photo_path?)` — proof = qr requires matching token.
- `start_shift(branch_id)` / `end_shift()`.
- `dashboard_kpis(gym_id, branch_id null, period 'today'|'week'|'month')` → collected, payments count, check-ins, on the floor (checked in within last 90 min), fees due count + amount, new members, expiring this week.
- `report_collections / report_dues / report_attendance / report_leads / report_trainers (gym, branch, from, to)` → rows for tables and CSV.
- `retention_list(gym, branch)` → members absent ≥ 5 days, expiring, in grace, with suggested action.

### 8.3 Scheduled jobs (`pg_cron`, times in IST)
- **00:10** `refresh_statuses()` — notify members turning `expiring` (7 days before, if `renew7`), `in_grace` (on day 1 and day 3 if `grace3`), and members who become `inactive` today. Revoke inactive members' sessions (delete their refresh tokens/sessions via a security-definer function) and mark their codes revoked.
- **09:00** absence nudges (`absent5`): members with no check-in for 5 days (skip closed days and frozen members) → member notification + assigned trainer's "Members to call" list.
- **08:00** birthdays (`birthday`).
- **Every 5 min** `send-announcements`.
- **Monthly 1st** review request (`review`, off by default).
- Closed days (weekly off, holidays) never break streaks and never count as absences.

---

## 9. Authentication flows (detail)

### Member
1. **Splash** (gym colour, logo, name, tagline) → tap.
2. **Install sheet** on first open (section 10) → Install or "Continue in browser".
3. **Welcome / Sign in**: mobile number + 6-digit code. Link "Don't have a code? Ask the gym" → `member-request-code` → "Request sent".
4. Errors: wrong code ("That code doesn't match. Check with the front desk."), expired ("Your plan ended on 4 Dec. Renew at the desk to use the app again." + gym phone/WhatsApp), device limit (device-blocked screen: "This code is already used on 2 phones. We've told the gym." with "Ask to reset my phones").
5. If the phone also belongs to a staff member → **Choose** screen: "Open as member" / "Open trainer app" (goes to `/t/signin` with phone pre-filled).
6. First time → **Is this right?** screen (name, email, DOB, emergency contact, height, goal, leaderboard switch) → **Onboarding** (10 steps: gender, age, weight, height, goal, level, health conditions, preferred time, days per week, pick a trainer / no trainer) → Home.
7. Session persists (Supabase refresh tokens). Sign out from Profile. Device id: `crypto.randomUUID()` saved in `localStorage` and IndexedDB.

### Staff (trainer app and owner portal)
- Sign in with **Mobile + password** or **Email + password** (segmented). "Forgot password?" → email reset link (Supabase `resetPasswordForEmail`, redirect to `/admin/reset` or `/t/reset`). Phone-only staff see "Ask the owner to reset it".
- Account with several roles/gyms → **Choose where to go** (e.g. Owner · all branches, Owner · one branch, Front desk view).
- "Stay signed in for 30 days" on trusted computers. If `rules.signout_after_shift`, trainer sessions end at `end_shift()`.
- Trainer after sign-in → **Check in** to the branch (QR or button) → **Opening checklist** (tasks for slot `opening` and their role) → "All set · start my shift" or "Finish later (n left)" → Today.
- Strong passwords when `rules.strong_passwords` (≥ 8 chars, not all digits).
- Owner PIN (4–6 digits) required for: discounts above 10%, voiding payments, deleting members/staff.

---

## 10. Progressive Web App — mandatory for every type of user

GymPulse is **coded as a PWA from the first commit**. Every user, on every device, gets an installable app. Nothing is "website only".

### 10.1 Who installs what

| User type | App | Scope | Main device | Install name (example) | Orientation |
|---|---|---|---|---|---|
| Member | Member app | `/m/` | Phone | Iron Temple Fitness | portrait |
| Trainer | Trainer app | `/t/` | Phone | Iron Temple Coach | portrait |
| Housekeeping / floor staff | Trainer app (reduced: checklists, issues, inbox, profile) | `/t/` | Phone | Iron Temple Coach | portrait |
| Front desk | Owner portal (front desk view) | `/admin/` | Desk computer / tablet | Iron Temple Admin | any |
| Manager | Owner portal (their branches) | `/admin/` | Computer / tablet / phone | Iron Temple Admin | any |
| Owner | Owner portal (all branches); may also install the trainer app | `/admin/` | Computer / tablet / phone | Iron Temple Admin | any |
| New gym owner (sign-up) | Public site `gympulse.app` | `/` | Any | GymPulse | any |

- The owner portal must also be **fully usable and installable on a phone** (owners check the dashboard on the go): sidebar becomes a drawer, tables become cards below 700 px.
- Each app is its own PWA: its own **manifest, service worker, scope, icon and name**. Installing one does not install the others. A person with two roles (e.g. owner + trainer) can install both side by side.
- Each gym's apps are distinct (`id` includes the gym slug), so a trainer who works at two gyms can install both.

### 10.2 Manifest (generated per gym and app by a route handler)
```json
{
  "id": "/m/?gym=irontemple",
  "name": "Iron Temple Fitness",
  "short_name": "Iron Temple",
  "description": "Workouts, diet, check-in and membership",
  "start_url": "/m/?source=pwa",
  "scope": "/m/",
  "display": "standalone",
  "display_override": ["standalone", "minimal-ui"],
  "orientation": "portrait",
  "theme_color": "<gyms.member_color>",
  "background_color": "<splash colour>",
  "icons": [
    {"src": "/icons/m/192.png", "sizes": "192x192", "type": "image/png"},
    {"src": "/icons/m/512.png", "sizes": "512x512", "type": "image/png"},
    {"src": "/icons/m/512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
  ],
  "shortcuts": [
    {"name": "Check in", "url": "/m/?action=checkin"},
    {"name": "Today's workout", "url": "/m/workout"}
  ],
  "screenshots": [ "… narrow (phone) and wide (desktop) screenshots for the richer install dialog …" ]
}
```
- Trainer shortcuts: Today, Add member, Collect fee. Portal shortcuts: Collect fee, Members, Dashboard.
- Icons are drawn from the gym logo (or initials on the gym colour) by `app/icons/[app]/[size]/route.tsx`; add `apple-touch-icon` 180 px, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, iOS splash images, `theme-color` meta for light and dark.
- When the owner changes the logo or colours, the manifest updates (installed apps pick it up on the browser's next manifest check).

### 10.3 Service workers (one per scope)
- Registered from each app's layout with `scope: '/m/' | '/t/' | '/admin/'`. Built with Serwist (or Workbox).
- **Precache** the app shell (HTML shell, JS, CSS, fonts, icons, the offline page).
- **Runtime caching**: static assets cache-first; images stale-while-revalidate; Supabase REST/RPC requests network-first, never cached by the service worker (data offline comes from the TanStack Query cache in IndexedDB instead, so RLS-scoped data is never shared between users).
- **Navigation fallback**: an app-styled offline page, never the browser's dinosaur.
- On **sign out**: clear the query cache, IndexedDB data and outbox for that user.
- **Updates**: new worker waits → toast "New version ready · Reload" → `skipWaiting` + reload. Never force-reload in the middle of a form.

### 10.4 Install experience (all users)
- Shown on first open of each app, after the splash, as a bottom sheet (phone) or card (computer):
  - **Android / Chrome / Edge / Samsung Internet**: capture `beforeinstallprompt`, show our sheet (benefits: "Opens instantly · Works offline · Reminders"), call `prompt()` on Install, record the outcome.
  - **iPhone / iPad (Safari)**: steps with simple illustrations: Share → Add to Home Screen → Add. If the user is in Chrome on iOS or an in-app browser (WhatsApp, Instagram), first tell them to open the link in Safari.
  - **Computer (Chrome / Edge)**: install button in our card + where the browser's install icon is; owner sign-in page has the "Install GymPulse on this computer" card.
- Segmented Android / iPhone / Computer tabs so staff can help members at the desk.
- "Continue in browser" hides the sheet for 7 days. An **Install app** row is always available in Profile (member, trainer) and Settings → Apps & install (portal).
- Never shown when already installed (`matchMedia('(display-mode: standalone)')`, `navigator.standalone` on iOS). Track installs (`appinstalled` event) per app in analytics.
- The gym link + QR to share (Settings → Apps & install) opens the member app and leads straight into this flow.

### 10.5 Offline behaviour by user type

| User | Works offline (after first load) | Needs connection (clear message) |
|---|---|---|
| Member | Home, today's workout + logging sets (outbox), diet plan + ticking meals/water (outbox), own plans, progress history, membership card with member no., inbox already received | Check-in, renew/freeze requests, events apply, feedback with photo (queued if possible) |
| Trainer / housekeeping | Today list, my members and their plans, checklist ticks (outbox; photo proofs upload when back online), inbox | Collect fee, give codes, add member, send plan |
| Front desk / manager / owner | Last loaded dashboard and member list (read-only, marked "as of 9:41") | Every write: payments, codes, check-ins, approvals, settings |

- **Outbox**: queued writes stored in IndexedDB with an idempotency key (`client_id uuid` column on log tables, unique) so a retry never duplicates; flushed on `online`, on app start, and with Background Sync where supported.
- **Offline banner** at the top: "You're offline — showing saved data". Disabled buttons explain why.
- **Money, codes and check-ins are never queued offline** (avoids double payments and fake check-ins).

### 10.6 Native-feel requirements
- Standalone display, gym splash, no browser UI; status-bar colour follows theme.
- Fixed bottom nav with safe areas (section 5); no layout jump when the keyboard opens; `overscroll-behavior: contain` on scroll areas; no pull-to-refresh fight (add our own pull-to-refresh on lists).
- Page transitions ≤ 200 ms; skeletons instead of spinners; optimistic UI for ticks and set logging.
- Camera for QR scanning (check-in, checklist stickers) and photo capture (`<input capture>`), with permission explanations.
- Share via Web Share API (receipts, codes, gym link) with WhatsApp `wa.me` fallback.
- App badge (`navigator.setAppBadge`) with unread inbox count where supported.
- Wake lock during a workout session (screen stays on) where supported.
- Deep links from push notifications open the right screen inside the installed app.

### 10.7 Push notifications (all user types)
- Web Push with VAPID; one subscription per user per app (`push_subscriptions.app`).
- Ask only after a user action (member: after first check-in or Profile → Notify me; staff: on first sign-in card "Get alerts for code requests and approvals").
- iPhone: only when installed to the Home Screen on iOS 16.4+ — the UI says so and links to the install steps.
- Per-category switches (section 15) respected server-side before sending. Health details never appear in push text.

### 10.8 PWA acceptance checks (run for `/m`, `/t` and `/admin`, every phase from Phase 0)
- Chrome DevTools → Application: manifest valid, service worker active for the right scope, installable.
- Lighthouse: installable, `theme-color`, maskable icon, offline page, Best Practices ≥ 90, Performance ≥ 85 on mobile.
- Installed and opened on: Android Chrome, iPhone Safari (Home Screen), Windows/Mac Chrome or Edge.
- Airplane mode test per section 10.5.
- Playwright: `display-mode: standalone` emulation; service worker registered; offline navigation shows the offline page; outbox syncs after reconnect.

---

## 11. Member app (`/m`) — screens

Bottom nav (fixed): **Home · Workout · Diet · Progress · Profile**. Floating check-in QR button on Home. Inbox bell in the header.

| Screen | Content and behaviour |
|---|---|
| **Home** | Date + "closed Sunday"/holiday note; "Hi, {first name}"; big **Check in** card (scan branch QR → success state with streak); streak (closed days don't break it); today's workout summary with Start; diet progress (meals ticked, water); membership mini-card (plan, days left, status tag, Renew when expiring/grace); latest announcement; upcoming event. |
| **My plan** | Trainer's plan (days and exercises) + diet; "From Neethu · updated 2 Dec". |
| **Workout** | Segmented **Today / My own plan**. Today: exercises with sets; tap a set to mark done, ± 2.5 kg buttons, reps; Finish → summary (volume, PRs). My own plan: create days, add exercises from the library (searchable, datalist) or quick-add, edit sets/reps, delete. |
| **Diet** | Segmented **Today / My own plan**. Meals (breakfast, lunch, snack, dinner) with items and tick; water glasses (+/–); own plan builder (add/remove foods per meal). |
| **Progress** | Weight log (add today's weight, line chart), measurements, attendance calendar (closed days shaded), streak, best month. |
| **Lifts** | Front/back **body map** coloured by muscles trained in the last 7 days; PR list; chart for a chosen lift (e.g. back squat). |
| **Membership** | Digital membership card (member no, plan, valid till, status); payment history with receipts; **Renew** (choose plan → request; "pay at the desk"); **Going away?** freeze request (dates, reason) — status shown; add-ons. |
| **Events** | Published events; apply with category; shows fee, paid/approved state. Leaderboard (only members with `on_leaderboard`). |
| **Inbox** | Notifications with filter chips (All, Gym, Trainer, Offers, Fees, Events); mark all read. |
| **Feedback** | Report an issue (area chips, text, optional photo) + "Rate the gym" (1–5 stars + comment). Shows my past reports and their status. |
| **Profile** | Editable details (name, email, DOB, emergency contact), body & health (height, goal, conditions), trainer, **Notify me** switches (workout reminders, fee reminders, offers, events), Language (English / Malayalam — build with i18n keys from day one, ship English first), theme Light/Dark/Auto, Install app, devices signed in, Sign out. |

## 12. Trainer app (`/t`) — screens

Bottom nav: **Today · Members · Plans · Events · Profile**. Header: theme toggle, inbox bell.

| Screen | Content and behaviour |
|---|---|
| **Check-in + Opening checklist** | After sign-in each day: shift check-in, then tasks (tick; QR sticker scan or photo when required), "Something's broken? Report it", start shift. |
| **Today** | KPIs (my members, renewal rate, PT sessions today); **+ Add member** and **₹ Collect fee** buttons (permission-based); **App code requests** card (count → Codes); PT sessions timeline (Done / Missed / Next); **Members to call** (absent, missed PT, expiring) with Call and WhatsApp buttons and "called" tick. |
| **Members** | Search + filters (My PT, Assigned, All gym, Needs attention); list with status tags. |
| **Member detail** | Profile, health notes, goal, attendance, weight trend, current plan; **Edit workout**, **Edit diet**, Call, WhatsApp, Collect fee (if allowed), Give/reset app code (if allowed). |
| **Plans** | Builder for any assigned member: pick template or start blank, days → exercises (library search), sets/reps; diet text/meals; **Send to member**. Templates list (create/edit). |
| **Add member** | Name, phone, DOB, gender, height, weight, health chips, goal, plan, PT yes/no → creates member (and optional payment + code). |
| **Collect fee** | Pick member, plan, method, part payment, received date → receipt. |
| **Codes** | Requests (verify by call → Generate → Share on WhatsApp / Mark sent), plus search a member to give/reset a code. |
| **Events** | Create/publish (if allowed), see registrations, approve. |
| **Inbox** | Notifications. |
| **Earnings** | **Phase 2** — show "Coming soon" card. |
| **Profile** | "Shown to members" (certifications, specialities, languages, bio), **Taking new PT clients** switch, Notify me switches, **Request leave** (dates, reason, cover trainer) with status, theme, install, sign out. |

## 13. Owner portal (`/admin`) — pages

All data pages have the **branch filter** (each branch + All branches).

| Page | Content and behaviour |
|---|---|
| **Sign-in** | Split screen: brand panel + install card; sign-in card (Mobile/Email + password, Forgot, Register your gym); role chooser. |
| **Dashboard** | Period **Today / Week / Month**; "Gym closed" banner with Set/edit holidays; KPIs (collected, check-ins, on the floor, fees due); **Compare branches** table when "All branches"; collected this month donut by plan/method; check-ins by hour bars; approvals preview; today's tasks progress; latest activity. Quick actions: Add member, Collect fee. |
| **Attendance** | Live list today (name, time, method); desk check-in with search; per-day counts; branch QR display/print ("Print check-in QR"). |
| **Collect fee** | Member picker (search modal), plan, add-ons, offer, method, reference, **received on** date, part payment amount, total → receipt (print/share on WhatsApp). Today's payments list. |
| **Approvals & alerts** | Freeze, renewal, leave, device requests with Approve/Reject; sign-in alerts; renewals link to Collect fee. |
| **Members** | Table with search and status filters (All, Active, Expiring, Fee due, In grace, Inactive, Frozen), add/edit member modal (incl. health chips, trainer), detail panel: profile, membership, **last 14 days** dots, **payment history**, app code, actions (collect, freeze, give code, reset phones, WhatsApp). Import from CSV (Phase 1.5). |
| **App codes** | **Rules** (phones per code 1/2/3; who can give codes); **sign-in alert** card (Reset code / It's fine); requests; members with code status (••••03 · 1 phone) and Reset; **code log**. |
| **Retention** | At-risk lists: absent 5+ days, expiring this week, in grace, inactive this month — with Call/WhatsApp/Assign to trainer. Automations switches (grace reminder day 1 & 3, absent 5 days, birthday wish, renewal 7 days before, review request). |
| **Leads** | Kanban: New · Contacted · Trial · Joined · Lost (move with buttons; drag optional). Add enquiry: name, phone, source, goal, gender, age band, best time, PT interest, **Hot/Warm/Cold**, follow-up date, assigned to. Temperature tag on cards. "Make member" converts a Joined lead. |
| **Announcements** | Templates (Holiday, Offer, Event, Timing change); title, body, audience, branch, also WhatsApp; **Send now / Schedule** (date-time); sent list with reach. |
| **Feedback & issues** | Issues (assign to staff, mark fixed); ratings with average and reply. |
| **Events** | Create/edit (name, date, type, fee, categories, description, cover), publish, registrations (paid ✓, approved ✓). |
| **Daily checklists** | Tasks by slot (Opening, Midday, Closing) and branch; who (role or person); proof (none/QR/photo); today's completion with photos; add/edit/delete; print QR stickers. |
| **Staff & roles** | Table (name, role, branches, shift, status); add/edit modal (name, phone, email, role, branches, shift, pay type + amount, PT commission, certifications, permissions); **detail panel** on row click; send login link / reset password; disable. |
| **Plans & offers** | Membership, PT and add-on plans (edit price, hide/show, add); **Offers** switches (New Year 10% off, Refer a friend, Students 15%, Couple 20%) + custom offers. |
| **Expenses** | Add (category, amount, date, note, bill photo); list by month; totals by category; profit = collections − expenses. |
| **Reports** | Tabs Collections · Dues · Attendance · Leads · Trainers; period chips (Today, This month, Last month, This year, custom); 6-month chart; table; **Export CSV**. |
| **Branches** | Cards per branch (members, manager, type, hours); **Edit**; add branch; open that branch's dashboard; deactivate. |
| **Settings** | Tabs: **Gym & holidays** (name, tagline, logo, weekly off days, holidays list with half-day, grace days) · **Users & access** (Staff / Members: status, sign-in type, send login link, new code, sign out devices) · **Apps & install** (member/trainer colours and default themes with live phone preview, gym link + QR to share, install instructions) · **Security & log** (rules: owner PIN, sign staff out after shift, strong passwords; full activity log) · **My profile** (name, email, phone, password, PIN). |
| **Activity** | Searchable activity log with filters (who, action, date). |

---

## 14. Cross-app flows (must work end-to-end; write Playwright tests)

1. **Code request → sign in**: member taps "Ask the gym" → staff with `codes` see the request (trainer Today card + owner App codes) → verify by call → Generate → share on WhatsApp → member signs in.
2. **Third phone**: member signs in on a 3rd device → blocked screen → owner gets a sign-in alert → "Reset her code" (new code, devices cleared) or "It's fine" (allow once).
3. **Renewal**: member taps Renew → approval "Wants to renew Quarterly · will pay at the desk" → owner/front desk Collect fee → membership extended → member gets "Payment received" + new valid-till date.
4. **Freeze**: member requests 15 days → owner approves → membership frozen, end date extended after the freeze → member notified.
5. **Trainer leave**: trainer requests leave with cover → owner approves → cover trainer and trainer notified; PT sessions in those dates flagged.
6. **Plan sent**: trainer builds a plan in Plans → Send → member sees it in My plan + inbox "New plan from Neethu".
7. **Lead to member**: lead moves New → Contacted → Trial → Joined → Make member (prefilled form) → optional payment + code.
8. **Events**: owner/trainer publishes → members apply → staff mark paid/approved → member sees "You're in".
9. **Issue**: member reports "Treadmill 3 belt slipping" → owner assigns to Manoj → fixed → member notified.
10. **Expiry lifecycle**: plan ends → grace reminders day 1 and 3 → day 8 inactive → sign-in blocked with renew message → payment restores access with the same code.
11. **Opening checklist**: trainer checks in → completes tasks with QR/photo proof → owner Daily checklists shows progress and photos.
12. **Announcement scheduled**: owner schedules for tomorrow 7 am → job sends → members' inboxes + push.

## 15. Notifications matrix (in-app inbox + push if subscribed)

| Trigger | Member | Trainer | Owner / front desk |
|---|---|---|---|
| Code request | | ✓ (if `codes`) | ✓ |
| Sign-in alert (device limit) | | | ✓ |
| Payment received | ✓ | | |
| Renewal / freeze request | | | ✓ |
| Request decided | ✓ | ✓ (leave) | |
| Expiring in 7 days / in grace / inactive | ✓ | ✓ (assigned) | daily summary |
| Absent 5 days | ✓ | ✓ (assigned) | Retention list |
| New plan from trainer | ✓ | | |
| Missed PT session | | ✓ | |
| Announcement | ✓ (audience) | ✓ (if staff audience) | |
| Event published / registration decided | ✓ | ✓ (new registration if creator) | ✓ |
| Issue status changed | ✓ (reporter) | ✓ (assignee) | ✓ (new issue) |
| New rating | | | ✓ |
| Checklist overdue (1 h after slot) | | ✓ (assignee) | ✓ |

WhatsApp in MVP = `wa.me` links that open WhatsApp with a prefilled message (no API cost). WhatsApp Business API is Phase 2.

## 16. Seed data (`supabase/seed.sql`)

Recreate the prototype's demo gym so the app looks real on day one:
- Gym **Iron Temple Fitness** (`irontemple`), tagline "Stronger every visit", prefix `IT`, weekly off Sunday, grace 7, 2 phones per code, member colour `#16181D`, trainer colour `#7C5CFF`.
- Branches: Iron Temple Fitness (Kadavanthra, unisex, 5–11 am, 4–10 pm), Iron Temple Ladies (Edappally, women only, 6–11 am, 4–9 pm), PowerHouse Gym (Kakkanad, unisex, 5:30–11 am, 4:30–10:30 pm).
- Holidays: 25 Dec 2026 Christmas, 1 Jan 2027 New Year (half day), 26 Jan Republic Day, 14 Apr Vishu.
- Plans: Monthly ₹1,500 · Quarterly ₹3,999 · Half-yearly ₹7,499 · Yearly ₹12,999 · PT 12 sessions ₹6,000 · Locker ₹300/month · Diet plan ₹500/month.
- Staff: Anand (owner), Reshma K. (front desk), Vishnu M. (trainer), Neethu S. (trainer, two branches), Akhil R. (trainer, PowerHouse), Manoj (housekeeping), Divya Nair (manager, Ladies). Password for all demo staff: set in `seed.sql` comment, local only.
- 10 members from the prototype (Aparna R. IT-1001 code 418203, Sneha Menon, Kiran Das, Divya P., Ajay K., Joel Mathew, Mohammed A., Rahul S., Anjali V., Fathima N.) with memberships that produce every status, plus ~300 generated members for realistic dashboards.
- Leads (6, all stages), 2 events, 1 announcement, 2 issues, 2 ratings, December expenses, 8 checklist tasks, ~60 days of check-ins and payments, a global exercise library (~80 exercises with muscles) and a food list.

## 17. Build phases (stop and report after each)

**Phase 0 — Setup**
Next.js + TS + Tailwind, Supabase CLI local, lint/format, env handling, tenant middleware, design tokens and UI components, theme switch, Storybook-like `/dev/ui` page. **PWA foundation for all three apps**: per-gym manifests and icons, a service worker per scope (`/m/`, `/t/`, `/admin/`), offline page, install sheet/card for Android, iPhone and computer, update toast. ✅ Check: `/dev/ui` shows every component in light and dark; `/m`, `/t` and `/admin` placeholder pages each install as a separate app (section 10.8).

**Phase 1 — Database and security**
All migrations (section 7), helper functions, RLS for every table, storage buckets/policies, generated TypeScript types, seed. ✅ Check: `supabase test db` passes RLS tests: a member can't read another member; a trainer can't read payments without `collect`; staff of branch A can't see branch B; nobody can read `member_codes`.

**Phase 2 — Auth**
`member-signin`, `member-request-code`, `staff-signin`, `staff-invite`, `staff-reset`, password reset pages, role chooser, device registration, rate limits. ✅ Check: Playwright — member code sign-in, wrong code, expired, 3rd phone; staff phone and email sign-in; reset email in local Inbucket/Mailpit.

**Phase 3 — Owner portal core**
Shell + sidebar + branch filter, Dashboard, Members (list/detail/add/edit), Collect fee + receipts, App codes, Approvals, Attendance + desk check-in, Plans & offers, Branches, Settings (gym, holidays, users, apps, security), phone layout for the portal. ✅ Check: flows 1, 2, 3, 4 from section 14 work with seed data; the portal installs on a computer and on a phone (section 10.8).

**Phase 4 — Member app**
Shell (fixed bottom nav, safe areas), splash, install sheet, sign-in, details, onboarding, Home + QR check-in, Workout (today + own), Diet (today + own), Progress, Lifts body map, Membership (renew, freeze), Events, Inbox, Feedback, Profile. ✅ Check: Playwright at 393×852; nav stays fixed while scrolling; works offline for Home/Workout/Diet after first load; installs and runs standalone on Android and iPhone (section 10.8).

**Phase 5 — Trainer app**
Sign-in, shift check-in + opening checklist, Today, Members + detail, Plans builder + templates + send, Add member, Collect fee, Codes, Events, Inbox, Profile (shown to members, taking clients, leave), reduced housekeeping view. ✅ Check: flows 5, 6, 11; installs and runs standalone on phones; checklist ticks sync after offline (section 10.8).

**Phase 6 — Growth and operations**
Leads kanban, Retention + automations, Announcements (now/scheduled), Feedback & issues, Events (owner), Daily checklists (owner), Staff & roles, Expenses, Reports + CSV, Activity log, cron jobs. ✅ Check: flows 7, 8, 9, 10, 12.

**Phase 7 — PWA polish and notifications** (the PWA itself already exists from Phase 0)
Shortcuts, screenshots, app badge, wake lock, Web Share, Background Sync, offline audit of every screen (section 10.5), Web Push (subscribe, send-push function, per-category switches). ✅ Check: Lighthouse installable for `/m`, `/t`, `/admin`; push received on Android Chrome and installed iOS PWA.

**Phase 8 — Hardening and launch**
Register-your-gym flow + 14-day trial, error tracking (Sentry), uptime, backups (Supabase PITR on paid plan), accessibility pass (WCAG AA contrast in both themes, focus states, labels), performance (LCP < 2.5 s on 4G mid-range phone), privacy page, terms, data export/delete for a member on request. ✅ Check: full e2e suite green; security checklist (section 18) done.

**Phase 2 product items (after launch, not now)**: Razorpay UPI/online payments and auto-receipts, trainer earnings and payouts, WhatsApp Business API, SMS fallback, Malayalam translation, member CSV import, body composition device integration, multi-gym owner billing for GymPulse subscriptions.

## 18. Security and quality checklist

- RLS on every table; no table readable by `anon` except via `get_gym_public`.
- Secret key only in Edge Functions / server; never in client bundles (add a CI grep check).
- Codes stored hashed (bcrypt via `pgcrypto`); shown once; rate-limited sign-in; generic error for unknown phones on code requests.
- Phone numbers normalised to E.164 (`+91…`) on write.
- All money in paise integers; totals computed in SQL.
- Dates: "today" computed in the gym timezone in SQL (`(now() at time zone g.timezone)::date`).
- Every sensitive action writes `activity_log` (who, what, when).
- Health notes visible only to allowed roles; never in notifications or push text.
- Inputs validated with Zod on client and server; SQL functions validate again.
- Accessibility: labels on all inputs, `aria-live` for toasts, visible focus, reduced motion respected.
- PWA: service worker never caches authenticated API responses; per-user offline data cleared on sign out.
- Tests: unit (status rules, money, dates, permissions), pgTAP (RLS), Playwright (flows in section 14) on mobile and desktop viewports, in light and dark.

## 19. Definition of done (per screen)

- Matches the prototype's layout and copy (`docs/prototype`), in **light and dark**.
- Loading skeleton, empty state, error state, offline state where relevant.
- Works at 393×852 (phones) / 1280×800 and 1440×900 (portal).
- Permission-gated actions hidden **and** blocked server-side.
- Works inside the **installed PWA** (standalone mode) as well as in the browser, with its offline behaviour from section 10.5.
- Covered by at least one test.

## 20. Open decisions (confirm with the product owner before Phase 8)

1. Domain name and whether gyms can use their own domain later.
2. GST on receipts (gym GSTIN, tax split) — needed for some gyms.
3. GymPulse's own pricing for gyms (per branch / per member) and how trial → paid works.
4. Should members be able to see PT session balance and book sessions in the app (MVP shows sessions only)?
5. Malayalam at launch or later.
6. Data retention for inactive members (e.g. delete personal data after 2 years).

---

### Starter prompt for the AI coding tool

> Read `docs/BUILD-SPEC.md` completely and the prototype in `docs/prototype/`. Remember: this is a Progressive Web App for every type of user — the PWA foundation (section 10) is part of Phase 0. Then do **Phase 0** only. Before writing code, list the files you will create and any assumptions. When Phase 0 is done, run its check, summarise, and wait for me before starting Phase 1.
