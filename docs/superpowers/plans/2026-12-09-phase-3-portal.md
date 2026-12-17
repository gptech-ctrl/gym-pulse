# Phase 3 — Owner Portal Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working `/admin` portal on real data: shell, dashboard, members, collect fee and receipts, app codes, approvals, attendance, plans and offers, branches, settings. Spec flows 1–4 are proven end to end.

**Architecture:**
- The browser talks to Supabase only through `supabase-js` (`lib/supabase/client.ts`). Portal reads are **security-invoker `portal_*` RPCs** returning jsonb, so RLS stays the guard, a page costs one round trip, and pgTAP tests every query. Writes are the existing definer RPCs, plus new ones where needed.
- Local dev and e2e run against a **local Supabase stand-in** (`scripts/standin/`): a Node HTTP server that implements the parts of the GoTrue, PostgREST and Functions APIs that `supabase-js` uses, backed by local Postgres.
- The in-memory demo auth layer is retired: there is one code path, the one that ships.

**Tech Stack:** Next 16 / React 19 / Tailwind 4 (existing), `pg` (stand-in only, devDependency), `qrcode` (QR display and print), Node 22 type stripping to run the stand-in.

**Spec:** `docs/BUILD-SPEC.md` §5 (portal layout, copy), §6 (permissions), §13 (pages), §14 flows 1–4, §17 Phase 3. Design: `docs/superpowers/specs/2026-12-09-gympulse-build-design.md`. Prototype: `docs/prototype/owner.html`.

## Global Constraints
- Sidebar groups, verbatim: **DAILY** (Dashboard, Attendance, Collect fee, Approvals & alerts) · **MEMBERS** (Members, App codes, Retention, Leads, Announcements, Feedback & issues, Events) · **TEAM** (Daily checklists, Staff & roles) · **BUSINESS** (Plans & offers, Expenses, Reports, Branches, Settings, Activity). Count badges on Approvals and Feedback. Phase 6 pages appear as "Coming soon" placeholders behind the same permission.
- Branch filter chips on data pages: each branch + **All branches**. The initial value comes from `gp-scope-admin` (Phase 2 chooser).
- Below 900 px: top bar + drawer.
- Money is in paise in the DB. Show it in Indian grouping (`₹1,25,000`). Dates look like "Wed 9 Dec" (`lib/format.ts`, which already exists).
- Permissions are enforced in three places: RPC/RLS (the real guard), UI hiding, route guard. Front desk sees a reduced sidebar.
- Work at 393×852, 1280×800 and 1440×900; light and dark; loading skeleton, empty state and error state on every page.
- Owner PIN on destructive or money-reversing actions (`void_payment`, `delete_member`) via `check_owner_pin`.
- Each new SQL function has `search_path=''`, an explicit `grant` in the lockdown whitelist, and pgTAP tests.

## Review Focus
1. A front-desk user scoped to Branch 1 asks `portal_members` for Branch 2, or for "all". Expect only Branch 1 rows (pgTAP).
2. A trainer with `members` but not `collect` opens `/admin/collect/` directly. Expect "no access", and the RPC refuses (`42501`).
3. Collect fee with a part payment, then a second payment. The balance goes down and the receipt numbers are sequential per gym and financial year (`make_receipt_no`).
4. "It's fine" on a sign-in alert allows exactly one more device, once; a 4th device is blocked again (pgTAP + e2e flow 2).
5. The portal opened offline: the shell renders from the cache with an "Offline — showing last loaded data" note, never a blank page.

---

### Task 1: Local Supabase stand-in and harness switch

**Files:**
- Create: `scripts/standin/server.ts` (HTTP + routing), `scripts/standin/auth.ts` (GoTrue-lite), `scripts/standin/rest.ts` (PostgREST-lite), `scripts/standin/functions.ts` (Edge handlers with pg deps), `scripts/standin/jwt.ts`, `scripts/db-reset.sh`
- Create: `supabase/migrations/20261209001600_app_session.sql` (`my_app_session(p_app text, p_slug text) returns jsonb`, security invoker)
- Modify: `lib/auth/supabase-backend.ts` (use `my_app_session`), `lib/auth/session.ts`, `lib/env.ts`, `playwright.config.ts`, `package.json`, `.env.example`, `proxy.ts`, `components/auth/ResetPassword.tsx`
- Delete: `lib/auth/demo-backend.ts`, `lib/demo/auth-store.ts`, `app/api/demo/auth/[action]/route.ts`, `tests/unit/demo-auth.test.ts`
- Test: `tests/unit/standin-rest.test.ts`, `tests/unit/standin-jwt.test.ts`, `supabase/tests/012_app_session.sql`; Phase 0 and 2 e2e unchanged and green

