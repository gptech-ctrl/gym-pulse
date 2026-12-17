# Phase 9: Additions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the trial (gyms wait for activation after sign-up), add per-branch member and trainer ID numbers, PT booking (slots and requests), and owner-controlled GST on receipts.

**Architecture:** Same layering as Phases 1–8.
- Postgres migrations hold the rules: triggers, `security definer` RPCs and RLS.
- The three PWAs call the RPCs through `callRpc` / `usePortalRpc` / `memberCall`.
- Edge Function handlers in `supabase/functions/_shared` run in Deno and in the Node stand-in.
- Each feature gets one database task (pgTAP first) and one screens task (Playwright first).

**Tech Stack:** Next 16, React 19, TypeScript strict, Tailwind 4, Supabase (Postgres 16, pgTAP), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-phase-9-additions-design.md`, which applies `docs/ID-NUMBERS.md` (wins over BUILD-SPEC on IDs) on top of `docs/BUILD-SPEC.md`.

## Global Constraints

- Every table has RLS enabled. New RPCs are `security definer set search_path = ''`.
- Migrations are named `2026120900310x_*.sql`, so they sort before `20261209999900_lockdown.sql`. Every RPC that signed-in users call is added to the lockdown whitelist. Service-only functions call `public.require_service()`.
- Money is in paise (int). "Today" and slot times use gym time (`gyms.timezone`, `public.gym_today`, `public.gym_now`). Phones are E.164.
- `forbid()` raises 42501. `bad_input(code)` raises 22023 with that code.
- Sensitive actions write to `activity_log`, via `public.log_activity`.
- Health notes never go into notifications.
- Copy is plain, in sentence case, using the prototype's patterns.
- IDs never change once given and are never reused (`docs/ID-NUMBERS.md` §3).
- Old receipts never change when GST settings change.
- Test commands:
  - `bash scripts/db-test.sh [files]`
  - `npx vitest run`
  - `pnpm -s lint`
  - `pnpm -s typecheck`
  - `pnpm -s check:functions`
  - `pnpm -s build:e2e`
  - `npx playwright test <spec> --trace off --reporter=line`
- Before running e2e, kill only a stale `next-server` that this session started.
- Expected-key lists in `supabase/tests/007_rpc.sql` change wherever `get_gym_public` or `my_app_session` keys change.

## Review Focus

1. Two members book the same trainer slot at the same moment. One gets the session; the other gets `slot_taken`. No double booking, and no balance taken from the loser.
2. Two members are added at the same branch at the same moment. They get different IDs, through the `id_formats` row lock (e2e parallel `sql()` test).
3. GST on part payments. Splitting each payment as GST-inclusive, the payments' taxable + CGST + SGST add up exactly to the amounts paid, with no paise lost to rounding. Exclusive pricing makes the bill price + tax and keeps "Fee due" right.
4. A `pending` gym. Members and trainers are refused at sign-in and in the shells ("This gym isn't open on GymPulse yet"). The owner signs in and works normally with a banner. `pnpm gym:status` switches it.
5. Slot times across time zones. Slots are worked out in the gym's time zone (Asia/Kolkata) and stored as timestamptz. A 6:00 am slot shows as 6:00 am whatever the browser's zone.

Each line has a test in its owning task: 1 in Task 4, 2 in Task 3, 3 in Task 6, 4 in Task 1, 5 in Task 4.

---

### Task 1: No trial: pending gyms and `gym:status`

**Files:**
- Create:
  - `supabase/migrations/20261209003100_no_trial.sql`
  - `scripts/gym-status.ts`
  - `supabase/tests/029_no_trial.sql`
  - `tests/unit/gym-status.test.ts`
- Modify:
  - Sign-in handlers: `supabase/functions/_shared/{member-signin,request-code,staff-signin}.ts`, `supabase/functions/_shared/schemas.ts` (add `'not_open'` to `AuthError`), `lib/auth/copy.ts`
  - Session and gym types: `lib/auth/supabase-backend.ts`, `lib/auth/backend.ts`, `lib/gym-public.ts`, `lib/types.ts`, `lib/demo/gyms.ts`
  - Shells and billing: `components/auth/AuthGate.tsx`, `components/shell/GymPaused.tsx`, `components/portal/billing/Billing.tsx`
  - Pages and copy: `app/admin/(app)/page.tsx`, `app/admin/(app)/billing/page.tsx`, the m and t root layouts, the site, register and terms pages ("14-day free trial" copy), `docs/DECISIONS.md`, `docs/DEPLOY.md`, `package.json` (script `gym:status`)
  - Tests: `supabase/tests/007_rpc.sql`, `027_gym_access.sql`, `026_register.sql`, `tests/e2e/phase8-paused.spec.ts`, `tests/e2e/phase8-register.spec.ts`
- Test: `tests/e2e/phase9-pending.spec.ts`

**Interfaces:**
- Produces:
  - `gyms.status` check gains `'pending'`. Existing `'trial'` rows become `'active'`.
  - `public.gym_access(g uuid) returns text`: `'ok' | 'paused' | 'pending'`.
  - `get_gym_public`: key `trial_days_left` removed; `access` can be `'pending'`.
  - `my_app_session`: keeps `paused boolean`, adds `pending boolean`, drops `trial_days_left`.
  - `public.auth_staff_access(p_staff uuid) returns text`: `null` for owners and for gyms that are ok, otherwise `'paused'` or `'pending'`. Service only.
  - `public.set_gym_status(p_slug text, p_status text) returns jsonb` → `{slug, status}`. Service only; raises `unknown_gym` or `bad_status`; logs `gym.status`.
  - `auth_register_gym` inserts `status = 'pending'` and `trial_ends_at = null`.
  - Sign-in handlers return 403 `{error:'not_open'}` for pending (paused stays `'paused'`).
  - `Session.pending?: boolean` (and `trialDaysLeft` removed). `GymPublic.access: 'ok'|'paused'|'pending'` (and `trialDaysLeft` removed).
  - `GymPaused` takes `kind: 'paused' | 'pending'`. Pending copy: "This gym isn't open on GymPulse yet" / "Ask at the desk." `Billing` has no trial props.
  - Owner dashboard banner when `session.pending`: "Waiting for activation. We'll contact you, or write to support@gympulse.app."
  - `scripts/gym-status.ts`: exports `buildStatusRequest(url, key, slug, status)` → `{url, init}`. The CLI reads `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

