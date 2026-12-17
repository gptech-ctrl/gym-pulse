# Decisions and assumptions

Choices made where BUILD-SPEC.md was silent or the environment forced a call. Newest at the bottom of each phase.

## Phase 0
- **Local dev without Supabase CLI.** `supabase start` needs Docker images that couldn't be pulled in the build environment. Database work is tested on plain Postgres 16 with a small Supabase stand-in (see Phase 1). The migrations are standard Supabase migrations and run unchanged with `supabase db reset`.
- **Demo mode.** With no `NEXT_PUBLIC_SUPABASE_URL` (or `NEXT_PUBLIC_DEMO_MODE=1`) the app runs on built-in seed data so every screen can be opened and tested without a backend.
- **`proxy.ts` instead of `middleware.ts`.** Next.js 16 renamed the middleware file convention to `proxy`. Same job: resolve the gym slug, set `x-gym-slug`, and (Phase 2) refresh the Supabase session.
- **`trailingSlash: true`.** Each PWA's scope is `/m/`, `/t/`, `/admin/`; a page at `/m` (no slash) is outside the scope, so the service worker would never control it and the installed app's `start_url` (`/m/?source=pwa`) would redirect out of scope. All app URLs end in `/`.
- **Service worker build.** `@serwist/next` hooks into webpack; Next 16 builds with Turbopack. `scripts/build-sw.mjs` bundles one source (`worker/sw.ts`, using the `serwist` runtime) three times with esbuild into `public/{m,t,admin}/sw.js`. Runs as part of `pnpm build`.
- **Icon URLs have no `.png` extension** (`/icons/m/192/`), so requests pass through `proxy.ts` and the icon is drawn for the right gym. They are served as `image/png`.
- **App names.** Member app = gym name ("Iron Temple Fitness"); trainer = short name + "Coach"; portal = short name + "Admin" (spec §10.1 examples).
- **Theme preference** stored per app and device in `localStorage` (`gp-theme-{app}`); an inline head script applies it before first paint. Saving it to the user's profile comes with auth (Phase 2+).
- **TypeScript 6.0** (not 7.0) and **ESLint 9** (not 10) for compatibility with Next 16's tooling and `eslint-config-next`.
- **`/dev/ui`** is available in development and in demo mode; it 404s in production with a real Supabase backend.

## Phase 1 — database
- **Supabase stand-in for tests.** `supabase/tests/shim/supabase_shim.sql` creates the `anon` / `authenticated` / `service_role` roles, a minimal `auth` schema (`auth.uid()` reads `request.jwt.claims` like Supabase) and `storage` tables, so migrations and RLS run on plain Postgres 16. Run `pnpm test:db`. With the Supabase CLI, `supabase db reset && supabase test db` runs the same migrations and pgTAP files.
- **A lockdown migration runs last** (`999900_lockdown`): revokes anon writes and default function execute rights, then grants only what anon needs (`get_gym_public`). New migrations go before it.
- **Members never read the `staff` table.** They read `public.staff_directory` (name, role, photo; phone only for staff; never pay).
- **Expenses with no branch are owner-only.**
- **Freeze approval moves `ends_on` forward immediately** by the freeze length.
- **PT and add-on purchases attach to the current membership**; plan purchases create the next membership. A renewal before expiry or within grace continues from the old end date; after grace it starts today.
- **Receipt numbers** are `{prefix}/{FY}/{seq}` (e.g. `IT/26-27/000001`), unique per gym, sequence per financial year (April–March).
- **Owner PIN** (hashed with pgcrypto) is required to void a payment and to collect a payment with a discount above the staff limit.
- **DB types** (`lib/supabase/types.ts`) are generated from the migrated database by `pnpm db:types`; replace with `supabase gen types typescript --local` when the CLI is available.
- **Seed** (`supabase/seed.sql`) loads the prototype's Iron Temple data plus 300 generated members. Staff password `GymPulse@2026` and owner PIN `2468` are local-development only.
- **No UPDATE/DELETE policies on `staff`, `staff_branches` or `members`.** Changes go through `update_my_staff_profile`, `update_staff`, `update_member`, `update_my_profile` and `delete_member`, which whitelist columns and check scope. Managers edit only staff who share a branch with them, never owners or managers, never pay, and grant only permissions they hold.
- **Functions are deny-by-default.** The lockdown migration grants `authenticated` only RLS predicates and user-facing RPCs (listed by name). Internal helpers such as `notify`, `log_activity`, `next_number` and `do_check_in` are callable only from inside other functions.
- **Trainers without `collect` see no amounts.** `memberships` is readable only by the member and by staff with `collect` or `reports`. Trainers get status, plan and end date from `member_status_v`, where `balance_paise` is null for them.
- **Owner PIN not set → `pin_not_set`.** PIN-protected actions are refused, not skipped, until the owner sets a PIN (when `rules.owner_pin` is on).
- **`collect_payment` locks the member row**, so two desks renewing at once stack the renewals instead of overlapping them.