**Interfaces:**
- Produces: stand-in on `http://127.0.0.1:54321` serving the following:
  - `POST /auth/v1/token?grant_type=password|refresh_token`, `GET|PUT /auth/v1/user`, `POST /auth/v1/logout`, `POST /auth/v1/verify`, `POST /auth/v1/recover`.
  - `POST /rest/v1/rpc/:fn`, run as the JWT's role with `request.jwt.claims` set, exactly as PostgREST does.
  - `GET /rest/v1/:table` with plain column `select`, `eq`/`in`/`gte`/`lte`/`order`/`limit`, and single-object `Accept`. Embedded selects answer 501 so nobody relies on them.
  - `POST /functions/v1/:name`, dispatching to the real `_shared` handlers.
- Errors use the PostgREST shape `{code,message,details,hint}`: 42501 → 403, other SQLSTATEs → 400.
- JWT: HS256 with the local secret `STANDIN_JWT_SECRET`; claims `sub`, `role`, `email`, `exp`, `session_id`. Fixed local keys: the anon key is a JWT with `role:'anon'`, the service key one with `role:'service_role'`.
- `scripts/db-reset.sh <db>`: shim → migrations → seed → ready (no pgTAP). `db-test.sh` calls it.
- `pnpm standin` runs the server; Playwright starts it as a second `webServer`, and `globalSetup` resets `gympulse_e2e`.

- [ ] **Step 1 (RED):** unit tests:
  - `standin-jwt`: sign → verify round trip; tampered signature rejected; expired rejected.
  - `standin-rest`:
    - `parseQuery('select=id,name&status=eq.active&order=name.asc&limit=5')` → `{cols:['id','name'], filters:[['status','eq','active']], order:[['name','asc']], limit:5}`.
    - `'select=a,b(c)'` throws `embedded_unsupported`.
    - `rpcSql('portal_members', [{name:'p_branch',type:'uuid'}], true)` builds `select coalesce(json_agg(t),'[]') from public.portal_members(p_branch => $1::uuid) t`.
- [ ] **Step 2 (RED):** pgTAP `012_app_session.sql`:
  - A member gets `{kind:'member', name, first_time}`.
  - A staff member gets `{kind:'staff', role, must_change_password}`.
  - A disabled staff member, or another gym's slug, gets null.
  - Run `bash scripts/db-test.sh supabase/tests/012_app_session.sql` → it fails because the function doesn't exist yet.
- [ ] **Step 3:** implement the stand-in, `db-reset.sh` and `my_app_session`. Switch `SupabaseBackend.getSession` to the RPC. Delete the demo backend. `getAuthBackend()` returns `supabaseBackend`. When no Supabase URL is configured, the sign-in screens show "This app isn't connected yet" (`env.configured`). `NEXT_PUBLIC_DEMO_MODE` is removed. `/dev/ui` stays available outside production builds.
- [ ] **Step 4:** in `playwright.config.ts`:
  - `webServer` becomes `[standin, next]`, with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and the anon key as build-time env (`pnpm build:e2e`).
  - `globalSetup` runs `scripts/db-reset.sh gympulse_e2e`.
  - Phase 2 specs swap demo-only assumptions for seed facts (same phones and codes; the seed already holds them).
- [ ] **Step 5 (GREEN):** `pnpm test`, `bash scripts/db-test.sh`, `pnpm build:e2e && pnpm test:e2e` → all pass, including all 64 Phase 0 and Phase 2 e2e tests.
- [ ] **Step 6:** commit `feat(dev): local supabase stand-in; e2e on real SQL`.

### Task 2: Portal shell, permissions, branch filter, data hook