- [ ] **Step 1: Write the failing pgTAP `029_no_trial.sql`.** Assertions:
  - `gym_access` is `'pending'` for a pending gym, `'paused'` for a paused one, and `'ok'` for an active one, including an active gym with a past `trial_ends_at`.
  - `auth_register_gym` creates `status='pending'` with a null `trial_ends_at`.
  - `set_gym_status('flexzone','active')` as service flips the status and logs `gym.status`. As an authenticated user it raises 42501. `'bogus'` raises `bad_status`.
  - `auth_staff_access`: `null` for the owner of a pending gym, `'pending'` for its trainer.
  - `my_app_session` for the owner has `pending=true, paused=false` and no `trial_days_left` key.
- [ ] **Step 2: Run** `bash scripts/db-test.sh supabase/tests/029_no_trial.sql`. Expected: FAIL (functions missing or old answers).
- [ ] **Step 3: Write the migration.** Then update 007 (expected keys), 026 (status pending) and 027 (trial cases become pending and paused cases). Run the db suite. Expected: PASS for all files.
- [ ] **Step 4: Unit tests.**
  - `tests/unit/gym-status.test.ts`: `buildStatusRequest('https://x.supabase.co','k','flexzone','active')` gives a POST to `https://x.supabase.co/rest/v1/rpc/set_gym_status` with body `{"p_slug":"flexzone","p_status":"active"}` and both the `apikey` and `authorization: Bearer k` headers. An invalid status throws.
  - Handler tests in `tests/unit/edge-member.test.ts` / `edge-staff.test.ts`: `auth_gym_access → 'pending'` gives 403 `not_open`. A staff member with `auth_staff_access → 'pending'` gets 403 `not_open` after the password is proven. The fakes' DEFAULTS add `auth_staff_access: null`.
- [ ] **Step 5: Implement** the script, the handlers and the client types. Run `npx vitest run` and `pnpm -s check:functions`. Expected: PASS.
- [ ] **Step 6: Write e2e `phase9-pending.spec.ts`** (each test registers its own gym through the stand-in function, as `phase8-paused` does):
  - The owner of a new gym signs in and sees the dashboard with the "Waiting for activation" banner (not billing).
  - A trainer of that gym gets "This gym isn't open on GymPulse yet" at sign-in.
  - After `set_gym_status` to active (via `sql`), the banner is gone.
  - Paused still shows Billing to the owner.

  Update `phase8-paused.spec.ts` and `phase8-register.spec.ts` so they no longer mention a trial.
- [ ] **Step 7: Build, run the pending, paused and register e2e plus `phase3-dashboard`.** Expected: PASS.
- [ ] **Step 8: Commit:** `feat(gyms): no trial — new gyms wait for activation; gym:status command`.

### Task 2: ID numbers: database

**Files:**
- Create:
  - `supabase/migrations/20261209003101_id_numbers.sql`
  - `supabase/tests/030_id_numbers.sql`
  - `lib/ids.ts`
  - `tests/unit/ids.test.ts`
- Modify:
  - `supabase/seed.sql`: branch codes KDV, EDP and KKN, plus trainers' `home_branch_id`
  - `20261209999900_lockdown.sql` whitelist
  - `portal_branches`, `portal_staff`, `portal_member`, `trainer_home` (or the trainer profile RPC), `report_trainers`: add `code` / `staff_no`. These are redefined in the new migration.

