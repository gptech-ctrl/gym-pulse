# GymPulse — Super admin and Gym admin reports (add-on to BUILD-SPEC.md)

> **For the AI coding tool:** this file adds to `docs/BUILD-SPEC.md` (and `docs/ID-NUMBERS.md`). Where they disagree on roles, super admin or reports, follow this file. The prototype screens are `docs/prototype/superadmin.html` and the **Reports** page in `docs/prototype/owner.html`.

---

## 1. User roles (final)

| # | Role | Who | App | Where |
|---|---|---|---|---|
| 1 | **Super admin** | The GymPulse team | Super admin console (PWA) | `https://hq.gympulse.app` |
| 2 | **Gym admin / Owner** | Each gym's owner | Gym admin portal (PWA) | `https://{gym}.gympulse.app/admin` |
| 3 | **Trainer / Coach** | Each gym's trainers | Trainer app (PWA) | `https://{gym}.gympulse.app/t` |
| 4 | **Member** | Each gym's members | Member app (PWA) | `https://{gym}.gympulse.app/m` |

- **Gym admin** replaces the word "Owner" in the UI. A gym can have more than one gym admin.
- The gym admin can still create **staff accounts** (front desk, manager, housekeeping) with limited permissions, as in BUILD-SPEC section 6. These are sub-users of role 2, not separate top-level roles. Front desk and managers use the gym admin portal with fewer menu items. Housekeeping uses the trainer app with fewer menu items.
- **Super admin users** have their own sub-roles (section 2.7): Super admin, Support, Billing, Read only.
- A super admin user is **never** a member of a gym's `staff` table. Platform access and gym access are kept separate.

---

## 2. Super admin console

A separate Next.js route group `app/hq/` served on `hq.gympulse.app`, installable as its own PWA (scope `/hq/`, name "GymPulse HQ"). Desktop-first, usable on a phone.

### 2.1 Sign-in
- Email + password, then **two-step code from an authenticator app (TOTP)**. This is required: use Supabase Auth MFA (`mfa.enroll` / `challenge` / `verify`). An admin can't open any page until MFA is set up.
- Session ends after 12 hours or 30 minutes of no activity.
- Password reset is done only by another super admin. There's no public reset link for HQ.
- Every sign-in, failed sign-in and sign-out is written to the audit log.

### 2.2 Overview (dashboard)
- KPIs: active gyms, gyms on trial, **MRR** (monthly recurring revenue: yearly plans ÷ 12), overdue amount, total members across all gyms, branches, check-ins in the last 30 days, open support tickets.
- Charts: MRR for the last 6 months; gyms by plan.
- **Needs attention** list: overdue gyms, trials ending in ≤ 3 days, disabled gyms, gyms with low use (< 100 check-ins in 30 days).
- Latest audit entries, with a link to the audit report.

### 2.3 Gyms (add and manage gyms)
- Table with search (name, city, owner, gym ID) and status filter (All, Active, Trial, Overdue, Disabled). Each gym gets an ID `GP-0001` from a counter.
- **Add gym**:
  - Gym name, city, web address (slug, unique, shown as `slug.gympulse.app`).
  - Owner name, mobile and email.
  - Plan, Monthly/Yearly, "start with a free trial".
  - On save, the Edge Function `hq-create-gym` creates the gym, its first branch with default ID formats, and the gym admin auth user and staff row, then emails the owner a sign-in link. It writes to the audit log.
- **Gym detail panel**:
  - Owner, email, plan, cycle, price, next invoice, paid till, customer since, last active.
  - **Usage vs plan limits** (branches, members, staff), with red/orange bars near the limit.
  - **Feature switches** per gym: events, diet plans, leads, multi-branch. These override the plan's defaults.
  - Notes that only admins see.
  - Actions:
    - **Enable / Disable** (section 2.4)
    - Extend trial
    - Change plan / record payment
    - **View as support (read-only)** (section 2.8)
    - Reset owner password

### 2.4 Enable / disable gyms
Gym status: `trial` → `active` ⇄ `overdue` → `read_only` → `disabled`, and `disabled` → `active` on enable or payment.

