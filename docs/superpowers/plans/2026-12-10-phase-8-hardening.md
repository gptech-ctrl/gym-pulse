# Phase 8 — Hardening and launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gyms can register themselves with a 14-day trial, a lapsed trial pauses the gym kindly, owners can export or delete a member's personal data, and the app is launch-ready (privacy/terms, error reporting, health check, accessibility, performance, security checklist, CI).

**Architecture:** `register-gym` is a public Edge Function (handler in `_shared`, Node stand-in for tests) that calls one service-only SQL function creating the whole gym in a transaction. Paused state comes from `get_gym_public` (`access: 'ok' | 'paused'`) and is enforced at sign-in (Edge Functions) and in each app shell. Member export/delete are owner-only security-definer RPCs. Error reporting is a small dependency-free Sentry envelope client.

**Tech Stack:** as before (Next 16, Supabase/Postgres 16, Zod 4, Vitest, Playwright, pgTAP) plus `@axe-core/playwright` (dev only).

**Spec:** `docs/BUILD-SPEC.md` §4 (paused page), §8.1 (`register-gym`), §17 Phase 8, §18, §20.

## Global Constraints

- Every table keeps RLS; new RPCs `security definer set search_path = ''`; migrations sort before `20261209999900_lockdown.sql` (use `2026120900290x`); new anon/authenticated RPCs added to the lockdown whitelist.
- Money in paise; dates "today" in gym timezone; phones E.164 (`normalize_phone`).
- Health notes never in notifications/push/exports to anyone but owner.
- Sensitive actions write `activity_log`.
- No secrets, model ids, or the seed password in docs other than local-dev notes.
- Copy: plain words, sentence case, as in the prototype.

## §20 provisional rulings (to confirm with the product owner)

1. Domain `gympulse.app`, gyms on subdomains; own domains later.
2. GST on receipts: later (Phase 2 product list); receipts unchanged.
3. Pricing: 14-day free trial; after it the gym pauses until GymPulse sets it `active` (manual, from support). Billing page = "Contact us to continue" (WhatsApp/email). No in-app payment.
4. PT booking: not in MVP; members see sessions only.
5. Malayalam: later.
6. Retention: no automatic deletion at launch; owner can export or delete a member's personal data on request; privacy page says so.

## Review Focus

1. Two people register the same gym address (slug) at once → one wins, the other gets "taken", no half-made gym.
2. A paused gym's member with a live session reopens the app → paused page, not a broken screen; owner can still sign in and sees billing.
3. Deleting a member who has payments → payments/receipts stay (accounts), personal fields are gone, the member can no longer sign in.
4. Register spam from one IP → rate-limited.
5. Dark theme contrast and keyboard focus on the key screens.

---

### Task 1: Register your gym

**Files:** Create `supabase/migrations/20261209002900_register_gym.sql`, `supabase/functions/_shared/register-gym.ts`, `supabase/functions/register-gym/index.ts`, `app/register/page.tsx` (+ client form component), `supabase/tests/026_register.sql`, `tests/unit/register-gym.test.ts`, `tests/e2e/phase8-register.spec.ts`. Modify `schemas.ts`, `scripts/standin/functions.ts`, `supabase/config.toml`, lockdown whitelist, `001_schema.sql` (no new tables), admin sign-in (link "Register your gym").

**Interfaces — produces:**
- `public.slug_available(p_slug text) returns boolean` (anon) — false for invalid, reserved (`www app api admin m t register` …) or taken.
- `public.auth_register_gym(p jsonb, p_user uuid) returns jsonb` (service only) → `{gym_id, slug}`. Creates gym (status trial, trial 14 days, `member_no_prefix` from name initials), branch, owner staff (role owner, all permissions, linked user), default plans (Monthly ₹1,500 / Quarterly ₹3,999 / Half-yearly ₹7,499 / Yearly ₹12,999), default opening/closing checklist. Raises `slug_taken` (P0001) on conflict.
- `registerGymInput` Zod: gym_name 2–60, slug, city 2–40, owner_name 2–60, phone (Indian mobile), email, password (strong).
- `handleRegisterGym(body, ctx, deps)`: rate limit 5 per IP per hour (count in `signin_attempts` with kind/gym null), create auth user (email+password, confirmed), call `auth_register_gym`, delete the user if that fails. Returns `{slug, admin_url}`. 409 `slug_taken` / `email_exists`.
- Page `/register/` (site): form with live address check ("irontemple.gympulse.app is free"), shows success with "Open your portal" link to `<slug>/admin/` (localhost: `/admin/?gym=<slug>`).

- [ ] pgTAP 026: anon `slug_available` true/false/reserved; authenticated cannot call `auth_register_gym` (42501); service creates gym+branch+owner+4 plans+checklist; same slug twice → `slug_taken`; new owner is `is_owner` of the new gym only.
- [ ] Unit: handler rate-limit, user cleanup on failure, 409s.
- [ ] e2e: register → success → sign in to portal with the email and password → dashboard shows the trial banner with 14 days.

### Task 2: Trial and paused gyms