**Interfaces:**
- Produces (SQL):
  - `branches.code text not null`, unique `(gym_id, code)`, check `code ~ '^[A-Z]{2,5}$'`. A before-insert trigger `branch_code_default` fills a missing code from the area or name: the first 3 A–Z letters, uppercased, plus a digit from 2 upward on a clash. This covers seed, register and tests.
  - `staff.home_branch_id uuid references branches`, `staff.staff_no text`, unique `(gym_id, staff_no)`.
  - Table `id_formats` exactly as `docs/ID-NUMBERS.md` §3, with RLS:
    - Read: staff of the gym (`is_staff(gym_id)`).
    - Write: none directly (RPC only).
  - An after-insert trigger on branches seeds the two default rows: member `{BR}-{SEQ:4}`, trainer `{BR}-T-{SEQ:3}`, `is_default=true`. The migration backfills these for existing branches.
  - `public.id_template_error(p_template text, p_yearly boolean) returns text`: null when valid, else `seq_missing | seq_twice | bad_char | too_long | year_needed`. The length is checked after filling `{SEQ:n}` with n characters, `{YYYY}` with 4, `{YY}` with 2 and `{BR}` with 5.
  - `public.id_fill(p_template text, p_seq bigint, p_year int, p_code text) returns text`.
  - `public.generate_id(p_branch uuid, p_kind text) returns text`: §3 steps 1–4, with `for update` on the format row.
  - Triggers:
    - `members_member_no` (before insert, when `member_no` is null).
    - `staff_staff_no` (before insert or update of role, home_branch_id; when role = 'trainer' and `staff_no` is null). It raises `home_branch_required` when the home branch is missing.
  - `public.set_id_format(p_branch uuid, p_kind text, p_template text, p_next_seq bigint, p_yearly boolean) returns void`: owner only; validates via `id_template_error`; sets `is_default=false`; logs `id_format.updated`.
  - `public.set_person_id(p_kind text, p_person uuid, p_new_id text, p_pin text default null) returns jsonb`:
    - Owner only.
    - The new ID must be 1–20 characters of `[A-Z0-9/-]` and unique in the gym (`id_taken`).
    - Asks for the owner PIN when `gyms.rules->>'owner_pin' = 'true'`; returns `{error: pin}` like `void_payment`.
    - Logs `member.id_changed` or `staff.id_changed`.
  - `public.portal_id_formats() returns jsonb`: `[{branch_id, branch, code, kind, template, next_seq, yearly_reset, seq_year, is_default, used}]`. Staff with `settings` permission only. `used` = whether any ID was given from that row (`next_seq > 1` or `seq_year` set).
  - `upsert_branch` accepts `code` (owner or `settings` permission; validated `branch_code`; `branch_code_taken` on clash).
  - `create_member` inserts a null `member_no`, so the trigger fills it, and returns the generated number.
  - `auth_create_staff` / `update_staff` accept `home_branch_id`. It must be one of the person's branches (`home_branch_not_assigned`). For a trainer with no `home_branch_id` sent, it defaults to the first of `branch_ids`.
  - Search: `portal_members` already matches `member_no`. `portal_staff` adds `staff_no` to its output, and the client-side search matches it.
  - Backfill: each existing trainer gets `home_branch_id` = their first branch by name, then `staff_no` via the trigger (`update staff set role = role` for trainers). Existing `member_no` values are untouched.
- Produces (TS), in `lib/ids.ts`:
  - `templateError(t: string, yearly: boolean): IdTemplateError | null`
  - `fillTemplate(t: string, seq: number, year: number, code: string): string`
  - `previewIds(f: {template, next_seq, yearly_reset, seq_year}, code: string, year: number, n = 4): string[]`
  - These mirror the SQL, with the same error codes.

- [ ] **Step 1: Write the failing pgTAP `030_id_numbers.sql`, covering every case in `docs/ID-NUMBERS.md` §7 except the parallel case (Task 3 e2e).** Assertions:
  - A branch with format `IT-{SEQ:4}` and next 1 gives a new member `IT-0001`, then `IT-0002`.
  - Yearly restart: set `seq_year` to last year with `next_seq` 57 → the next member gets `ITL-<YY now>-0001`.
  - After the format changes to `NEW-{SEQ:3}`, old members keep their IDs, the next member is `NEW-…`, and there are no duplicates. With a collision planted (an existing member already holding the next value), it is skipped.
  - `next_seq` 1201 → `…1201`.
  - A trainer created with a home branch gets `KDV-T-…`. A front desk staff member gets null. Changing front desk → trainer (with a home branch) gives an ID. Trainer → front desk keeps it.
  - Moving a member to another branch (`update_member` branch_id) keeps `member_no`.
  - After a member is deleted, the next member never reuses their ID.
  - Manager, front desk and trainer calling `set_id_format` and `set_person_id` get 42501.
  - `set_person_id` with an existing ID → `id_taken`; a valid one → changed and logged.
  - `set_id_format` refuses each template error code. The yearly flag without a year token gives `year_needed`.
  - Branch code: `upsert_branch` with code `kd` → `branch_code`. A duplicate → `branch_code_taken`. Changing KDV→KDN leaves existing trainer IDs as they are and gives new trainers `KDN-T-…`.
  - Defaults: a new branch has two `is_default` rows. Seed branches have codes KDV, EDP and KKN.
  - A trainer without a home branch → `home_branch_required`.