**Files:**
- Create: `lib/portal/nav.ts` (sidebar model + `visibleNav(perms, role)`), `lib/portal/perms.ts` (`can(session, key)`), `lib/portal/scope.ts` (branch filter state from `gp-scope-admin`), `lib/data/rpc.ts` (`useRpc<T>(fn, args, {cacheKey})` with a localStorage last-good cache and an `offline` flag; `callRpc` for writes)
- Create: `components/portal/{PortalShell,Sidebar,TopBar,BranchChips,PageHeader,NoAccess,ComingSoon}.tsx`; `app/admin/(app)/layout.tsx` wraps `PortalShell`
- Modify: `supabase/migrations/20261209001600_app_session.sql` (`my_app_session` staff branch adds `perms text[]`, `branches [{id,name}]`, `counts {approvals, feedback}`)
- Test: `tests/unit/portal-nav.test.ts`, `tests/e2e/phase3-shell.spec.ts`

**Interfaces:**
- Produces:
  - `type NavItem = {key:string; label:string; href:string; perm?:PermKey; group:'DAILY'|'MEMBERS'|'TEAM'|'BUSINESS'; badge?:'approvals'|'feedback'; soon?:boolean}`
  - `visibleNav(perms:PermKey[], role:Role): NavItem[]`
  - `useBranchScope(): {branch: string|'all'; setBranch(b)}`
  - `useRpc<T>(fn:string, args:object): {data?:T; error?:string; loading:boolean; offline:boolean; reload():void}`
  - `callRpc<T>(fn, args): Promise<{ok:true,data:T}|{ok:false,error:string}>` (maps 42501 → `forbidden`, P0001 → its message)
  - `<PageGate perm="collect">` renders `NoAccess` when the permission is missing.

- [ ] **Step 1 (RED):** `portal-nav.test.ts`:
  - The owner sees all 19 items in four groups, in spec order.
  - Front desk (`members, collect, codes, checkin, checklists, leads`) doesn't see Plans & offers, Expenses, Reports, Branches, Settings, Activity or Staff & roles.
  - A manager doesn't see Settings.
  - `soon` is true for Retention, Leads, Announcements, Feedback & issues, Events, Daily checklists, Staff & roles, Expenses, Reports, Activity.
- [ ] **Step 2:** implement the nav, perms, scope, `useRpc`, shell and components, matching the prototype sidebar look (`docs/prototype/owner.html`).
- [ ] **Step 3 (RED → GREEN):** e2e `phase3-shell`:
  - Owner: desktop shows the sidebar groups; phone shows the drawer button, which opens the drawer.
  - Branch chips show the 3 branches + All branches.
  - Front desk Reshma (after the password change) doesn't see Settings, and `/admin/settings/` shows "You don't have access to this page".
  - Offline reload of `/admin/` shows the shell.
- [ ] **Step 4:** commit `feat(portal): shell, sidebar, branch filter, permissions`.

### Task 3: Dashboard

**Files:** migration `20261209001700_portal_read.sql` (`portal_dashboard`); `app/admin/(app)/page.tsx`; `components/portal/dashboard/*`; tests `supabase/tests/013_portal_read.sql`, `tests/e2e/phase3-dashboard.spec.ts`

**Interfaces:** `portal_dashboard(p_branch uuid default null, p_period text default 'today') returns jsonb` → `{closed:{today:bool,reason}, kpi:{collected_paise, checkins, on_floor, fees_due_paise}, branches:[{id,name,collected_paise,checkins,active}], by_plan:[{label,paise}], by_method:[{label,paise}], by_hour:[{h,n}], approvals:[{id,kind,name,created_at}], tasks:{done,total}, activity:[{at,who,text}]}`.
- `p_branch` null means every branch the caller can see.
- Money keys are null without `reports`.
- The period is `today|week|month`, in gym local time (`gym_today`).

- [ ] **Step 1 (RED):** pgTAP:
  - The owner's all-branches `collected_paise` equals the sum of today's seed payments.
  - Front desk gets null money keys.
  - A Branch 1 manager passing Branch 2 gets zeros and an empty `branches` list (RLS-filtered).
  - Period `month` ≥ period `today`.