| Status | Gym admin portal | Trainer app | Member app |
|---|---|---|---|
| trial | Works; "Free trial · ends {date}" banner | Works | Works |
| active | Works | Works | Works |
| overdue | Works; orange banner "Subscription overdue · Pay now" | Works | Works |
| read_only (after N days overdue, default 7) | View and export only; every write is blocked server-side | Works | Works |
| disabled (after M days overdue, default 15, or manual) | "Account paused" page with the support number | "App paused" | "App paused" (membership data safe) |

- **Manual disable** asks for a reason (subscription unpaid, gym asked to pause, gym closed, misuse) and shows what will happen before confirming.
- Data is never deleted by disabling. Enabling brings everything back.
- Enforce the status in the database, not only in the UI:
  - `gym_is_writable(gym_id)` returns false for `read_only` and `disabled`, and is checked in every write RPC and policy.
  - `gym_is_usable(gym_id)` returns false for `disabled` and blocks member and staff sign-in and all reads.
- A nightly `pg_cron` job moves gyms from `overdue` → `read_only` → `disabled` using the platform settings, and writes each change to the audit log as **System**.
- Recording a payment for a disabled gym re-enables it automatically (also logged).

### 2.5 Subscriptions & billing
Tabs:
1. **Gyms**: each gym's plan (change it, effective from the next invoice), cycle Monthly/Yearly, amount, MRR, paid till, next invoice, status, **Record payment**.
2. **Invoices**:
   - Number from the platform prefix (e.g. `GP/26-27/0151`), gym, date, amount, paid by, status (Paid, Overdue, Written off).
   - PDF with GSTIN.
   - **Send reminder** (email + WhatsApp link).