- [ ] **Step 2: Run** `bash scripts/db-test.sh supabase/tests/030_id_numbers.sql`. Expected: FAIL.
- [ ] **Step 3: Write `tests/unit/ids.test.ts`** with the same template cases:
  - `templateError('IT-{SEQ:4}', false)` → null
  - `'IT-'` → `seq_missing`
  - `'{SEQ:2}{SEQ:2}'` → `seq_twice`
  - `'it-{SEQ:4}'` → `bad_char`
  - `'ABCDEFGHIJKLMNOP-{SEQ:8}'` → `too_long`
  - `('IT-{SEQ:4}', true)` → `year_needed`
  - `fillTemplate('ITK/{YY}/{SEQ:3}', 7, 2026, 'KDV')` → `'ITK/26/007'`
  - `previewIds` of `{BR}-T-{SEQ:3}` from 2 → `['KDV-T-002','KDV-T-003','KDV-T-004','KDV-T-005']`
  - Yearly with `seq_year` 2025 and year 2026 starts at 1.

  Run: FAIL.
- [ ] **Step 4: Implement** the migration, seed changes, lockdown whitelist (`set_id_format`, `set_person_id`, `portal_id_formats`) and `lib/ids.ts`.
- [ ] **Step 5: Run the db suite and vitest.** Expected: PASS for all files. Fix the expectations that change in 008_seed (branch code columns) and 014 (create_member output).
- [ ] **Step 6: Commit:** `feat(ids): member and trainer ID numbers per branch — formats, generator, triggers, owner RPCs`.

### Task 3: ID numbers: screens

**Files:**
- Create:
  - `components/portal/ids/IdFormatEditor.tsx`
  - `components/portal/settings/IdsTab.tsx`
  - `components/portal/ids/EditIdForm.tsx`
  - `tests/e2e/phase9-ids.spec.ts`
- Modify:
  - Portal: `app/admin/(app)/branches/page.tsx` (code field + "ID numbers" section), `app/admin/(app)/settings/page.tsx` (tab "ID numbers", owner only), `app/admin/(app)/staff/page.tsx` (Home branch select, required for Trainer; `staff_no` in list and detail; search by it; owner "Edit ID"), `components/portal/members/MemberPanel.tsx` (owner "Edit ID")
  - Trainer app: `components/trainer/profile/Profile.tsx` (shows the trainer ID)
  - Member app: the trainer card the member sees ("Neethu S. · KDV-T-002", in the member profile or plan screen where the trainer is shown)
  - Reports: the trainers report (ID column)

**Interfaces:**
- Consumes: Task 2 RPCs and `lib/ids.ts`.
- Produces: `IdFormatEditor({ branch, kind, format, onSaved })` with:
  - A template input, plus token buttons `{SEQ}` (digits picker 1–8), `{YYYY}`, `{YY}` and `{BR}`.
  - A Next number input and a "Restart every year" switch.
  - Live preview: "Next member ID: X" plus the 3 after.
  - Errors shown under the field, using the copy below.
  - A confirm step when `used` ("Existing IDs stay as they are. New people get the new format from now on.").
  - "Using the default format — set your own" when `is_default`.

Error copy for `templateError` codes:
- seq_missing: "Add {SEQ} once — it's the running number."
- seq_twice: "Use {SEQ} only once."
- bad_char: "Use capital letters, numbers, - and / only."
- too_long: "IDs can be at most 20 characters."
- year_needed: "Yearly restart needs {YYYY} or {YY} in the format, or IDs would repeat."

- [ ] **Step 1: Write the failing e2e `phase9-ids.spec.ts`:**
  - **Owner sets a format:** Settings → ID numbers → the Kadavanthra Member row shows "Using the default format". Type `IT-{SEQ:4}` and next 1 → preview "Next member ID: IT-0001" and IT-0002…IT-0004. Typing `it-` shows the bad_char error. Save, then confirm.
  - **Adding a member gets that ID:** Add member at Kadavanthra → the panel shows `IT-0001`.
  - **Parallel inserts (Review Focus 2):** `Promise.all` of two `sql()` inserts into members (same branch, `member_no` null) → two different IDs.
  - **Branch code:** edit Kadavanthra → change the code to KDN → saved; an invalid `k1` shows "2–5 capital letters".
  - **Staff:** add a trainer without a home branch → "Pick a home branch for this trainer". With one → the list shows `KDN-T-001`. A front desk staff member shows no ID.
  - **Owner hand-edits a member's ID** to an existing one → "That ID is already used in this gym."
  - **A manager** sees no ID numbers tab and no Edit ID.
  - **Trainer app profile** shows the trainer's ID.
- [ ] **Step 2: Build and run.** Expected: FAIL.
- [ ] **Step 3: Implement** the components and page changes.
- [ ] **Step 4: Run** `phase9-ids`, `phase3-members`, `phase3-settings` and `phase6-team` (staff), plus the a11y spec. Expected: PASS. Add the ID numbers tab to the axe-checked pages in `phase8-a11y.spec.ts`.
- [ ] **Step 5: Commit:** `feat(ids): ID number settings, branch codes, home branch, IDs shown and searchable`.

### Task 4: PT booking: database

**Files:**
- Create:
  - `supabase/migrations/20261209003102_pt_booking.sql`
  - `supabase/tests/031_pt_booking.sql`
- Modify:
  - Lockdown whitelist
  - `decide_approval`: when leave is approved, members with flagged sessions are notified. Redefined in the new migration.
  - `member_privacy` export, through the new `pt_sessions` columns (`member_export` already lists sessions; add `source`).