## Phase 2: auth
- **Sign-in decisions live in Postgres** (`auth_member_signin`, `auth_staff_lookup`, `auth_request_code`, …), callable only by the service role. Edge Functions are thin: validate with Zod, call the function, then do the Supabase Auth admin steps. Handler logic is in `supabase/functions/_shared/` with injected dependencies (Vitest-tested); `pnpm check:functions` type-checks the Deno entrypoints with real Deno.
- **Rate limits count failures only**: wrong code, wrong password, unknown identifier. "Expired" and "device limit" are logged but don't lock anyone out. A wrong phone, a wrong code and an invalid number all answer `wrong_code`; an unknown staff identifier answers `wrong_password`.
- **One open device approval per member and phone.** Repeated tries from a blocked phone don't flood the desk.
- **Per-app sessions.** Each app's Supabase client stores its session in its own cookie (`sb-gp-m`, `sb-gp-t`, `sb-gp-admin`), so one phone can be signed in as a member and as a trainer.
- **Route groups.** `app/{m,t,admin}/(app)` pages sit behind a client-side `AuthGate`. `(public)` (sign-in, forgot, reset, offline) is never gated, because the offline fallback is served for any URL and must always render. Gate redirects are full navigations so they work offline.
- **Stay signed in for 30 days**: when unticked, the app signs out on the next browser start (a `gp-live-{app}` cookie with no expiry, shared by all tabs).
- **Offline launch** uses the last known session (display copy only; Supabase tokens remain the authority).
- **Choose where to go**: owners or managers with several branches pick "All branches", one branch, or "Front desk view". The choice is saved per device (`gp-scope-admin`) and used by the portal from Phase 3.
- **Temporary staff passwords are always strong** (8+ characters, not only digits), even if `rules.strong_passwords` is off.
- ~~**Demo mode auth**~~ (replaced in Phase 3 by the local Supabase stand-in) ran on Next route handlers (`/api/demo/auth/*`) with an in-memory store that applies the same rules. They 404 when Supabase is configured. Demo codes: Aparna `9446022871` / `418203`; expired Joel `9745022981` / `551199`; member + trainer Neethu `9048077351` / `246810`. Staff: Anand `9847000001`, Reshma (must change password) `reshma@irontemple.in`, password `GymPulse@2026`.
- **First-time member screens** ("Is this right?" and onboarding) come with the member app in Phase 4.
- **Password hook.** `hook_password_verification_attempt` (Supabase Auth hook) blocks sign-in after 5 failures in 15 minutes per account and blocks disabled staff, so calling Supabase Auth directly can't bypass the Edge Function's limits.
- **Extra rate caps**: 15 failures a day per identifier, 300 an hour per gym, 30 an hour per IP. The IP comes from `cf-connecting-ip`, else the last `x-forwarded-for` hop, never the client-supplied first one.
- **No account probing.** Unknown members cost the same bcrypt check as known ones; unknown staff still run a password check; "disabled" is only revealed after the right password.
- **Temporary password must change.** The hash at hand-over is snapshotted; `my_password_changed` refuses to clear the flag if the password is unchanged.
- **Invite failure rolls back** the new staff row (`auth_delete_staff_row`); an e-mail already in use answers `email_exists`.
- **Invite and reset links** work whatever form Supabase sends (`#access_token`, `?token_hash`, `?code`); tokens are removed from the address bar afterwards.
- **One staff account per gym.** `staff.user_id` is unique, so someone who works at two gyms needs two logins.

