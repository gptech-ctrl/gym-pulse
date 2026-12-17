# GymPulse — Update plan for the existing app (v1.1)

> **For the AI coding tool (Claude Code, Cursor, etc.):** the app has already been built from `docs/BUILD-SPEC.md`. This file lists **only what has changed since then** and the order to build it in.
>
> Detail for each change lives in two companion files. Put both in `docs/` before you start:
> - `docs/ID-NUMBERS.md`: member and trainer ID formats.
> - `docs/SUPER-ADMIN-AND-REPORTS.md`: roles, super admin console, plans, gym admin reports.
>
> The updated clickable prototype is in `docs/prototype/`: `superadmin.html` is new, and `owner.html` has the new Reports page and the ID numbers settings.
>
> **Rules for this update:**
> 1. **Look at the existing code first.** Before writing anything, map each item below to the files, tables and functions that already exist. Write the mapping and your plan to `docs/UPDATE-1.1-NOTES.md`, then stop and wait for approval.
> 2. **Change, don't rebuild.** Extend existing tables, components and RPCs. Never drop a table or column that holds data. Every database change is a new numbered migration that can run on the live database without losing data.
> 3. Keep everything a **PWA** (BUILD-SPEC section 10). The new super admin console is its own installable PWA.
> 4. Work in the stages of section 3. At the end of each stage, run its checks, then stop and report.
> 5. If the existing code differs from what this file expects (a table name, a route), follow the existing code and note the difference in `docs/UPDATE-1.1-NOTES.md`.

---

## 1. What's changing (summary)

| # | Change | Who sees it | Detail |
|---|---|---|---|
| A | **Final roles**: Super admin → Gym admin / Owner → Trainer / Coach → Member | Everyone | SUPER-ADMIN-AND-REPORTS §1 |
| B | **Member ID and Trainer ID formats per branch**, generated automatically | Gym admin, trainer, member | ID-NUMBERS (whole file) |
| C | **Super admin console** (new app at `hq.gympulse.app`) | GymPulse team | SUPER-ADMIN-AND-REPORTS §2 |
| D | **Platform plans**: super admin adds, edits, hides and deletes plans; limits enforced | Super admin, gym admin | SUPER-ADMIN-AND-REPORTS §2.5 |
| E | **Gym status**: trial / active / overdue / read-only / disabled, enforced in all apps | Everyone | SUPER-ADMIN-AND-REPORTS §2.4 |
| F | **Audit report**, monthly and yearly, append-only | Super admin | SUPER-ADMIN-AND-REPORTS §2.11 |
| G | **Gym admin Reports page** rebuilt: membership, attendance, money, growth, team; exports and scheduled emails | Gym admin | SUPER-ADMIN-AND-REPORTS §4 |
| H | Small changes in existing apps: banners, paused screens, IDs shown everywhere, "Owner portal" renamed "Gym admin portal" | All gym apps | Section 2.H below |

---

## 2. Change details (what to do in the existing app)

### A. Roles
- Rename **Owner** to **Gym admin** in all UI text: the sidebar, the sign-in role chooser and titles. Keep the database enum value `owner` (no data migration needed); only labels change.
- Front desk, manager and housekeeping stay as **staff accounts under the gym admin**, with permissions as before. Don't remove them.
- Add the **HQ admin** identity, kept separate from gym staff: new table `hq_admins` with sub-roles `super_admin`, `support`, `billing` and `read_only`. A person in `hq_admins` is never in `staff`.

### B. Member ID and Trainer ID formats
- **Migration:**
  - `branches.code` (2–5 capital letters, unique per gym). Backfill from branch name initials and resolve clashes.
  - `staff.home_branch_id`.
  - `staff.staff_no` (unique per gym).
  - New table `id_formats` (one row per branch × `member` / `trainer`).
  - Functions `generate_id`, `set_id_format`, `set_person_id`.
  - Triggers on `members` insert and on `staff` insert / role change.
- **Backfill for existing data:**
  1. Create `id_formats` for every branch with the defaults (`{BR}-{SEQ:4}` for members, `{BR}-T-{SEQ:3}` for trainers).
  2. Set `next_seq` above the highest existing number, so new IDs never clash with `members.member_no` values that already exist.
  3. Keep every existing `member_no` exactly as it is.
  4. Give existing trainers a `home_branch_id` (their first branch) and a `staff_no`.
