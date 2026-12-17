# Phase 1 — Database and Security Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** All BUILD-SPEC §7 tables, helpers, RLS on every table, storage policies, status view, core RPCs and seed, proven by pgTAP on Postgres 16.

**Architecture:** Standard Supabase migrations in `supabase/migrations/`. A test-only shim (`supabase/tests/shim/supabase_shim.sql`) recreates the parts of Supabase the migrations rely on (roles, `auth` schema + `auth.uid()/jwt()`, `storage` schema, `extensions` schema). `scripts/db-test.sh` builds a fresh DB (shim → migrations → seed) and runs `pg_prove`. Tests switch identity with `tests.as_member(...)`, `tests.as_staff(...)`, `tests.as_anon()`.

**Tech Stack:** Postgres 16, pgcrypto, pgTAP, pg_prove.

**Spec:** `docs/BUILD-SPEC.md` §6, §7, §8.2, §16, §18.

## Global Constraints
- uuid keys `gen_random_uuid()`, `timestamptz` moments, `date` days, `created_at timestamptz default now()`.
- Index every FK and `(gym_id, …)` lookups. RLS enabled on **every** `public` table.
- Helpers `security definer set search_path = ''`, fully qualified names; policies use `(select auth.uid())`.
- Money integer paise; "today" = `(now() at time zone g.timezone)::date`.
- Phone normalised to E.164 `+91XXXXXXXXXX` on write (`public.normalize_phone`).
- Codes hashed with `extensions.crypt(code, extensions.gen_salt('bf'))`; `member_codes` never selectable by any role.
- Writes that change money, codes, status or another person's data go through RPCs that check permission and call `log_activity`.
- `pg_cron` schedules created only `if exists (select from pg_extension where extname='pg_cron')`.

## Review Focus
- Member A reads member B's row/payments/check-ins/logs → zero rows (pgTAP).
- Trainer without `collect` reads payments → zero rows; with `collect` sees only own-branch payments (pgTAP).
- Staff of branch A sees nothing of branch B (members, payments, checkins, leads) (pgTAP).
- `member_codes` unreadable by member, staff, owner, anon (pgTAP) and RPC `issue_member_code` refused without `codes`.
- Disabled staff (`status='disabled'`) lose all access (pgTAP).
- Status rules order (frozen > inactive > in_grace > fee_due > expiring > active) with boundary days (pgTAP on `member_status_v`, Vitest on TS mirror `computeStatus`).

---

### Task 1: Shim + test runner
**Files:** `supabase/config.toml`, `supabase/tests/shim/supabase_shim.sql`, `supabase/tests/shim/test_helpers.sql`, `scripts/db-test.sh`, `package.json` script `test:db`.
**Produces:** `tests.as_anon()`, `tests.as_user(uid uuid)`, `tests.as_service()`, `tests.reset_role()`; `tests.staff_uid(name text)`, `tests.member_uid(member_no text)` lookups over seed.
- [ ] `pnpm test:db` with zero tests runs shim + empty migrations and exits 0.

### Task 2: Schema migrations (§7.1–7.9)
**Files:** `supabase/migrations/20261209000100_extensions_enums.sql` … `…000900_workouts.sql` (one per spec subsection), `supabase/tests/001_schema.sql`.
- [ ] pgTAP: `has_table` for every table in §7; `col_is_pk`; every public table has RLS enabled (query `pg_class.relrowsecurity` for all `relkind='r'` in public → none false); every FK column indexed (catalog query → zero unindexed).
- [ ] Add `client_id uuid unique` to `workout_logs`, `set_logs`, `meal_logs`, `water_logs`, `body_metrics`, `checklist_done` (outbox idempotency, §10.5).