**Files:** Create `supabase/migrations/20261209002901_gym_access.sql`, `components/shell/GymPaused.tsx`, `app/admin/(app)/billing/page.tsx`; modify the three app shells/guards, `member-signin.ts`, `staff-signin.ts`, dashboard trial banner, `lib/gym-public.ts` type; tests `supabase/tests/027_gym_access.sql`, `tests/e2e/phase8-paused.spec.ts`.

**Interfaces — produces:** `public.gym_access(g uuid) returns text` = `'paused'` when `status='paused'` or (`status='trial'` and `trial_ends_at < now()`), else `'ok'`; `get_gym_public` adds `access` and `trial_days_left` (null unless trial). `member-signin` and `member-request-code` return `{error:'paused'}`; `staff-signin` refuses non-owners of a paused gym with `paused`. Member and trainer shells render "Gym account paused" (gym name, "Please contact the gym", phone/WhatsApp) when `access='paused'`; admin shell sends owners to `/admin/billing/` (trial over, "Contact GymPulse to continue", WhatsApp/email), other staff see the paused page.

- [ ] pgTAP 027: `gym_access` for trial-in-date, trial-expired, active, paused.
- [ ] e2e: expire the demo gym's trial → member sign-in shows paused; signed-in member reopens → paused page; owner signs in → billing page; dashboard banner shows days left while in trial.

### Task 3: Member data export and delete

**Files:** Create `supabase/migrations/20261209002902_member_privacy.sql`, `supabase/tests/028_member_privacy.sql`, `tests/e2e/phase8-privacy.spec.ts`; modify portal member detail (a "Privacy" section, owner only).

**Interfaces — produces:**
- `public.member_export(p_member uuid) returns jsonb` — owner only (42501 otherwise); profile, memberships, payments, check-ins, workout/diet logs, body metrics, feedback, event registrations; writes `activity_log('member.export')`.
- `public.member_forget(p_member uuid, p_pin text) returns void` — owner only, owner PIN checked like other PIN actions; anonymises: name 'Deleted member', phone `+910000` + member_no digits hash (unique), email/dob/height/weight/goal/notes/emergency/health_notes/photo cleared, codes/devices/push/notifications/body_metrics/workout & diet logs/water/meal logs/ratings text deleted, auth user unlinked and deleted; payments and receipts kept; `activity_log('member.forget')`.
- Portal: "Download data (JSON)" and "Delete personal data" (confirm dialog with PIN).

- [ ] pgTAP 028: non-owner 42501 for both; export contains payments; forget keeps payments, clears personal fields, removes codes/devices, user can no longer sign in (no `user_id`), activity rows written.
- [ ] e2e: owner downloads JSON (download event, contains member_no); deletes with PIN → member shows "Deleted member".

### Task 4: Privacy, terms, error reporting, health check

**Files:** Create `app/privacy/page.tsx`, `app/terms/page.tsx`, `lib/monitoring.ts`, `components/shell/ErrorReporter.tsx`, `app/healthz/route.ts`, `tests/unit/monitoring.test.ts`, `tests/e2e/phase8-site.spec.ts`; modify root layout (reporter), `app/page.tsx` footer, sign-in pages and member Profile (links), `supabase/functions/_shared/http.ts` (report 500s), `.env.example` (`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`).

**Interfaces — produces:** `parseDsn(dsn) → {endpoint, key} | null`, `buildEnvelope(event, dsn) → string`, `reportError(err, extra?)` (no-op without DSN; never sends phone numbers — strips digits runs ≥ 10 from messages). `/healthz/` → `200 {ok:true, db:true}` when `get_gym_public` round-trips, `503` otherwise.

- [ ] Unit: DSN parsing, envelope shape, phone scrubbing, no-op without DSN.
- [ ] e2e: privacy and terms render and are linked from site, admin sign-in and member Profile; `/healthz/` returns ok.

### Task 5: Accessibility and performance pass

**Files:** Create `tests/e2e/phase8-a11y.spec.ts`, `tests/e2e/phase8-perf.spec.ts`; fix whatever they find.

- [ ] axe (wcag2a, wcag2aa) on: site home, register, member sign-in/home/profile, trainer today, admin sign-in/dashboard/members — light and dark; no serious/critical violations. Keyboard: Tab reaches the sign-in button and it shows a visible focus ring.
- [ ] Perf: member sign-in and home under 4G throttling (1.6 Mbps down, 150 ms RTT, CPU ×4) — LCP < 2500 ms (PerformanceObserver), production build.

### Task 6: Security checklist and CI

**Files:** Create `scripts/check-bundle-secrets.mjs`, `.github/workflows/ci.yml`, `docs/SECURITY-CHECKLIST.md`; `package.json` script `check:secrets`.

- [ ] `check:secrets` fails if `.next/static` contains the stand-in service key, `service_role`-signed JWTs, `SUPABASE_SECRET_KEY`, `VAPID_PRIVATE_KEY` values, or `sb_secret_`. Prove it fails by planting a marker in a temp copy.
- [ ] CI: install, lint, typecheck, vitest, check:functions, db tests (Postgres service), build:e2e, check:secrets, Playwright.
- [ ] SECURITY-CHECKLIST.md: each §18 line → where it is enforced and which test proves it.