- **Remove the old generator.** Whatever currently creates `member_no` (likely `next_number(gym, 'member')` inside `create_member`) is replaced by the trigger. Don't keep both.
- **UI:**
  - Settings → **ID numbers** tab: table of branch × type; edit form with token buttons, next number, yearly restart and a live preview of the next 4 IDs.
  - Branch form: branch **code** field and a link to its ID formats.
  - Staff form: **Home branch** field (required for trainers) and a preview of the trainer ID.
  - Add-member forms (gym admin and trainer): branch picker and a preview of the member ID.
- **Show IDs:**
  - Member ID: member card, lists, detail panels, receipts, search.
  - Trainer ID: staff list and detail, trainer profile, the trainer card members see, Trainers report.

### C. Super admin console (new app)
- **Route group:** `app/hq/` on host `hq.gympulse.app`. Add `hq` handling to `middleware.ts`: no gym tenant, HQ session required.
- **Its own PWA:** `/hq/` manifest named "GymPulse HQ", its own service worker scope, and an install card on the sign-in page.
- **Sign-in:** email + password + **TOTP** two-step check (Supabase Auth MFA). Block every page until MFA is enrolled. Session ends after 12 hours, or after 30 minutes idle.
- **Pages:**
  - Overview
  - Gyms (add gym, detail panel, enable/disable, extend trial, feature switches, notes, reset owner password, view as support)
  - Subscriptions & billing (Gyms · Invoices · **Plans** · Rules)
  - Usage & limits
  - Support tickets
  - Announcements to gyms
  - Admin users & roles
  - Audit report
  - Platform settings
- **Permissions:** enforce the role table in SUPER-ADMIN-AND-REPORTS §2.7 in the UI (greyed-out buttons) **and** on the server (`hq_can(perm)` in every RPC / Edge Function).
- **New Edge Functions:** `hq-create-gym` (creates the gym, first branch with default ID formats, gym admin user and staff row, and emails the owner) and `hq-support-session` (read-only, 30 minutes, logged).
- **Existing `register-gym` function:** when gyms sign up themselves, make it also create a `gym_subscriptions` row (trial, from the chosen on-sale plan) and write `platform_audit` as System.

### D. Platform plans
- **Migration:** `platform_plans` (name, monthly/yearly price, max branches/members/staff, features JSON, description, trial days, `on_sale`, sort) and `gym_subscriptions`. Seed Starter ₹999 / ₹9,990, Growth ₹2,499 / ₹24,990, Pro ₹4,999 / ₹49,990.
- **Backfill:** every existing gym gets a `gym_subscriptions` row. Use Growth / yearly unless told otherwise, and record that choice in the notes file. `paid_till` comes from the old `gyms.trial_ends_at`, or is set by hand.
- **Plans tab (super admin):**
  - **+ Add plan**, Edit, **Hide from sale / Put on sale**, and **Delete** (only if no gym has used the plan).
  - Validation: unique name, prices > 0, limits ≥ 1.
  - Price changes apply to new sign-ups and to each gym at its next renewal (the price is locked in `gym_subscriptions.price_paise`).
  - All plan changes are written to the audit log.
- **Limits enforced server-side:**
  - `create_member`, adding a branch and adding staff refuse the action when the gym is at its plan limit.
  - The gym admin UI shows an upgrade prompt listing on-sale plans.
- **Feature switches:**
  - Plan features combined with `gyms.feature_overrides` decide whether events, diet, leads, multi-branch and scheduled reports are available.
  - Hide the menu items and block the RPCs when a feature is off.

### E. Gym status enforcement
- **Migration:** `gyms.status_v2 gym_status` (trial, active, overdue, read_only, disabled) and `status_reason`. Map the old `gyms.status` text (`trial` / `active` / `paused`) to the new values, then switch the code over to the new column.
- **Helpers:**
  - `gym_is_usable(gym_id)` is false when disabled.
  - `gym_is_writable(gym_id)` is false when read_only or disabled.
- **Where to enforce:**
  - Add `gym_is_writable` to **every existing write RPC and insert/update policy** on gym tables. List them in the notes file as you go.
  - Add `gym_is_usable` to `member-signin`, `staff-signin`, the session refresh check and read policies.
