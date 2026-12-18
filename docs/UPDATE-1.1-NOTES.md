# Update 1.1: what was built, and where it differs

This covers `docs/UPDATE-1.1-PLAN.md` and `docs/SUPER-ADMIN-AND-REPORTS.md`, as designed in
`docs/superpowers/specs/2026-12-17-update-1.1-design.md`. Each section says where the change lives and every
place the build differs from the documents or assumes something they don't say.

Deploy steps (MFA setting, the first super admin, cron jobs, dry run, report emails) are in
`docs/DEPLOY.md` → "HQ console, billing and scheduled reports" and in `docs/HOSTING-GITHUB-PAGES.md`.

## Map: plan section → where it is

| Plan | Built in |
|---|---|
| A. Roles | UI says "Gym admin" everywhere; DB enum stays `owner`. `hq_admins` + `hq_role` (migration `…000100_platform`); an HQ admin can't also be in `staff` (trigger both ways). |
| B. ID numbers | Already built before 1.1 (migrations `…003101`, `…003102`). 1.1 added the trainer ID next to the trainer's name in the member apps (web and Flutter) and the ID events in Activity. |
| C. Console | `/hq/` (`app/hq/`, `components/hq/`), its own manifest and service worker. Functions `hq-create-gym`, `hq-invite-admin`. HQ RPCs in `…000400_hq`, `…000600_hq_create`, `…000800_hq_first_admin`. |
| D. Plans | `platform_plans`, `gym_subscriptions` (`…000100`); limits and feature switches (`…000300_limits`); Plans tab in HQ → Billing. |
| E. Status | `gyms.status_v2`, `gym_is_usable`, `gym_is_writable`, the write guard (`…000200_gym_status`); banners and "Account paused" in the portal; "App paused" in the web and Flutter member/trainer apps. |
| F. Audit | `platform_audit`, append-only (`…000100`); HQ → Audit (monthly and yearly, CSV, print to PDF). Support views show in the gym's Activity. |
| G. Reports | 18 `report_*` functions + `checkins_daily` (`…000500_reports`); page `app/admin/(app)/reports/`; scheduled emails via `send-reports`. |
| H. Small changes | Announcements banner, Help / raise a ticket, Subscription page, IDs shown, Activity entries (Task 8). |

## Differences from the documents, and why

- **Hosting:** the gym comes from the link (`/m/?gym=irontemple`) and is remembered on the device, so the free
  GitHub Pages site serves every gym with no rebuild. On Pages the console is at `/hq/`, not `hq.gympulse.app`.
  Install icons on Pages are the generic GymPulse ones (a static host can't vary them per gym); the gym's name
  and colours apply once the app opens.
- **Free trials are back** (the plan is newer than the earlier "no trial" decision). Self-registered gyms start on
  a trial; the old "pending" state is gone.
- **Old status mapping:** `active` → active, `pending` → trial (ends 14 days after the update), `paused` → disabled.
  The old `gyms.status` column is kept in step by a trigger for one release, so the older `pnpm gym:status`
  command still works, but it writes no platform audit entry: use the console.
- **Existing gyms' billing:** Growth / yearly at the Growth yearly price, `paid_till` and `next_invoice_on` one
  year from the update day. Nobody is invoiced or moved to overdue in the first year. Feature overrides keep
  everything a gym uses today switched on. The demo gym (Iron Temple) is on Pro because it has three branches.
- **Status enforcement is central, not per RPC:** the permission helpers every RPC and policy already use
  return nothing for a disabled gym, and a `guard_gym_writable` trigger on each table refuses writes when the
  gym is read-only or disabled, whatever path the write takes. Writes with no signed-in user (migrations,
  cron, seed) skip the guard.
- **Read-only covers the gym admin's business data only.** Members and trainers keep working (check-ins,
  workouts, PT, logs), as the status table in the reports document says. New members, payments and codes are
  refused, as its §6 tests say.
- **Limits and features** are enforced by table triggers rather than edits inside each RPC (the same coverage
  for every path). A refusal shows the gym admin an upgrade prompt listing plans on sale; staff see the plain message.
- **HQ sessions:** besides `aal2`, `hq_role()` needs a live `hq_sessions` row (12 hours at most, 30 minutes idle),
  because the token's issue time resets on every refresh.
- **View as support** is a database session row (`hq_start_support`, 30 minutes, audited) instead of a signed
  token, so `hq-support-session` is an RPC, not an Edge Function. Same guarantees with no extra secret. While
  viewing, the portal reads as the gym's first gym admin and every write is refused.
- **HQ "Reset gym admin password"** audits the action, then sends the normal Auth reset email from the console.
  There is no separate Edge Function.
- **Payments:** recording one sets `paid_till` to the end of the paid invoice's period and re-enables the gym
  only when no past-due invoice is left. A part payment moves no dates and does not lift read-only. With nothing
  open, a payment of at least the plan price pays one cycle ahead. A payment with no reference that repeats the
  same amount, method and day is refused as a double entry (add a reference to record a real second payment).
- **Plan edits reach each gym at its next renewal** (price, limits and features). Each subscription keeps its
  plan's terms (`gym_subscriptions.plan_terms`), refreshed when HQ changes that gym's plan or when its renewal
  invoice is raised.