**Interfaces:**
- Produces (schema):
  - `gyms.pt_cancel_hours int not null default 2 check (between 0 and 48)`.
  - `pt_sessions` gains:
    - `membership_id uuid references memberships`
    - `branch_id uuid references branches`
    - `source text not null default 'staff' check (in ('staff','slot','request'))`
    - `request_note text`, `decision_note text`
    - `created_by_member boolean default false`
    - `created_at timestamptz default now()`
  - The status check becomes `('requested','scheduled','done','missed','cancelled','declined')`.
  - Unique partial index `pt_live_slot on pt_sessions (trainer_id, starts_at) where status in ('requested','scheduled')`.
  - Table `trainer_hours (id, gym_id, trainer_id → staff, branch_id → branches, weekday smallint 0–6 (0 = Sunday, matching weekly_off), starts time, ends time, slot_minutes smallint check in (30,45,60), check starts < ends)`.
    - RLS read: staff of the gym, and members of the gym (for slots).
    - Writes: RPC only.
  - Trigger `pt_used_counter` on `pt_sessions` update of status:
    - +1 to `memberships.pt_sessions_used` when entering `done`/`missed` from another status.
    - −1 when leaving `done`/`missed`.
    - Uses `membership_id`, falling back to the member's current membership when null (legacy rows).
- Produces (RPCs):
  - `public.pt_balance(p_membership uuid) returns int` = total − used − (count of scheduled sessions on it).
  - `public.pt_free_slots(p_trainer uuid, p_branch uuid, p_from date, p_days int default 14) returns jsonb`:
    - `[{starts_at timestamptz, ends_at}]`, ordered.
    - Generated from `trainer_hours` for that branch in gym time (`(day + starts) at time zone gyms.timezone`), stepping by `slot_minutes`.
    - Excludes slots starting before `now() + pt_cancel_hours`, live sessions of that trainer overlapping the slot, approved leave days of that trainer (`approvals` kind 'leave', status 'approved', covering the day) and closed days (`is_closed_day`).
    - Callable by members of the gym and by staff.
  - `public.member_pt() returns jsonb` (member):
    - `{balance, total, used, cancel_hours, membership_id, trainers:[{id,name,staff_no,assigned}], upcoming:[{id,starts_at,trainer,status,source,can_cancel}], past:[…last 20], requests:[…]}`.
    - Trainer choice: the assigned trainer, if they're taking clients and have hours at the member's branch. Otherwise, the branch's trainers who are taking clients and have hours.
    - A request whose start time has passed is shown with `status 'lapsed'` (computed, not stored).
  - `public.pt_book(p_trainer uuid, p_starts_at timestamptz) returns jsonb` (member):
    - Validates the trainer is in the member's `trainers` list (`unknown_trainer`).
    - The slot must be in `pt_free_slots` (`slot_unavailable`).
    - The member's state must be active at `p_starts_at`: a membership covering that date, not frozen (`no_membership_for_date` / `membership_not_active`).
    - `pt_balance > 0` (`no_sessions_left`).
    - Inserts `scheduled`, `source='slot'`. A `unique_violation` on `pt_live_slot` raises `slot_taken`.
    - Notifies the trainer ("PT booked · Aparna R. · Tue 6:00 am"). Returns `{id}`.
  - `public.pt_request(p_trainer uuid, p_starts_at timestamptz, p_note text) returns jsonb` (member):
    - The same trainer, membership and balance checks.
    - `p_starts_at` must be in the future (`in_past`).
    - Inserts `requested`, `source='request'`, and notifies the trainer.
  - `public.pt_respond(p_session uuid, p_accept boolean, p_note text) returns void`:
    - Allowed for the session's trainer, or the owner or manager.
    - Only on `requested`, else `not_requested`.
    - Accept → `scheduled`; it re-checks balance (`no_sessions_left`) and that the time hasn't passed.
    - Decline → `declined` with the note.
    - Notifies the member.
  - `public.pt_cancel(p_session uuid, p_reason text default null) returns void`:
    - The member, on their own session, only while `starts_at - now() >= pt_cancel_hours`, else `too_late`.
    - The trainer (own sessions) and the owner or manager any time.
    - Only from `requested`/`scheduled`. Sets `cancelled` and notifies the other side.
  - `public.set_trainer_hours(p_rows jsonb) returns void`:
    - Called by the trainer for themselves. Replaces all their rows.
    - Each row `{branch_id, weekday, starts 'HH:MM', ends, slot_minutes}`. The branch must be one of theirs (`unknown_branch`), with `starts < ends` (`bad_hours`).
    - Logs `pt.hours_updated`.
  - `public.my_trainer_hours() returns jsonb` (trainer): their rows plus their branches.
  - `public.pt_adjust(p_member uuid, p_delta int, p_reason text) returns jsonb`:
    - Owner only. Changes `pt_sessions_total` on the current membership; it can't go below used + scheduled (`below_booked`).
    - Logs `pt.adjusted`.
  - `trainer_home` adds `pt_requests: [{id, member, starts_at, note}]` (open, future) for that trainer. `pt_today` keeps counting `scheduled` only.
  - `portal_member` adds `pt: {balance, total, used, upcoming:[{id, starts_at, trainer, status}]}`.
  - `update_gym_settings` accepts `pt_cancel_hours` (owner), and `portal_settings` returns it.
  - `decide_approval` (leave approve): after flagging, sends each affected member "Your trainer is on leave that day; the gym will confirm your session." once per session.