- **UI per status:**
  - Gym admin portal: trial banner, overdue banner with "Pay now", read-only banner (writes disabled), and an "Account paused" page when disabled.
  - Trainer and member apps: an "App paused" screen when disabled; otherwise unchanged.
- **Jobs (`pg_cron`):**
  - `hq_raise_invoices()` daily.
  - Reminders 7, 3 and 1 day before the due date.
  - `hq_enforce_overdue()` nightly: overdue → read-only after N days → disabled after M days (from `platform_settings`), logged as System.
- **Recording a payment** sets the gym to active (re-enabling it if disabled) and moves `paid_till` / `next_invoice_on`.

### F. Audit report
- **Migration:** `platform_audit` (append-only; a trigger blocks update and delete for everyone; kept 7 years).
- **What writes to it:** every HQ RPC / Edge Function writes in the same transaction, and so does every cron job (actor = System).
- **Monthly view:** month picker, who / action filters, summary tiles, full list.
- **Yearly view:** year picker, totals, chart by month, most common actions, month table with **Open**.
- Export CSV and PDF. Backed by `hq_audit_monthly(month)` and `hq_audit_yearly(year)`.
- **Gym side:** the gym admin's existing Activity page also shows "GymPulse support viewed your account on …" entries for their gym.

### G. Gym admin Reports page (replaces the current Reports page)
- **Layout:**
  - Report list on the left, grouped Membership · Attendance · Money · Growth · Team.
  - Branch filter at the top.
  - Period control: Today / This week / This month / Last month / This year / Custom. Attendance uses Daily = pick a day, Weekly = this / last / 2 weeks ago, Monthly = pick a month.
  - Each report shows KPI tiles, one chart and a table.
  - **Export CSV / Excel / PDF.**
  - **Email me** on a schedule: Daily every evening, Weekly on Mondays, others on the 1st.
- **Reports:**
  - **Membership:** New joins, Renewals, PT, Expiring & expired, Freezes, Dues.
  - **Attendance:** Daily, Weekly, Monthly (member-wise), Peak hours, Absentees.
  - **Money:** Collections, Payment methods, Expenses & profit.
  - **Growth:** Leads & conversion, Retention.
  - **Team:** Trainers, Checklists.
  - Columns and KPIs for each are in SUPER-ADMIN-AND-REPORTS §4.2.
- **Backend:**
  - One SQL function per report, returning `{kpis, chart, rows}`, checked with `has_perm(gym,'reports')` and branch scope.
  - Reuse the existing `report_*` functions where they exist, and extend their outputs.
- **Performance:**
  - Add the materialised view `checkins_daily (gym_id, branch_id, day, hour, count)`, refreshed every 15 minutes.
  - Add indexes on `checkins (gym_id, branch_id, day)`, `payments (gym_id, received_on)`, `memberships (gym_id, ends_on)` and `leads (gym_id, created_at)`.
- **Scheduled emails:** table `report_schedules`; a cron job calls an Edge Function that builds the PDF + Excel and emails it.
- **Rules:** closed days (weekly off and holidays) are greyed in charts and never count as absences.

### H. Small changes in existing gym apps
- **Gym admin portal:**
  - Rename to "Gym admin portal".
  - Show **announcements from GymPulse** as a dismissible banner.
  - Add a **Help / raise a ticket** form (Settings → Help) and a **subscription card** (plan, paid till, invoices, upgrade).
  - Add the ID numbers tab and branch code from B.
- **Trainer app:** show the trainer ID on the profile; show the member ID preview and the result in Add member.
- **Member app:** show the member ID on the card and profile, and the trainer's ID next to their name; show the paused screen.
- **Activity log:** add ID-related events (format changed, ID hand-edited) and support views.

---

## 3. Build order (stages, stop after each)