- **Invoices are raised 7 days before they are due**, so the 7, 3 and 1-day reminders have an invoice to remind about.
- **HQ → Settings:** "Allow sign-ups" off makes self-registration answer "not taking new sign-ups"; "Trial length" is
  the trial for self-registered gyms (gyms HQ adds use the chosen plan's trial days).
- **Overdue job:** ships with `enforce_dry_run = true` (logs only). It never moves a gym backwards and skips
  disabled gyms.
- **Reminders:** the daily job records reminders 7, 3 and 1 days before the due date in the audit log. Email
  reminders from the console open a prefilled email in the admin's mail app; there is no automatic reminder email.
- **Report emails** go through Resend (`RESEND_API_KEY`, `REPORTS_FROM`). Without the key, "Email me" saves the
  schedule and the job records "not configured". A schedule is marked sent only after Resend accepts it.
- **Reports:**
  - GST summary is listed as a 19th report.
  - Expiring, Dues and Absentees are "as of today" (status only exists for today).
  - Trainer "Rating" is empty (ratings belong to the gym, not to a trainer).
  - In "All branches", a day counts as closed only if every branch is closed.
  - PDF is the browser's "Save as PDF" of a print-styled page, which works on the static site.
  - Excel is a small built-in writer; the emailed PDF shows ₹ as "Rs".
  - Column order is fixed per report.
- **Gym admin's Subscription** is its own menu item (gym admin only), not a Settings tab. **Help** is for the gym admin only.
- **Branding cache:** the sign-in page caches the gym for up to 5 minutes, so "App paused" before sign-in can lag
  a disable by that long. Signed-in sessions check live.
- **Demo data:** the HQ admins and the 7 extra demo gyms are in `supabase/seed-demo.sql`, not in `seed.sql`, so
  the automated tests keep their small fixed data. `pnpm db:reset` loads both; the file refuses to run on a
  hosted Supabase project.
- **Home page (§I)** follows `docs/prototype/home.html`, with these differences:
  - **Stats band** is left out: §I says to hide it until real numbers are worth showing, and `site_stats()` isn't built yet.
  - **Register** is the 4-step wizard as its own page (`/register/`, full screen on phones, a card with the steps
    beside it on larger screens) rather than a dialog over the home page, so existing links to `/register/` keep working.
    Pricing cards open it with `?plan=&cycle=`. **Gym type** is left out (nothing stores or uses it); branches and
    members today only pick the "Best fit" plan and aren't saved.
  - **Bot check** (Turnstile/hCaptcha) isn't added: it needs a key and another host. The contact form has a hidden
    field bots fill, plus limits (3 a day per mobile, 5 an hour per network, 200 an hour in all); register keeps its
    per-network limit.
  - **Copy kept true to the app:** renewal reminders go 7 days before and on days 1 and 3 of grace (not "on the day");
    offline covers workout sets, meals and water, not fees or check-ins; "Streaks that don't break on holidays" became
    "Reminders on day 1 and 3 of grace"; the FAQ doesn't name a data-centre city; the centre of the renewal ring says
    "Renew" instead of an unbacked "+18%". Every other figure is marked as an estimate, illustrative or example.
  - **Contact details** come from HQ → Platform settings (support phone/email), else the build settings
    (`NEXT_PUBLIC_CONTACT_*`). Office shows only when `NEXT_PUBLIC_CONTACT_OFFICE` is set.
  - **Sitemap and robots** aren't added: on GitHub Pages under `/gym-pulse/` a robots file isn't at the domain root, so
    it would be ignored. Title, description, Open Graph and `Organization` + `SoftwareApplication` JSON-LD are in.
  - Website enquiries are a **"Website enquiries" tab on Support tickets** (support role and super admin).

## Tables the write guard covers

**Business data** (refused when read-only or disabled): members, memberships, payments, plans, offers,
branches, staff, staff_branches, staff_shifts, member_codes, expenses, id_formats, issued_ids, leads, events,
announcements, holidays, checklist_tasks, trainer_hours, report_schedules, and the gym row itself (settings).

**Day-to-day activity** (refused only when disabled): checkins, approvals, pt_sessions, ratings, issues,
code_requests, member_calls, workout_plans, workout_days, workout_items, diet_plans, diet_meals, workout_logs,
meal_logs, water_logs, body_metrics, checklist_done, event_registrations.

While read-only these business-table changes are still allowed, because they come from day-to-day activity or
sign-in: a person's own profile row; a member's first sign-in linking their account; invited staff becoming active and
the temporary-password flags; a membership's PT sessions-used count; app codes marked used.

Files follow the same rules: logos, event covers and receipts are refused while read-only; member photos and
checklist photos only while disabled; a support view writes no files.

## Flutter member app

It is in the separate `gympulse-mobile` repository, on branch `update-1.1`. It adds the "App paused" screen (at
launch and when any call is refused because the gym is disabled) and the trainer ID on the profile. Its tests
(`flutter test`, 107 including 6 new ones) pass on Flutter 3.50.3. Run them on the Mac again before a store build.

## Local demo sign-ins

The local demo password and the HQ admins' authenticator secrets are in the comments at the top of
`supabase/seed.sql` and `supabase/seed-demo.sql`. They exist only in local databases.