- [ ] **Step 1: Write the failing pgTAP `031_pt_booking.sql`.** Setup (as superuser): Neethu has hours at Kadavanthra Mon–Sat 06:00–09:00 with 60-minute slots, and Aparna's membership has `pt_sessions_total` set to 3. Assertions:
  - `pt_free_slots` for the next 7 days returns only 06:00, 07:00 and 08:00 gym-time starts on open days. Each `starts_at` converted to Asia/Kolkata has hour 6, 7 or 8 (Review Focus 5). Sunday and holidays have none. Slots inside the 2-hour cut-off are excluded.
  - As Aparna, `pt_book` of the first slot works, and the balance goes 3 → 2. The same slot again gives `slot_unavailable`. A direct concurrent-style double insert of the same `(trainer, starts_at)` with status scheduled violates `pt_live_slot` (Review Focus 1, database guard). `pt_book` turns a `unique_violation` into `slot_taken`: simulate by inserting a scheduled row for the slot as superuser between `pt_free_slots` and the insert, e.g. via a slot that is not in free slots but is forced. Asserted with a test-only wrapper.
  - With the balance at 0: `no_sessions_left`.
  - A frozen member gets `membership_not_active`. A date after the membership ends gives `no_membership_for_date`.
  - `pt_request` creates `requested`. Neethu `pt_respond(accept)` makes it `scheduled`, and Aparna has a notification. Decline gives `declined` with the note.
  - `pt_cancel` by Aparna 3 hours ahead works and the balance is restored. Inside 2 hours → `too_late`. The trainer cancelling inside 2 hours works.
  - `pt_mark` done → `pt_sessions_used` +1. Back to scheduled → −1. Missed → +1.
  - A trainer from another branch is not offered, and `pt_book` on them gives `unknown_trainer`.
  - `set_trainer_hours` with another gym's branch → `unknown_branch`. As a member → 42501.
  - `pt_adjust` by the owner +2 → total 5, logged. Below booked → `below_booked`. As a manager → 42501.
  - Approving Neethu's leave covering a booked day flags the session, notifies Aparna, and that day shows no free slots.
  - `member_pt` lists the assigned trainer first, and a lapsed request shows `status 'lapsed'`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the migration and lockdown whitelist** (`pt_free_slots`, `member_pt`, `pt_book`, `pt_request`, `pt_respond`, `pt_cancel`, `set_trainer_hours`, `my_trainer_hours`, `pt_adjust`). Run the full db suite. Expected: PASS. Update 007 if `trainer_home`/`portal_member` key lists are asserted there.
- [ ] **Step 4: Commit:** `feat(pt): PT booking — trainer hours, free slots, book/request/respond/cancel, balance counter`.

### Task 5: PT booking: screens

**Files:**
- Create:
  - `app/m/(app)/pt/page.tsx`, `components/member/pt/PtScreen.tsx`
  - `components/trainer/profile/PtHours.tsx`, `components/trainer/today/PtRequests.tsx`
  - `tests/e2e/phase9-pt.spec.ts`
- Modify:
  - Member app: `app/m/(app)/page.tsx` (Home card "PT sessions · N left" → `/m/pt/`, shown when total > 0 or a trainer is assigned), `components/member/types.ts`
  - Trainer app: `components/trainer/profile/Profile.tsx` (PT hours section), `components/trainer/today/Today.tsx` (Requests card, then sessions)
  - Portal: `components/portal/members/MemberPanel.tsx` (PT section: balance, upcoming with cancel, owner "Add sessions"), `components/portal/settings/GymTab.tsx` (PT cancel cut-off hours, owner)
  - The member offline cache list in `worker` / `lib/data` if screens are listed there for offline (PT screen is online only: show "Booking needs a connection" offline).

**Interfaces:**
- Consumes: the Task 4 RPCs.
- Produces the PT screen, in this order:
  - Balance card ("3 PT sessions left").
  - Trainer chooser, only if there's more than one.
  - A "Book a slot" day strip (14 days) with slot buttons. Tapping one confirms in a sheet: "Book Tue 16 Dec, 6:00 am with Neethu S.?" → Book → toast "Booked".
  - "Request another time": date, time and note → "Request sent".
  - Upcoming, with a Cancel button while `can_cancel`, otherwise "Too late to cancel online — call the gym".
  - Requests (Waiting / Declined + note / No answer).
  - Past.

Error copy: `no_sessions_left` "No PT sessions left. Ask at the desk to add a PT pack." · `slot_taken` "That slot was just taken. Pick another." · `too_late` "Too late to cancel online — call the gym." · `membership_not_active` "Your membership isn't active on that day." · `no_membership_for_date` "That day is after your membership ends."