- [ ] **Step 2:** implement the SQL; build the page:
  - Period segmented control.
  - Closed banner with a "Set/edit holidays" link to Settings.
  - 4 stat tiles.
  - Compare-branches table when All branches is selected.
  - Donut by plan/method; by-hour bars; approvals preview; tasks progress; activity.
  - Quick actions Add member and Collect fee.
- [ ] **Step 3 (GREEN):** e2e: the owner sees "Collected" with a ₹ value and the Compare branches table; choosing a branch chip hides the table.
- [ ] **Step 4:** commit `feat(portal): dashboard`.

### Task 4: Members

**Files:** migration `001700` adds `portal_members(p_branch uuid, p_filter text, p_q text, p_limit int default 50, p_offset int default 0)` and `portal_member(p_member uuid)`; new definer RPC `unfreeze_member` only if the spec needs it (no: freeze goes through approvals, and the desk "Freeze" action calls `request_freeze` on the member's behalf with immediate approval → `staff_freeze(p_member, p_from date, p_days int)`); `app/admin/(app)/members/page.tsx`; `components/portal/members/{MembersTable,MemberPanel,MemberForm}.tsx`; tests in `013`, `tests/e2e/phase3-members.spec.ts`

**Interfaces:**
- `portal_members` → `{total, rows:[{id, no, name, phone, branch, plan, ends_on, status, balance_paise|null, trainer, code_last2, devices}]}`.
- The filter is `all|active|expiring|due|grace|inactive|frozen`, using the `member_status_v` rules.
- `portal_member` → profile + `membership` + `last14:[{d, in:bool}]` + `payments:[…]` (null without `collect`/`reports`) + `code:{last2, devices, limit}`.
- Writes:
  - Existing `create_member(p jsonb)`, `update_member`, `issue_member_code`, `reset_member_devices`.
  - New `staff_freeze(p_member uuid, p_from date, p_days int) returns jsonb`. It needs `members`, the member in the caller's branch, 7 ≤ days ≤ `gym.rules.max_freeze_days` (default 30). It creates an approved `freeze` approval and runs the same extension as `decide_approval`.

- [ ] **Step 1 (RED):** pgTAP:
  - Filter `due` returns only rows with balance > 0.
  - Search `apar` finds Aparna.
  - Front desk in Branch 1 never sees Branch 2 members.
  - A trainer sees only assigned members and `balance_paise` null.
  - `staff_freeze` extends `ends_on` by the number of days; days = 3 raises 22023.
- [ ] **Step 2:** implement the SQL and UI:
  - Table with search and status chips.
  - Add/edit modal: name, phone, gender, branch, plan for new members, trainer select, health chips (Knee pain, Back pain, Diabetes, BP, Asthma, None), goal.
  - Detail panel: last 14 days dots, payment history, app code (••••03 · 1 phone), and actions Collect (→ `/admin/collect/?member=`), Freeze, Give code (shows the code once with a WhatsApp share link), Reset phones, WhatsApp (`https://wa.me/<digits>`).
- [ ] **Step 3 (GREEN):** e2e: add member "Test Member 9000000001" → appears in the list → open the panel → Give code shows a 6-digit code.
- [ ] **Step 4:** commit `feat(portal): members`.

### Task 5: Collect fee and receipts

**Files:** migration `001700` adds `portal_collect_options(p_member uuid)` (plans, add-ons, active offers, current balance) and `portal_payments_today(p_branch uuid)`; `app/admin/(app)/collect/page.tsx`, `app/admin/(app)/receipt/[id]/page.tsx` (print view); `components/portal/collect/*`; tests in `013`, `tests/e2e/phase3-collect.spec.ts`

**Interfaces:**
- Existing `collect_payment(p jsonb)`: check its argument keys in `20261209001400_rpc_core.sql` before building the form.
- `portal_receipt(p_payment uuid)` → receipt fields (gym, branch, receipt no, member, items, total, paid, balance, method, ref, received_on, collected_by).
- WhatsApp share: `https://wa.me/<phone>?text=<receipt summary>`.

- [ ] **Step 1 (RED):** pgTAP:
  - A part payment leaves a balance.
  - A second payment clears it.
  - Receipt numbers increase.
  - A trainer without `collect` gets 42501 from `portal_collect_options`.
- [ ] **Step 2:** implement:
  - Member picker modal with search.
  - Plan, add-ons, offer, method (Cash/UPI/Card/Bank), reference, received on (default today, no future dates), amount (part allowed), live total.
  - Receipt screen with Print and WhatsApp.
  - Today's payments list.
- [ ] **Step 3 (GREEN):** e2e: collect Monthly in cash for Kiran Das → receipt shows "Paid ₹…" and a receipt number → today's list shows it.
- [ ] **Step 4:** commit `feat(portal): collect fee and receipts`.

### Task 6: App codes and Approvals (flows 1–4, portal side)

**Files:**
- Migration `20261209001800_portal_access.sql`:
  - `portal_codes(p_branch)`: rules, open requests, sign-in alerts, members with code status, code log.
  - `portal_approvals(p_branch)`.
  - New writes `code_request_handle(p_request uuid, p_action text)` (`verified|rejected`), `allow_device_once(p_approval uuid)`, `set_code_rules(p jsonb)` (owner/settings: `devices_per_code 1..3`, `code_givers text[]`).
- `app/admin/(app)/{codes,approvals}/page.tsx`; tests `supabase/tests/014_portal_access.sql`, `tests/e2e/phase3-flows.spec.ts`

**Interfaces:**
- A device approval is created by `auth_member_signin` (Phase 2, kind `device`).
- `allow_device_once` marks the approval approved and sets `payload.allow_once=true`. The next sign-in from that `device_id` is admitted once, beyond the limit; then the flag is consumed.
- `auth_member_signin` must honour it (migration edit plus a 011 test).
- "Reset her code" = `issue_member_code(member)` + `reset_member_devices(member)` + approval approved.
- Renewal approvals link to `/admin/collect/?member=…&plan=…`. Collecting the fee closes the open renewal approval (`collect_payment` already does, or add it here with a test).
- Freeze approval: `decide_approval(id,'approve')` (existing) extends the end date after the freeze.

- [ ] **Step 1 (RED):** pgTAP:
  - `allow_device_once` admits device 3 once; device 3 again is still allowed (now registered); device 4 is blocked.
  - `code_request_handle` needs `codes`.
  - `portal_codes` never exposes `code_hash`.
  - Collecting for a member with an open renewal closes it and notifies the member ("Payment received").
  - Approving a freeze extends `ends_on` by its days and notifies the member.
- [ ] **Step 2:** UI:
  - **Codes:** rules card (phones per code 1/2/3; who can give codes); sign-in alert cards (Reset code / It's fine); requests (Verify by call → Generate → code shown once + WhatsApp share); members table with code status and Reset; code log.
  - **Approvals:** tabs for freeze/renewal/leave/device with Approve/Reject; renewal → Collect fee.
- [ ] **Step 3 (GREEN):** e2e `phase3-flows`. The member side of flows 3 and 4 is driven through the member's own RPCs (the member screens arrive in Phase 4):
  1. Request a code from the member sign-in screen ("Ask the gym") → owner Codes shows the request → Generate → member signs in with that code.
  2. A member signs in on a 3rd device → blocked → owner sees the alert; **It's fine** → that device signs in; with a fresh alert, **Reset code** → the old code fails.
  3. The member calls `request_renewal` → owner Approvals → Collect fee → the member's `my_app_session`/notifications show "Payment received" and a new valid-till date.
  4. The member calls `request_freeze(15)` → owner approves → the end date moves out by 15 days → the member is notified.
- [ ] **Step 4:** commit `feat(portal): app codes, approvals; flows 1-4`.

### Task 7: Attendance and desk check-in

**Files:** migration `001700` adds `portal_attendance(p_branch, p_day date)` (live list, per-day counts for 14 days, on the floor); `app/admin/(app)/attendance/page.tsx`, `app/admin/(app)/attendance/qr/page.tsx` (printable branch QR); `qrcode` dependency; tests in `013`, `tests/e2e/phase3-attendance.spec.ts`

**Interfaces:** existing `desk_check_in(p_member)` and `check_in_qr`. The QR payload is the branch check-in token that `check_in_qr` verifies: check its argument in `001400_rpc_core.sql`.

- [ ] **Step 1 (RED):** pgTAP: a desk check-in appears in `portal_attendance` today with method `desk`; a second check-in the same day is refused or idempotent (whatever `do_check_in` does, asserted).
- [ ] **Step 2:** UI: live list (name, time, method), search + Check in, 14-day bars, "Print check-in QR" page with the branch name.
- [ ] **Step 3 (GREEN):** e2e: check in Aparna at the desk → she appears in the live list.
- [ ] **Step 4:** commit `feat(portal): attendance and desk check-in`.

### Task 8: Plans & offers, Branches

**Files:** migration `20261209001900_portal_business.sql`:
- `portal_plans()`.
- `upsert_plan(p jsonb)`: `settings`; kind membership|pt|addon; name, months/sessions, price, hidden.
- `set_offer(p jsonb)`: `settings`.
- `portal_branches()`.
- `upsert_branch(p jsonb)`: owner/`settings`; name, type, hours, manager.
- `set_branch_active(p_branch uuid, p_active bool)`: refuses deactivating the last active branch.

Plus `app/admin/(app)/{plans,branches}/page.tsx`; tests `supabase/tests/015_portal_business.sql`, e2e in `phase3-business.spec.ts`.

- [ ] **Step 1 (RED):** pgTAP:
  - A manager gets 42501 on `upsert_plan`.
  - A negative price raises 22023.
  - A hidden plan is not in `portal_collect_options`.
  - Deactivating the last branch raises 22023.
- [ ] **Step 2:** UI: plans by kind with edit price, hide/show and add; offers switches (New Year 10% off, Refer a friend, Students 15%, Couple 20%) + custom offer; branch cards (members, manager, type, hours) with Edit, Add branch, Open dashboard (sets the scope) and Deactivate.
- [ ] **Step 3 (GREEN):** e2e: the owner changes the Monthly price → Collect fee shows the new price.
- [ ] **Step 4:** commit `feat(portal): plans, offers, branches`.

### Task 9: Settings

**Files:** migration `001900` adds:
- `portal_settings()`.
- `update_gym_settings(p jsonb)`: `settings`; name, tagline, weekly_off, grace_days, colours, themes, rules.
- `upsert_holiday(p jsonb)` / `delete_holiday(p_id)`.
- `set_owner_pin(p_old text, p_new text)`: 4 digits.
- `portal_users(p_kind text)`.
- `staff_sign_out_devices(p_staff)` → wraps `auth_revoke_sessions` for owners.

Plus `app/admin/(app)/settings/page.tsx`, `components/portal/settings/*`; tests in `015`, e2e in `phase3-business.spec.ts`.

**Interfaces:** tabs **Gym & holidays**, **Users & access**, **Apps & install** (member/trainer colours and default themes with a live phone preview; gym link + QR; install instructions), **Security & log** (owner PIN, sign staff out after shift, strong passwords; activity log, latest 100), **My profile** (`update_my_staff_profile`, password via `changePassword`, PIN).

- [ ] **Step 1 (RED):** pgTAP:
  - Front desk gets 42501 on `update_gym_settings`.
  - `set_owner_pin` with the wrong old PIN raises 28P01.
  - A half-day holiday makes `is_closed_day` false but appears in the list.
  - A colour must match `^#[0-9a-fA-F]{6}$`.
- [ ] **Step 2:** UI for the five tabs. The manifest route already reads the gym colours, so a colour change shows on the next manifest fetch.
- [ ] **Step 3 (GREEN):** e2e: add a holiday for tomorrow → it appears in the list; change the member colour → the preview updates; set a PIN → void payment asks for it.
- [ ] **Step 4:** commit `feat(portal): settings`.

### Task 10: Phase check and review
- [ ] Portal install check, desktop + phone (manifest id/scope `/admin/`, SW controls `/admin/`, offline shell) passes in `phase0.spec.ts`.
- [ ] Full gate: lint, typecheck, unit, Deno check, db-test, `build:e2e` + e2e.
- [ ] Whole-phase review (fresh reviewer, most capable model) → one fix pass → ledger → DECISIONS → update to the user.