### Task 3: Helpers + status (§7.10, §7.4 derived status)
**Files:** `…001000_helpers.sql`, `…001100_status.sql`, `lib/status.ts` (add `computeStatus`), `tests/unit/status.test.ts`, `supabase/tests/002_helpers_status.sql`.
**Produces (SQL):** `my_staff_id(g)`, `is_owner(g)`, `has_perm(g,p)`, `in_branch(b)`, `my_member_id()`, `my_gym_ids()`, `member_can_use_app(m)`, `next_number(g,k)`, `log_activity(g,action,entity,id,details)`, `normalize_phone(text)`, `gym_today(g)`, `is_closed_day(g,b,d)`, `member_status_at(member_id, day)`, view `member_status_v` (security invoker).
**Produces (TS):** `computeStatus(input: {today, endsOn|null, graceDays, balancePaise, frozen:{from,to}|null}): MemberStatus`.
- [ ] Shared table of cases (both test files): no membership→inactive; today=ends+grace→in_grace; ends+grace+1→inactive; ends=today−1→in_grace; balance>0 & 30 days left→fee_due; 7 days left→expiring; 8 days left→active; frozen within dates→frozen even if expired.
- [ ] `next_number` concurrent-safe (single `insert … on conflict do update … returning`); `normalize_phone('98470 00001')='+919847000001'`, `('+91 98470-00001')` same, `('12345')` raises.

### Task 4: RLS policies (§7.11) + storage (§7.12)
**Files:** `…001200_rls.sql`, `…001300_storage.sql`, `supabase/tests/003_rls_members.sql`, `004_rls_money.sql`, `005_rls_branches.sql`, `006_rls_misc.sql`.
- [ ] Review Focus tests above, plus: member can read own notifications only; leads invisible to trainer; expenses only with `expenses`; activity_log only with `reports`; anon reads nothing from any table (loop over all tables); health_notes column not readable by housekeeping (member rows invisible to housekeeping entirely).

### Task 5: Core RPCs (§8.2 money/codes/status subset)
**Files:** `…001400_rpc_core.sql`, `supabase/tests/007_rpc.sql`.
**Produces:** `get_gym_public(slug)`, `create_member(payload jsonb) → members`, `update_my_profile(payload jsonb)`, `issue_member_code(member_id) → text`, `reset_member_devices(member_id)`, `collect_payment(member_id, plan_id, addons uuid[], amount_paise int, method pay_method, reference text, received_on date, part_payment bool, offer_id uuid) → jsonb {receipt_no, membership_id, ends_on}`, `void_payment(payment_id, reason, pin text)`, `check_in_qr(branch_token) → jsonb {streak}`, `desk_check_in(member_id, branch_id)`, `request_freeze(from,to,reason)`, `request_renewal(plan_id)`, `decide_approval(id, approve, note)`, `notify(user_id, gym, app, category, title, body, link)`.
- [ ] Tests: anon can call `get_gym_public` and gets only branding keys; issue code returns 6 digits, stores bcrypt hash + last2, revokes old; trainer without `codes` → raises `forbidden`; collect_payment renews from day after current `ends_on`, or today if inactive; receipt numbers sequential `IT/26-27/000001`; part payment leaves `fee_due`; check-in twice same day → one row; check-in on Sunday (weekly off) raises `gym_closed`; check-in by inactive member raises `inactive`; freeze approve sets frozen and extends `ends_on` by frozen days; every RPC writes `activity_log`.

### Task 6: Seed + types
**Files:** `supabase/seed.sql`, `lib/supabase/types.ts`, `supabase/tests/008_seed.sql`.
- [ ] Seed per §16: gym, 3 branches, 4 holidays, 7 plans, 7 staff (auth users with password `GymPulse@2026` — local only), 10 named members covering all 6 statuses, ~300 generated, 6 leads, 2 events, 1 announcement, 2 issues, 2 ratings, December expenses, 8 checklist tasks, ~60 days check-ins/payments, ~80 exercises.
- [ ] pgTAP: Aparna R. `IT-1001` signs in with code `418203` (crypt matches); each status appears among the named 10; 300+ members.
- [ ] `pnpm test:db` all green; `pnpm typecheck` green.