3. **Plans** (super admin adds and manages plans):
   - Starts with Starter / Growth / Pro.
   - **+ Add plan** opens a form:
     - Plan name (unique, case-insensitive).
     - Monthly price and yearly price. The form shows "yearly = 10 months" and the yearly saving.
     - Limits: max branches, max members, max staff (each at least 1).
     - Included features (chips): events, diet plans, leads, multi-branch, scheduled reports, priority support, own domain.
     - Short description shown to gyms.
     - Free trial days for this plan.
     - **On sale** switch (shown at sign-up and in the gym's upgrade screen).
   - **Edit** any plan. New prices and limits apply to new sign-ups and to each gym's next renewal; gyms keep their locked price until then (`gym_subscriptions.price_paise`).
   - **Hide from sale / Put on sale.** A hidden plan isn't offered to new gyms or upgrades, but gyms already on it keep it.
   - **Delete** only when no gym has ever been on the plan; otherwise only hiding is allowed.
   - Only on-sale plans appear in "Add gym" and in the gym admin's upgrade prompt.
   - Adding, editing, hiding, showing and deleting a plan are all written to the audit log.
4. **Rules**:
   - Days until read-only, days until disabled.
   - Reminders 7, 3 and 1 day before the due date.
   - Trial length; allow sign-ups on gympulse.app.

- **Record a payment**: gym, amount, method (UPI, bank transfer, cheque, cash), UTR/reference. This marks the overdue invoice(s) paid, raises a receipt, sets status `active` and moves the next invoice date.
- Online payment (Razorpay subscriptions/links) is **Phase 2**. In Phase 1 the team records payments here.
- **Plan limits are enforced**: when a gym is at its limit for members, branches or staff, the add action is refused server-side and the gym admin sees an upgrade prompt.

### 2.6 Usage & limits (platform health)
- Per gym: members, branches and staff against plan limits, check-ins in 30 days, storage used, last active. Show a **Suggest upgrade** button near a limit, and a **Low use** tag.
- Platform: app uptime (30 days), errors (24 h), push messages sent today, database size, last backup. Read these from Supabase / Vercel / Sentry where possible; otherwise compute in a daily job into `platform_metrics_daily`.

### 2.7 Admin users & roles (sub super admins)
- Add admin: name, work email, role. They get an invite, set a password and must set up two-step sign-in.
- Change role, disable/enable. The first super admin can't be disabled or demoted.
- Columns: two-step status, last sign-in.
- Permissions per role:

| Permission | Super admin | Support | Billing | Read only |
|---|---|---|---|---|
| See gyms | ✓ | ✓ | ✓ | ✓ |
| Add gyms | ✓ | ✓ | | |
| Enable / disable gyms | ✓ | | ✓ | |
| Subscriptions & payments | ✓ | | ✓ | |
| Support tickets, view as support, reset owner password | ✓ | ✓ | | |
| Announcements to gyms | ✓ | ✓ | | |
| Manage admin users | ✓ | | | |
| Audit report | ✓ | ✓ | ✓ | ✓ |
| Add / edit / hide plans, features, platform settings | ✓ | | | |

Buttons the role can't use are shown greyed out. The server refuses them too.

### 2.8 View as support
- Opens the gym admin portal for that gym **read-only**, for 30 minutes, with a blue banner: "You're viewing this gym as GymPulse support."
- Implement with a short-lived, signed support session: an Edge Function `hq-support-session` issues a token with claims `{support: true, gym_id, admin_id, exp}`. RLS allows **reads only** for that gym and refuses every write.
- Start, end and pages opened are written to the audit log. The gym admin can see "GymPulse support viewed your account on {date}" in their Activity page.

### 2.9 Support tickets
- Gym admins raise tickets from their portal (Settings → Help): subject, message, optional screenshot.
- HQ list with filters (Open, Waiting on gym, Solved), priority, assignee. Actions: reply (email + shows in the gym's portal), Waiting on gym, Solved, **View gym as support**.

### 2.10 Announcements to gyms
- Title, message, audience (All gyms, Active, Trial, Overdue, Growth & Pro).
- Shown as a dismissible banner in each gym admin portal, and sent by email. Use for new features and planned maintenance.
- Sent list with reach.

### 2.11 Audit report
- **Every** admin and system action is recorded in `platform_audit`: when, who, admin role (or System), action, gym/item, details, IP, user agent.
  - Actions include: sign-in, gym added, enabled, disabled, read-only, trial extended, plan changed, price changed, payment recorded, invoice raised, reminder sent, feature on/off, support view, owner password reset, admin added/role changed/disabled, settings changed, announcement sent.
- The table is **append-only**: no update or delete for anyone (a trigger blocks it, and RLS has no update/delete policies). Keep records 7 years.
- **Monthly report**:
  - Pick a month; filter by who and by action.
  - KPIs: gyms added, disabled / enabled, payments recorded and amount, plan & price changes, actions by admins, support access.
  - Full list of entries.
- **Yearly report**:
  - Pick a year.
  - KPIs: gyms added, disabled, payments, revenue recorded, plan changes, total entries.
  - Chart of entries by month; most common actions.
  - Month-by-month table with **Open** to jump to that month.
- Export CSV and PDF. Optional: email the monthly audit PDF to all super admins on the 1st.

### 2.12 Platform settings
- Invoice details (GSTIN, invoice prefix, support phone shown to gyms).
- Defaults for new gyms: trial days, member grace days.
- Allow sign-ups.
- Security notes: two-step required, support view read-only.

### 2.13 Extra super admin features (included above, recommended)
- MRR and churn tracking.
- Plan limits with upgrade prompts.
- Per-gym feature switches.
- View as support.
- Support tickets.
- Announcements to gyms.
- Usage & health.
- Payment reminders.
- Automatic overdue → read-only → disabled.

Later (not now):
- Online subscription payments.
- Coupons.
- Gym data export on request.
- White-label own domain for Pro.

---

## 3. Database additions (Phase 1)

```sql
create type gym_status as enum ('trial','active','overdue','read_only','disabled');
create type hq_role as enum ('super_admin','support','billing','read_only');

alter table gyms
  add column gym_code text unique,                 -- GP-0001
  add column city text,
  add column status_v2 gym_status not null default 'trial',   -- replaces the old text status
  add column status_reason text,
  add column feature_overrides jsonb not null default '{}';    -- {"events":false}

create table hq_admins (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null, email text not null unique,
  role hq_role not null, status text not null default 'invited' check (status in ('invited','active','disabled')),
  last_sign_in_at timestamptz, created_at timestamptz default now()
);

create table platform_plans (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,                      -- Starter, Growth, Pro
  monthly_paise int not null, yearly_paise int not null,
  max_branches int not null, max_members int not null, max_staff int not null,
  features jsonb not null default '{}',             -- {"events":true,"reports":true,...}
  description text, trial_days int not null default 14,
  on_sale boolean not null default true, sort int default 0,
  created_at timestamptz default now()
);
-- delete allowed only if no gym_subscriptions / platform_invoices reference the plan (FK restrict); otherwise set on_sale = false

create table gym_subscriptions (
  gym_id uuid primary key references gyms on delete cascade,
  plan_id uuid not null references platform_plans,
  cycle text not null check (cycle in ('monthly','yearly')),
  price_paise int not null,                       -- locked at sign-up / renewal
  trial_ends_on date, paid_till date, next_invoice_on date,
  pending_plan_id uuid references platform_plans,  -- plan change from next invoice
  updated_at timestamptz default now()
);

create table platform_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text unique not null, gym_id uuid not null references gyms,
  issued_on date not null, due_on date not null,
  amount_paise int not null, gst_paise int not null default 0,
  status text not null default 'open' check (status in ('open','paid','overdue','written_off')),
  created_at timestamptz default now()
);

create table platform_payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms, invoice_id uuid references platform_invoices,
  amount_paise int not null, method text not null check (method in ('upi','bank','cheque','cash','online')),
  reference text, received_on date not null, recorded_by uuid references hq_admins,
  created_at timestamptz default now()
);

create table platform_audit (                     -- append-only
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_user uuid, actor_name text not null, actor_role text not null,   -- 'System' / 'Auto' for jobs
  action text not null, gym_id uuid references gyms, target text, details jsonb,
  ip inet, user_agent text
);
-- trigger: raise exception on update or delete of platform_audit

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no text unique not null, gym_id uuid not null references gyms,
  raised_by uuid references staff, subject text not null, body text, screenshot_path text,
  priority text not null default 'normal' check (priority in ('normal','high')),
  status text not null default 'open' check (status in ('open','waiting','solved')),
  assigned_to uuid references hq_admins, created_at timestamptz default now()
);
create table support_messages (id uuid primary key default gen_random_uuid(), ticket_id uuid references support_tickets on delete cascade, from_hq boolean not null, author uuid, body text not null, created_at timestamptz default now());

create table hq_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text, audience text not null,
  sent_at timestamptz default now(), reach int, created_by uuid references hq_admins
);
create table hq_announcement_dismissals (announcement_id uuid references hq_announcements on delete cascade, user_id uuid references auth.users on delete cascade, primary key (announcement_id, user_id));

create table platform_settings (id int primary key default 1 check (id = 1), trial_days int default 14, member_grace_days int default 7, read_only_after int default 7, disable_after int default 15, gstin text, invoice_prefix text default 'GP/26-27/', support_phone text, reminders boolean default true, allow_signups boolean default true);
create table platform_metrics_daily (day date primary key, uptime_pct numeric, errors int, push_sent int, db_mb int);
```

**Helpers and RLS**
- `hq_role()`: the current user's HQ role, or null. `hq_can(perm text)` follows the table in 2.7.
- HQ tables (`hq_*`, `platform_*`, `support_*`, `gym_subscriptions`) are readable and writable **only** by HQ admins with the right permission. Gym admins can read their own gym's subscription, invoices, tickets and announcements.
- HQ admins have **no direct access** to gym data tables (members, payments, and so on). The only way in is the read-only support session (2.8), and it's logged.
- All HQ writes go through RPCs or Edge Functions that check `hq_can()` and write `platform_audit` in the same transaction.

**Edge Functions / RPCs**
- `hq-create-gym`
- `hq_set_gym_status(gym_id, status, reason)`
- `hq_extend_trial(gym_id, days)`
- `hq_save_plan(plan)` (add or edit; validates name, prices, limits), `hq_set_plan_on_sale(plan_id, bool)`, `hq_delete_plan(plan_id)` (refused if any gym used it)
- `hq_change_plan(gym_id, plan_id, cycle)`
- `hq_record_payment(...)`
- `hq_raise_invoices()` (cron, daily)
- `hq_enforce_overdue()` (cron, nightly)
- `hq-support-session`
- `hq_reset_owner_password(gym_id)`
- `hq_invite_admin`, `hq_set_admin_role`, `hq_set_admin_status`
- `hq_send_announcement`
- `hq_audit_monthly(month)` / `hq_audit_yearly(year)`: summary numbers plus rows, for the report and the CSV/PDF export.

---

## 4. Gym admin reports (Reports page in the gym admin portal)

### 4.1 Layout
- Left: report list grouped by category. Right: the selected report.
- Top: **branch filter** (each branch + All branches).
- Period control:
  - Today / This week / This month / Last month / This year / Custom (from–to).
  - Attendance reports use their own: Daily = pick a day; Weekly = this week / last week / 2 weeks ago; Monthly = pick a month.
- Each report shows: a short description, **KPI tiles**, **one chart**, and a **table**. Show 40 rows on screen; exports include all rows.
- Actions on every report: **Export CSV**, **Excel (.xlsx)**, **PDF**. Plus **Email me** on a schedule: Daily report every evening, Weekly every Monday, others on the 1st of the month, to the gym admin's email (and other emails they add).
- Closed days (weekly off and holidays) are greyed in charts and never count as absences.
- Every number comes from a SQL function (section 4.3), filtered by branch and period in the gym's time zone, and checked by RLS (`reports` permission).

### 4.2 Report list

**Membership**

| Report | KPIs | Chart | Table columns |
|---|---|---|---|
| **New joins** | New members, joining revenue, top source, % with a trainer | New members by source | Date, Member ID, Name, Plan, Trainer, Source, Paid |
| **Renewals** | Renewed (of due), renewal rate %, not renewed yet, upgrades | Renewals by plan | Date, Member ID, Name, Plan (old → new), On time / days late, Amount, Collected by |
| **PT** | PT clients, sessions done, PT revenue, packages to renew | PT clients by trainer | Member ID, Name, Trainer, Package, Sessions used / total, Package ends, Value |
| **Expiring & expired** | Expiring in 7 days, in grace, inactive, fee due | By status | Member ID, Name, Plan, Ends/ended, Status, Phone, Last visit |
| **Freezes** | Freezes, days added, waiting | By reason | Member, From, To, Days, Reason, Status |
| **Dues** | Members with dues, total due, oldest due | Due by plan | Member ID, Name, Plan, Ends, Status, Due |

**Attendance**

| Report | KPIs | Chart | Table columns |
|---|---|---|---|
| **Daily** | Check-ins, unique members, busiest hour, % by QR | Check-ins by hour | Time, Member ID, Name, Branch, How (QR/desk) |
| **Weekly** | Check-ins, daily average, busiest day, vs week before | Check-ins by day (Mon–Sun) | Day, Date, Check-ins, Unique members, Busiest hour, vs last week |
| **Monthly** | Check-ins, daily average, % members who came, regulars (3+ a week) | Check-ins by day of month | Member ID, Name, Plan, Visits, Per week, Last visit (member-wise attendance) |
| **Peak hours** | Busiest hour, morning peak, quietest hour | Check-ins by hour (total) | Hour, Check-ins, Per day, Note (busy / normal / quiet) |
| **Absentees** | Away 5+ days, away 10+ days, with a trainer | Days away buckets | Member ID, Name, Last visit, Days away, Plan, Trainer, Phone |

**Money**

| Report | KPIs | Chart | Table columns |
|---|---|---|---|
| **Collections** | Collected, payments, average, part payments | By method | When, Member, Plan, Method, Collected by, Amount |
| **Payment methods** | Share of UPI / cash / card | Share by method | Method, Share, Amount, Payments |
| **Expenses & profit** | Collected, expenses, profit, margin, biggest cost | Profit by month | Month, Collected, Expenses, Profit, Margin |

**Growth**

| Report | KPIs | Chart | Table columns |
|---|---|---|---|
| **Leads & conversion** | Enquiries, joined (conversion %), best source, open follow-ups | Joined by source | Source, Enquiries, Trials, Joined, Conversion, Revenue |
| **Retention** | Active now, churn last month, net growth | Members who left by month | Month, Active at start, Joined, Left, Active at end, Churn % |

**Team**

| Report | KPIs | Chart | Table columns |
|---|---|---|---|
| **Trainers** | Trainers, PT sessions, best renewal rate | PT sessions by trainer | Trainer ID, Trainer, Members, PT sessions, Renewal rate, Rating, PT revenue |
| **Checklists** | Done today, on time this week, missed | Tasks done by day | Day, Tasks, Done, On time, Missed |

### 4.3 Implementation
- One SQL function per report: `report_new_joins(gym, branch, from, to)`, `report_renewals`, `report_pt`, `report_expiring`, `report_freezes`, `report_dues`, `report_attendance_daily(gym, branch, day)`, `report_attendance_weekly(gym, branch, week_start)`, `report_attendance_monthly(gym, branch, month)`, `report_peak_hours`, `report_absentees`, `report_collections`, `report_payment_methods`, `report_profit`, `report_leads`, `report_retention`, `report_trainers`, `report_checklists`.
  - Each returns `{kpis jsonb, chart jsonb, rows jsonb}` and checks `has_perm(gym, 'reports')` and the branch scope.
- Indexes: `checkins (gym_id, branch_id, day)`, `payments (gym_id, received_on)`, `memberships (gym_id, ends_on)`, `leads (gym_id, created_at)`.
- Renewal definition: a membership whose `ends_on` falls in the period and that has a following membership starting within the grace period. Renewal rate = renewed ÷ due.
- Churn: members active at the start of the month who became inactive during it.
- Exports:
  - CSV made in the browser from the rows.
  - Excel with SheetJS.
  - PDF with a server route that renders the report page to PDF (or `@react-pdf/renderer`), with the gym logo and period.
- Scheduled emails: table `report_schedules (gym_id, staff_id, report, frequency, emails text[])`. A `pg_cron` job calls an Edge Function that builds the PDF + Excel and emails them (Resend or SMTP).
- Large ranges (This year, All branches) must return in under 2 seconds on 50,000 check-ins. Use a materialised daily summary `checkins_daily (gym_id, branch_id, day, hour, count)`, refreshed every 15 minutes.

---

## 5. Build phases (adds to BUILD-SPEC section 17)
- **Phase 1:** tables, helpers, RLS and append-only audit from section 3.
- **Phase 3:** Reports page with Membership and Attendance reports; exports.
- **Phase 6:** the remaining reports, scheduled emails, `checkins_daily`.
- **New Phase 6b — Super admin console:**
  - HQ sign-in with MFA.
  - Overview, Gyms (add, detail, enable/disable), Subscriptions & billing, Usage, Tickets, Announcements, Admin users & roles, Audit report (monthly/yearly), Platform settings.
  - Status enforcement in all apps.
  - Overdue jobs; view as support.
  - HQ is installable as a PWA.
  - ✅ **Check:**
    - Disabling a gym pauses all three gym apps.
    - Recording a payment restores them.
    - A Support admin can't disable a gym or change plans.
    - Audit entries can't be edited or deleted.
    - Monthly and yearly audit totals match the entries.

## 6. Tests (must pass)
- A gym at `read_only` can't write (payment, member, code) but can view and export. At `disabled`, nobody from that gym can sign in, and members see "App paused".
- The nightly job moves an unpaid gym to `read_only` on day 7 and `disabled` on day 15, writing audit rows as System.
- Recording a payment for a disabled gym sets it `active`, marks the invoice paid and writes two audit rows.
- Each HQ role can only do what the table in 2.7 allows (UI greyed out **and** server refuses).
- `update`/`delete` on `platform_audit` fails for everyone, including super admins and the secret key path used by the app.
- A support session can read the gym's data and fails on any write; it expires after 30 minutes.
- A super admin can add a plan; it appears in Add gym and the upgrade prompt only while it's on sale. A duplicate plan name is refused. Editing a plan's price doesn't change what existing gyms pay until renewal. Deleting a plan that any gym has used is refused.
- Adding a member beyond the plan's member limit is refused with an upgrade message.
- Each report's KPI totals equal the sum of its table rows for the same filters. Closed days aren't counted as absences.
- Attendance Daily for a Sunday or holiday shows "closed" and zero.
- Scheduled report emails go out at the right time with the right period.