## Phase 3: owner portal
- **Local Supabase stand-in replaces demo mode.** `scripts/standin/` is a small Node server that answers the Supabase Auth, REST (RPC and plain reads) and Edge Function endpoints from local Postgres, running the real SQL, RLS and Edge handlers. Dev and e2e use the same browser code that ships; the in-memory demo backend is gone. Without a Supabase project configured, sign-in screens say "Not connected yet". Run locally with `pnpm db:reset && pnpm standin`, then build with the stand-in URL (`pnpm build:e2e`).
- **Each e2e test starts from the seed**: the stand-in clones a template database before every test.
- **Portal reads go through `portal_*` RPCs** returning JSON; writes go through permission-checked RPCs. Plain table writes over REST are not used (the stand-in refuses them).
- **Seed additions**: Reshma must change her temporary password at first sign-in; Joel (expired) has code 551199; trainer Neethu is also member IT-9001 (code 246810).
- **Portal navigation permissions**: Approvals, Retention and Feedback need `members`; Daily checklists (management) need `staff`; Activity needs `reports`; Plans, Branches and Settings need `settings`. My profile is its own page, open to everyone. Front desk view narrows the sidebar to Dashboard, Attendance, Collect, Approvals, Members and App codes.
- **One place takes money.** Adding a member with a plan goes on to Collect (`/admin/collect/?member=&plan=`). `pay_balance` settles a part payment without selling a new plan. Receipts open at `/admin/receipt/?no=<receipt no>`. Owners can void a payment there, which needs a reason and the owner PIN.
- **Freezing a membership is desk work** (owner, manager, front desk). Trainers with `members` ask the desk.
- **"It's fine" on a sign-in alert** approves the device at once: that phone is registered, and the next new phone is blocked again. "Reset code" closes the alert, issues a new code and signs out every phone.
- **Who may give codes** (`rules.code_givers`) is enforced in every code RPC. Owners always can.
- **The check-in QR is a link**, `/m/checkin/?t=<branch token>`, so a phone camera opens the member app. Only staff with `checkin` or `settings` in that branch can fetch it.
- **With "All branches" selected, desk check-in records the member's home branch.**
- **A hidden plan** is an inactive plan. **Branch type** is the branch audience. The last active branch can't be closed.
- **Gym rules** (owner PIN for discounts, sign out after shift, strong passwords) are owner-only, even for staff with `settings`. Staff can change their own name; e-mail and phone stay with the owner.
- **Code share links carry the gym** (`/m/?gym=<slug>`).
- **The gym's date comes from the server** (`gym_today`), never from the device, for freezes, attendance and receipts.
- **Phase 1 fix**: `request_renewal` and `request_freeze` declared a variable named `id` that clashed with a column, so renewal requests always failed. Renamed.
- **Renewing with dues carries them forward.** A new membership sold while money is still owed adds a "Previous balance" line, so the debt stays visible on the current plan.
- **Owner PIN lockout**: 5 wrong PINs in 15 minutes lock the PIN for the gym (logged as an activity). A PIN is 4–6 digits.
- **A branch with members on a current plan, or with dues, can't be closed.** Move them first.
- **Approvals and "It's fine" are desk work** (owner, manager, front desk).