- [ ] **Step 1: Write the failing e2e `phase9-pt.spec.ts`.** Setup via `sql`: Neethu's hours and Aparna's 3 sessions.
  - **Member books a slot:** Home card "3 PT sessions left" → PT → pick the first slot → Book → Upcoming shows it, and the card says 2 left. The database row is `scheduled`, `source slot`.
  - **Member requests another time:** → the trainer's Today shows the request → Accept → the member's Upcoming shows it.
  - **Decline with a note** → the member sees Declined and the note.
  - **Cancel:** a session 3 hours ahead → Cancel → balance back. A session 1 hour ahead (seeded) shows "Too late to cancel online".
  - **Trainer sets hours** in Profile → PT hours (add Mon 17:00–19:00, 60 min) → saved → the member sees 17:00 and 18:00 slots on Monday.
  - **Owner** sees the PT balance in the member panel → Add sessions +2 → the balance updates.
  - **Zero balance:** the member sees "No PT sessions left…" instead of slots.
  - **Times:** the slot labels show "6:00 am" with the phone emulated in a non-IST zone (`test.use({ timezoneId: 'America/New_York' })`) (Review Focus 5).
- [ ] **Step 2: Build and run.** Expected: FAIL.
- [ ] **Step 3: Implement** the screens. Slot labels are formatted in the gym time zone (existing `lib/dates` helpers that take the gym tz).
- [ ] **Step 4: Run** `phase9-pt`, `phase4-home`, `phase5-today`, `phase5-team`, `phase3-members` and the a11y spec (add `/m/pt/` to the axe member pages). Expected: PASS.
- [ ] **Step 5: Commit:** `feat(pt): member PT booking screen, trainer hours and requests, portal PT balance`.

### Task 6: GST: database

**Files:**
- Create:
  - `supabase/migrations/20261209003103_gst.sql`
  - `supabase/tests/032_gst.sql`
  - `lib/gst.ts`
  - `tests/unit/gst.test.ts`
- Modify: lockdown whitelist; `portal_settings`, `portal_collect_options`, `portal_receipt`, `member_membership` (member receipts), `report_months` / the report list. All redefined in the new migration.

**Interfaces:**
- Produces (schema):
  - `gyms`: `gst_enabled boolean not null default false`, `gstin text`, `gst_legal_name text`, `gst_address text`, `gst_rate_bp int not null default 1800 check (between 0 and 2800)`, `gst_sac text not null default '999723'`, `gst_inclusive boolean not null default true`.
  - `memberships`: `gst_rate_bp int`, `gst_inclusive boolean`, `gstin text`, `gst_sac text`, `gst_legal_name text`, `gst_address text`. Snapshot at creation; null = no GST.
  - `payments`: `taxable_paise int`, `cgst_paise int`, `sgst_paise int`.
- Produces (SQL functions):
  - `public.gstin_valid(p text) returns boolean`: pattern `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` plus the mod-36 check character.
  - `public.gst_split(p_amount int, p_rate_bp int) returns table(taxable int, cgst int, sgst int)`, inclusive:
    - taxable = round(amount × 10000 / (10000 + rate)), half-up.
    - tax = amount − taxable.
    - cgst = floor(tax / 2), sgst = tax − cgst.
  - `public.gst_on_top(p_price int, p_rate_bp int) returns int` = round(price × rate / 10000).
  - `public.update_gst_settings(p jsonb) returns void`:
    - Owner only.
    - When enabling, requires `gstin_valid` (`gstin_invalid`), a legal name (`legal_name_required`) and a rate of 0–2800 (`bad_rate`).
    - Logs `settings.gst`.
  - `collect_payment` changes:
    - A new membership snapshots the gym GST settings when `gst_enabled`.
    - With exclusive pricing, `price_paise` = (base + addons − discount) + `gst_on_top` of that, with discount stored as is. Price is stored gross: `price_paise = base + addons + tax`, `discount_paise = discount`, where tax is computed on (base + addons − discount). The carried previous balance is added untaxed.
    - A PT pack or add-on on an existing membership is taxed with that membership's snapshot: on top when `gst_inclusive=false`.
    - Each payment stores `gst_split(amount, membership.gst_rate_bp)` when the membership has a snapshot, else nulls.
  - `portal_receipt` adds `gst: {gstin, legal_name, address, sac, rate_bp, taxable_paise, cgst_paise, sgst_paise} | null`.
  - `portal_collect_options` adds `gst: {enabled, rate_bp, inclusive}`.
  - `portal_settings` adds the gym GST fields.
  - `public.report_gst(p_branch uuid, p_from date, p_to date) returns jsonb`:
    - `{rows:[{month 'YYYY-MM', taxable_paise, cgst_paise, sgst_paise, total_paise}], totals}`.
    - Payments count by `received_on` month. Voided payments add a negative row in the month of `voided_at` (gym time).
    - Uses the `reports` permission, scoped like `report_collections`.
- Produces (TS), in `lib/gst.ts`:
  - `gstinValid(s: string): boolean`
  - `gstSplit(amountPaise: number, rateBp: number): {taxable, cgst, sgst}`
  - `gstOnTop(pricePaise: number, rateBp: number): number`
  - These are identical to the SQL.