| Stage | Build | Checks before moving on |
|---|---|---|
| **0. Survey** | Read the codebase; write `docs/UPDATE-1.1-NOTES.md` mapping every item in section 2 to existing files, tables, RPCs and policies; list the write RPCs that need `gym_is_writable`. **Stop for approval.** | The notes file exists and covers A–H |
| **1. Database** | Migrations for B, D, E, F, `hq_admins`, tickets, announcements, `platform_settings`, `report_schedules`, `checkins_daily`, indexes. Backfills (ID formats, subscriptions, status mapping). Regenerate TypeScript types. | Migrations run on a copy of production data with no errors. Existing `member_no` values are unchanged. pgTAP: RLS for every new table; `platform_audit` rejects update/delete. |
| **2. ID numbers** | Triggers and RPCs live; remove the old generator; UI from B in the gym admin portal and trainer app; IDs shown everywhere. | Tests from ID-NUMBERS §7 pass. Adding a member at each branch gives the right format. |
| **3. Status, plans and limits in gym apps** | `gym_is_usable` / `gym_is_writable` everywhere; banners and paused screens; plan limits and feature switches; subscription card and upgrade prompt in the gym admin portal. | Disabled gym: nobody can sign in, members see "App paused". Read-only: writes fail, exports work. Limit reached: add is refused with the upgrade prompt. |
| **4. Super admin console** | `app/hq` PWA, MFA sign-in, all pages, plan management, `hq-create-gym`, `hq-support-session`, permissions, cron jobs (invoices, reminders, overdue). | Each HQ role can only do what §2.7 allows (UI and server). Adding a plan shows it in Add gym only while on sale. Recording a payment re-enables a disabled gym. Support session can't write and ends after 30 min. |
| **5. Audit report** | Audit writes from every HQ action and job; monthly and yearly views; CSV/PDF. | Monthly and yearly totals match the entries. Every action in §2.11 creates an entry. |
| **6. Reports** | New Reports page and the 18 report functions; exports; scheduled emails; `checkins_daily`. | Each report's KPI totals equal its rows for the same filters. Daily report on a Sunday/holiday shows "closed". "This year · All branches" returns in under 2 s on seed data with 50k check-ins. Scheduled emails send with the right period. |
| **7. PWA and release** | HQ manifest/service worker/install; offline page for HQ; update toast; Lighthouse for `/hq`, `/admin`, `/t`, `/m`; update `seed.sql` with HQ admins, 8 demo gyms, plans, invoices and audit history (match the prototype). | Full Playwright suite green on phone (393×852) and desktop; all four PWAs install. Then deploy migrations, then the app. |

---

## 4. Data migration safety checklist
- [ ] Back up the production database (PITR / `pg_dump`) before running stage 1 migrations.
- [ ] All migrations are additive, or backfill-then-switch. No column holding data is dropped in this release. Old columns (e.g. text `gyms.status`) are removed in a later release.
- [ ] Existing member numbers, payments, receipts and check-ins are untouched.
- [ ] Every existing gym ends with a `gym_subscriptions` row and status `active` (or `trial` if it was on trial), so nobody is locked out on deploy day.
- [ ] Feature switches default to what each gym uses today, so no menu disappears for current customers.
- [ ] Create the first HQ super admin with a one-off script (not from the UI), then enrol MFA.
- [ ] Roll out order: database migrations → Edge Functions → app deploy → enable cron jobs last (after checking `hq_enforce_overdue` in a dry-run mode that only logs).

## 5. Environment and config to add
```
NEXT_PUBLIC_HQ_HOST=hq.gympulse.app
HQ_SUPPORT_SESSION_SECRET=          # signs read-only support sessions (server only)
REPORTS_EMAIL_FROM=reports@gympulse.app
RESEND_API_KEY=                     # or SMTP settings, for scheduled reports and HQ emails
```
- DNS: `hq.gympulse.app` pointing at the same Vercel project.
- Supabase: enable **MFA (TOTP)** in Auth settings.

## 6. Done when
- [ ] Stages 0–7 are done with their checks passing.
- [ ] `docs/UPDATE-1.1-NOTES.md` lists every assumption and every place the existing code differed from this plan.
- [ ] The prototype flows work in the real app:
  - Super admin disables Iron Temple and all three of its apps pause.
  - Recording a payment brings them back.
  - Gym admin sets a member ID format and a new member gets it.
  - Gym admin pulls the Daily, Weekly and Monthly attendance reports and exports them.

---

### Starter prompt for the AI coding tool
> Read `docs/UPDATE-1.1-PLAN.md`, then `docs/ID-NUMBERS.md` and `docs/SUPER-ADMIN-AND-REPORTS.md`, and look at `docs/prototype/superadmin.html` and the Reports page in `docs/prototype/owner.html`. Do **Stage 0 only**: survey the existing codebase and write `docs/UPDATE-1.1-NOTES.md` mapping each change (A–H) to existing files, tables, RPCs and policies, with your plan and assumptions. Don't change any code yet. Stop and wait for my approval.