## Phase 4: member app
- **Member RPCs are `security definer` and find the member from the signed-in user** (`require_member()`); none takes a member id. Each filters to that member explicitly, because a member's screens read plans, trainer names, events and exercises that RLS would hide.
- **Today's workout is the next day of the plan** after the workouts already finished (in order, wrapping round), so a skipped day never jumps ahead.
- **Onboarding**: "Is this right?" (name, email, date of birth, gender, height, weight), then five steps: goal, level, health, routine, reminders. The prototype's trainer pick is left out: the desk assigns trainers because PT costs extra.
- **Seed additions**: Aparna (IT-1001) has a trainer plan and diet from Neethu, five finished workouts and weekly weights; the December steps challenge ends on 31 Dec.
- **Body map shading**: 6 or more sets in the last 7 days is "a lot", 1–5 is "some". Prototype badges are left out (not in the spec).
- **Inbox categories**: gym, trainer, offers, fees, events.
- **A free event approves at once** ("You're in"); a paid one waits for the desk ("Applied · waiting").
- **Feedback photos come later** (Phase 7). The local stand-in has no file storage yet.
- **Language**: English only, with "Malayalam is coming soon". Every member string is already an i18n key.
- **Notify switches are on until the member turns them off.** Theme is kept on the phone (it applies before the first paint) and is also saved to the member's record.
- **Another phone's sign-out button reads "Remove"**, so it can't be confused with Sign out.
- **Offline writes**: sets, meal ticks and water saved while offline wait on the phone (one entry per thing; the latest change wins) and are sent when the app is open and online again. The server treats them as safe to repeat: sets by `client_id`, ticks and water as set values. Background Sync is not used because iPhone Safari doesn't support it. Finishing a workout needs a connection, because personal records are worked out on the server. Each signed-in account has its own queue on the phone, so nothing is sent as someone else. A write the gym refuses is dropped and the member is told; a network or server error keeps it and tries again every 30 seconds.
- **A page saved on an earlier day and opened offline** shows that day with "Connect to the internet to log today" and doesn't let the member log to the old day.
- **One workout log per member, day and plan day** (a database rule), so two quick taps can't start two logs.
- **Editing your own plan keeps its days** (matched by position), so today's workout and the day order carry on after an edit.
- **"My own plan" is today's workout only when the trainer hasn't sent one.** A member with a trainer plan can still build their own, but can't log its days yet.

## Phase 5: trainer app
- **Trainer RPCs are `security definer`** and find the staff member from the signed-in user (`require_staff()`); every row they return is checked (can this person see this member, work in this branch, hold this permission). A trainer without the `members` permission sees only members assigned to them.
- **The trainer app reuses the owner portal's Add member, Collect fee, Codes and receipt.** The portal context says which app is signed in and its path, so the same forms run with the trainer's session and link back into `/t/`. Voiding a payment stays owner-only.
- **Shift check-in is a button** (with a branch pick when the trainer works in several). Scanning the branch QR to check in comes with the in-app scanner (Phase 7).
- **QR sticker tasks**: the sticker is a link to `/t/checklist/?qr=<token>`. Scanning it with the phone camera opens the checklist and ticks that task. A wrong sticker says so. There is no in-app scanner yet.
- **Photo proof**: the photo is shrunk on the phone (longest side 1,280 px, JPEG), uploaded to `checklists/<gym>/<day>/<task>-<id>.jpg`, then the task is ticked. The server refuses a photo tick unless that task's photo for that day is already uploaded.
- **Sticker tokens are secret**: staff can read checklist tasks but not their QR tokens, so a task can only be ticked by scanning the sticker. Printing stickers (Phase 6) goes through an owner/manager-only function.
- **Ticks for today and the two days before are accepted**, so a phone that was offline overnight can still send yesterday's ticks.
- **Offline ticks**: a tick (and its photo) made offline waits on the phone, one per task and day, and is sent when back online: photo first, then the tick. Rows show "Waiting to sync" until sent, and the page shows how many ticks are waiting. A checklist last loaded on an earlier day and opened offline says so, starts unticked and ticks for today. Each signed-in account has its own queue. Money, codes and check-ins are never queued.
- **"Start shift"** after the opening checklist is remembered on the phone for that shift. "Finish later (n left)" goes to Today; the checklist stays one tap away.
- **Housekeeping view**: Today (my tasks inline, Issues to fix, report a problem), Issues, Inbox, Profile.
- **Send a plan = save and tell the member** ("New plan from Neethu S." / "New diet from …", linking to My plan). Editing keeps the plan's days by position, as in Phase 4.
- **Templates are gym-wide** workout plans with no member; any staff with `workouts` can create, edit or delete them.
- **Leave is gym-wide** (no branch); owners and managers decide it, front desk can't. Approval flags the trainer's PT sessions in those dates and tells the cover trainer.
- **Renewal rate** on Today is the share of my members whose plan ended in the last 30 days who have renewed.
- **Members to call**: plan ending or in grace, missed PT, or not seen for a week. "Called" is ticked per day.
- **Staff Notify me switches**: leave and requests, events, my members. They are saved now and used when push arrives (Phase 7).
- **Earnings** shows "Coming soon".
- **Local stand-in storage**: uploads and reads under `/storage/v1/object/…`, checked against the bucket rules and the storage policies as the signed-in user. The app sends photos as raw bytes, which real Supabase accepts too.