- [ ] **Step 1: Write failing tests.**
  - **`tests/unit/gst.test.ts`:**
    - `gstinValid('27AAPFU0939F1ZV')` → true (a known valid GSTIN); changing the last character → false; lowercase → false.
    - `gstSplit(180000, 1800)` → `{taxable:152542, cgst:13729, sgst:13729}`.
    - `gstSplit(100001, 1800)` sums back to 100001, as does every amount 1..5000 at rates 500, 1200, 1800 and 2800 (Review Focus 3).
    - `gstOnTop(180000, 1800)` → 32400.
  - **`supabase/tests/032_gst.sql`:**
    - Same split values from SQL, and `gstin_valid` matches.
    - `update_gst_settings` enabling with a bad GSTIN → `gstin_invalid`. As a manager → 42501.
    - With GST on and inclusive, collecting the ₹1,800 plan in full gives a payment with 152542/13729/13729 and a membership snapshot `rate 1800`.
    - With GST exclusive: the plan ₹1,800 bill is 212400, and a part payment of 100000 then 112400 → the sum of taxable + cgst + sgst over both payments = 212400, and the balance is 0.
    - A membership created before GST was turned on, paid after → payment tax nulls.
    - Turning GST off after a payment leaves that payment's `portal_receipt.gst` unchanged.
    - `report_gst` month totals equal the sums. Voiding a payment adds a negative row in the void month.
    - A discount offer of 10% with GST exclusive → tax on the discounted amount.
- [ ] **Step 2: Run** `npx vitest run tests/unit/gst.test.ts` and `bash scripts/db-test.sh supabase/tests/032_gst.sql`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration and `lib/gst.ts`; whitelist `update_gst_settings` and `report_gst`.
- [ ] **Step 4: Run the db suite and vitest.** Expected: PASS for all files (015_collect expectations unchanged with GST off).
- [ ] **Step 5: Commit:** `feat(gst): GST settings, tax snapshot on bills, per-payment split, GST report`.

### Task 7: GST: screens and docs

**Files:**
- Create:
  - `components/portal/settings/TaxTab.tsx`
  - `tests/e2e/phase9-gst.spec.ts`
- Modify:
  - Settings: `app/admin/(app)/settings/page.tsx` (tab "Tax (GST)", owner only)
  - Collect: `components/portal/collect/CollectForm.tsx` (exclusive total line), `components/portal/collect/types.ts`
  - Receipts: `components/portal/collect/ReceiptPage.tsx` ("Tax invoice" layout), `components/portal/collect/receipt-text.ts` (tax lines), the member receipt view in `app/m/(app)/membership/page.tsx` if it shows receipts
  - Reports: `app/admin/(app)/reports/page.tsx` (GST summary + CSV)
  - Docs: `README.md`, `docs/DECISIONS.md` (Phase 9 section), `docs/DEPLOY.md` (gym:status), `docs/CHECKS-MANUAL.md` (have an accountant check one tax invoice)
- Test: `tests/unit/receipt-text.test.ts` (or extend the existing collect test)

**Interfaces:**
- Consumes: the Task 6 RPCs and `lib/gst.ts`.
- Produces the Tax tab:
  - A GST switch, GSTIN (live validation: "Check the GSTIN — 15 characters, last-but-one is Z"), legal name, invoice address, rate % (default 18), SAC (999723) and a "Plan prices include GST" switch.
  - Save → toast "Saved".
- The receipt with GST adds:
  - The title "Tax invoice", the GSTIN, legal name and address, and "SAC 999723".
  - "Taxable value ₹1,525.42", "CGST 9% ₹137.29", "SGST 9% ₹137.29", "Total ₹1,800.00".
- `receiptText` adds the same lines.

- [ ] **Step 1: Write failing tests.**
  - **Unit:** `receiptText` with gst prints `GSTIN 27AAPFU0939F1ZV`, `Taxable value ₹1,525.42`, `CGST 9% ₹137.29` and `SGST 9% ₹137.29`. Without gst there's no such line.
  - **E2E `phase9-gst.spec.ts`:**
    - Owner Settings → Tax (GST): a bad GSTIN shows the error. A valid one, inclusive → Save.
    - Collect the ₹1,800 plan for a member → the receipt shows "Tax invoice" and the CGST/SGST lines.
    - Switch to "added on top" → Collect shows "Plan ₹1,800 + GST 18% ₹324 = ₹2,124" and collects 2124.
    - Reports → GST summary shows this month's totals, and the CSV downloads.
    - A manager doesn't see the Tax tab.
    - With GST off, the receipt has no tax lines (the existing collect specs stay green).
- [ ] **Step 2: Build and run.** Expected: FAIL.
- [ ] **Step 3: Implement** the screens and write the docs.
- [ ] **Step 4: Run** `phase9-gst`, `phase3-collect`, `phase3-business` and `phase6-business`, plus a11y (add the Tax tab to axe), then the full gate: db, vitest, lint, typecheck, check:functions, build:e2e, check:secrets and the full Playwright run. Expected: everything PASS.
- [ ] **Step 5: Commit:** `feat(gst): tax settings, tax invoice receipts, GST summary report; docs for Phase 9`.

---

## After the last task

Run the final whole-branch review and one fix pass, as in earlier phases. Then:

1. Produce the **Excel test report**: every unit, database and browser test case with its result, plus the manual checks list. Each sheet lists the cases, and a Summary sheet counts them with formulas.
2. Rebuild `gympulse.zip`.
3. Send the Phase 9 update.