## Phase 6: growth and operations
- **Scheduled jobs run in the database.** pg_cron calls the job functions directly (renewal and grace reminders 00:10, birthdays 08:00, absence nudges 09:00, announcements every 5 minutes, review requests on the 1st; times in IST). There are no separate `run-automations` / `send-announcements` Edge Functions: the work is all SQL, so there is one less hop and no extra secret. Where pg_cron is missing (local tests), `scripts/run-job.sh <job>` runs a job by hand.
- **Jobs never notify twice.** Each reminder is recorded once per member and day (absence: once per absence, keyed by the last visit), so a retried or repeated run sends nothing new.
- **Inactive members keep their app code.** On the day a member goes inactive they are signed out of every phone, and sign-in shows "Renew at the desk". A payment brings them back with the same code (flow 10).
- **Absent 5+ days** counts only open days (weekly off and full-day holidays don't count). Frozen and inactive members are left out. Members who never checked in count from their plan's start.
- **Announcement audiences**: All members = everyone not inactive; Active = active, expiring, fee due or in grace; Expiring; Fee due (status fee due or any balance); PT clients (a current PT plan or a plan that includes PT); Women; Staff. Only people with the app are reached, and "reach" is how many were notified. "Also share on WhatsApp" opens WhatsApp with the text after sending (no API, as the spec says for the MVP).
- **Gym-wide rows (no branch)** for announcements and expenses are owner-only. Managers and front desk work in their own branches.
- **A lead becomes one member, once.** The database refuses a second member for a converted lead, and a converted lead stays in Joined.
- **Retention "Assign to trainer"** sets the member's trainer and tells the trainer to call. Only trainers who work in the member's branch can be picked; the same goes for assigning an issue.
- **"Plan ends in 7 days"** also counts members who owe money: the renewal reminder, Retention's Expiring list and the Expiring audience all include them.
- **Staff in several branches**: a manager can edit staff who also work in branches she doesn't manage; those other branches are kept as they are. Automations can be switched only by someone with Settings access.
- **Daily checklists page** is behind the `staff` permission. Sticker printing is for owners and managers only. Removing a task that has ticks keeps it (hidden) so past days still show what was done.
- **Staff & roles** reuses the invite and reset functions. Pay is visible and editable by owners only. Disabling someone also signs them out everywhere. New staff start with their role's default permissions, which the owner can change.
- **Reports** are five database functions (Collections, Dues, Attendance, Leads, Trainers), each with a 6-month chart. CSV export happens in the browser, quoting commas, quotes and line breaks; cells that start with = + - @ are prefixed with ' so spreadsheets don't treat them as formulas.
- **Activity log**: each line is tagged with the branch it is about (the member's, the payment's, the expense's…). Owners see everything; others with Reports see their own branches' lines and their own actions. Gym-wide lines (gym settings, staff changes, gym-wide money, and records already deleted) are owner-only.
- **Files**: event covers go to the public `branding` bucket (`<gym>/events/…`, writable with the `events` permission); bills go to `receipts/<gym>/expenses/…`. Photos are shrunk on the device before upload. The server only accepts paths in the caller's own gym folder.

## Phase 7: PWA polish and notifications
- **Push follows the inbox.** Every inbox message also goes out as a push to each device the person turned push on for, unless they switched that kind off (Profile → Notify me). The inbox always gets it.
- **One push device per person per app.** Turning push on again on a new phone replaces the old one. If someone else signs in on the same phone and turns push on, the phone moves to them.
- **Delivery runs in the database's schedule.** Every 15 seconds pg_cron calls the `send-push` function (URL and key kept in Vault). A push that fails is retried after 1, 5, 15 and 60 minutes, then dropped; a phone that has uninstalled the app (the push service says "gone") is removed at once.
- **Push shows the title only.** The lock screen gets the message title and the app opens the inbox for the rest, so health notes, phone numbers and fee amounts never show on a lock screen.
- **Member Notify me switches match what members get**: Fee reminders, Gym news and offers (announcements, offers, reminders), From my trainer, Events. Approvals always come through.
- **Signing out turns push off for that phone** first, so the next person to use it gets nothing meant for the last one.
- **Push setup** (VAPID keys, Vault secrets, pg_cron/pg_net) is in `docs/DEPLOY.md`. Without it the inbox still works; only phone push is missing, and `send-push` logs why.
- **No push library.** Encryption and signing use the browser-standard crypto built into Deno and Node, so the same code runs in Supabase and in local tests.
- **When we ask.** Members: after their first check-in ("Get reminders on this phone") or Profile → Push notifications. Staff: a one-time card on the dashboard / Today ("Get alerts for code requests and approvals"), and My profile / Profile. The browser is only asked after a tap.
- **iPhone**: Safari tabs can't get push, so the row says to add the app to the Home Screen first (iOS 16.4+) and links to the install steps.
- **QR scanner in the apps.** Check-in (Home → Check in, and the Home-screen shortcut) and checklist stickers open the camera inside the app, after a line explaining why. Only this gym's own check-in or sticker links are accepted; anything else is refused with a plain message. Phones without a built-in QR reader use a small JavaScript reader.
- **Share…** opens the phone's share sheet (receipts, new app codes, the gym link) and falls back to WhatsApp. The direct "Share on WhatsApp" to the member's number stays.
- **App icon badge** shows unread inbox messages where the phone supports it, and push messages update it.
- **Screen stays on** while a member is on today's workout.
- **Background Sync**: a change saved on the phone also asks the browser to wake the app when the connection is back; the open app then sends it. With the app closed, it is sent the next time the app opens (as before).
- **Offline notes say when**: "Offline — showing what was last loaded at 9:41."
- **Install screenshots** for the richer install dialog are generic demo-gym screens in `public/screenshots` (regenerate with `GP_SCREENSHOTS=1 npx playwright test zz-screenshots --project=desktop`).

## Phase 8: Hardening and launch
- **Open questions from the spec (§20), answered for now** (to confirm with the product owner): domain `gympulse.app` with gyms on subdomains, own domains later · no GST on receipts yet · 14-day free trial, then GymPulse switches the gym to active by hand (email support@gympulse.app), no online payment yet · members see PT sessions but don't book them · Malayalam later · no automatic deletion of inactive members; the owner deletes a member's personal data on request.
- **Register your gym** (`/register/`, also linked from the portal sign-in): gym name, web address (suggested from the name, checked live), city, owner name, mobile, email, password. The owner's account is made first, then the gym, its first branch, the owner as staff, four default plans (Monthly ₹1,500, Quarterly ₹3,999, Half-yearly ₹7,499, Yearly ₹12,999) and a default opening/closing checklist, all in one step. Member numbers start with the gym's initials (Flex Zone Fitness → FZF-…). 5 tries per network per hour.
- **Trial and paused gyms.** The owner's dashboard shows "Free trial · N days left" with a link to Plans and billing. When the trial ends (or GymPulse pauses a gym), members and staff see "Gym account paused" with the gym's WhatsApp and phone, and can't sign in; the owner can still sign in and sees the billing page instead of the portal. Nothing is deleted. The check happens at sign-in and every time an app opens.
- **Member data on request** (portal → member → Privacy, owner only): "Download data (JSON)" gives everything kept about the member. "Delete personal data" (owner PIN) removes name, phone, health notes, photos, workout and diet logs, app code, devices and the app account; memberships, payments and receipts stay for the accounts under "Deleted member". Both are in the activity log.
- **Privacy policy and terms** at `/privacy/` and `/terms/`, linked from the site, every sign-in page, Register and the member Profile. Written in plain words for India's DPDP Act 2023 (the gym decides and is responsible for member data; GymPulse processes it). They need a lawyer's review before launch.
- **Error reports** go to Sentry when a DSN is set (web and Edge Functions), with only the page path and the error; phone numbers and 6-digit codes are removed. **Uptime**: `/healthz/` answers 200 when the database is reachable.
- **Accessibility**: every key screen passes an automated WCAG 2.1 AA check in light and dark. To get there, the light theme's green, violet, blue and grey text colours are a little darker than the prototype's, and the event banner uses a deeper violet behind white text.
- **Speed**: on an emulated mid-range phone over 4G, the member sign-in and Home show their main content in under a second (target 2.5 s).
- **Security checklist** (§18) with where each rule is enforced and tested: `docs/SECURITY-CHECKLIST.md`. CI (`.github/workflows/ci.yml`) also fails the build if a secret key ever reaches the browser bundle.

## Phase 9: additions after launch review
These replace the Phase 8 answers on trial, PT booking and GST, as decided with the product owner.
- **No free trial.** GymPulse is sold to gyms directly. A gym that registers starts as *pending*: the owner can sign in and set up branches, plans, staff, ID numbers and GST, and the portal's billing page says "Waiting for activation" with a link to email GymPulse; members and trainers are told the gym isn't open on GymPulse yet. After the sale GymPulse switches it to active with `pnpm gym:status <slug> active` (see `docs/DEPLOY.md`). Paused gyms work as before.
- **ID numbers** follow `docs/ID-NUMBERS.md`. Each branch has a code of 2–5 capital letters (KDV) and, under Settings → ID numbers (owner only), a member ID format and a trainer ID format: a template such as `IT-{SEQ:4}` or `{BR}-T-{SEQ:3}`, the next number, and whether numbering restarts every year (the template must then contain the year). The screen shows the next IDs before saving and asks first when a format is already in use. New branches start on `{BR}-{SEQ:4}` and `{BR}-T-{SEQ:3}`. IDs are given automatically when a member or trainer is added; trainers take theirs from their home branch, and other staff get none. The owner can edit one person's ID; IDs are unique in the gym. IDs show on member and trainer screens and are searchable.
- **PT booking, both ways.** Trainers set their weekly PT hours (Profile → PT hours). Members with PT sessions left open PT and either book a free hour straight away or send a request with a note for a time outside those hours, which the trainer accepts or declines from Today. Members cancel up to the gym's cut-off (default 2 hours, owner sets it under Settings → Gym); later the session counts. A session marked done uses one of the member's sessions; the portal shows "N left of M" and the owner can add sessions. A trainer's approved leave flags the sessions on those days and tells the members once.
- **GST, owner controlled.** Off by default. Settings → Tax (GST): GSTIN (checked as you type), legal name, invoice address, rate (18%), SAC (999723) and whether plan prices include GST or have it added on top. With GST on, receipts are titled "Tax invoice" and show the taxable value, CGST and SGST (half the rate each). Each membership keeps the tax settings it was sold under, so later changes never alter old receipts. Amounts are split in whole paise, rounding half up, and CGST and SGST are always equal. Reports → GST summary gives taxable value, CGST, SGST and total per month, with voided receipts as negative lines in the month they were voided, and exports to CSV for the accountant.
- **After the final review:** PT sessions belong to the membership that covers today, so renewing early never hides sessions, and a PT pack sold after an early renewal lands on the current term. Each open PT request holds one session until it's answered, so a member can't have more requests out than sessions left, and two bookings at the same moment can't take the same last session. If a member owes a balance from a bill made under different GST settings, the desk collects that balance on its own first and then renews, so no receipt mixes two tax treatments. Money now shows paise whenever an amount has them (₹4,718.82, not ₹4,719). An ID once given is never given again, even after the person is deleted. Deleting a member's personal data also clears their PT request notes.
- **Still later:** Malayalam; online payment of the GymPulse subscription; e-invoicing (IRN) and IGST for out-of-state buyers, which gyms selling walk-in memberships don't need.
