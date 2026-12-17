# Phase 6 — Growth and operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the ten "coming soon" owner-portal pages with working pages (Leads, Retention, Announcements, Feedback & issues, Events, Daily checklists, Staff & roles, Expenses, Reports, Activity) and add the scheduled jobs (§8.3).

**Architecture:** One migration `20261209002400_growth_ops.sql` adds security-definer RPCs, each checking permission inside, plus the job functions. A second migration `20261209002500_cron.sql` schedules them with pg_cron when the extension exists. The pages are client components on `usePortalRpc`/`callRpc` and follow the existing portal pattern (`PageGate`, `PageHeader`, `BranchChips`, `Loaded`).

**Tech Stack:** Next 16, React 19, Tailwind 4, Supabase Postgres + pgTAP, Playwright.

**Spec:** `docs/BUILD-SPEC.md` §7.7, §7.8, §8.2, §8.3, §13, §14 flows 7–10 and 12, §15.

## Global Constraints
- Every new user-facing function goes in the lockdown whitelist (`20261209999900_lockdown.sql`). Job functions stay service-role only.
- `forbid()` → 42501, `bad_input(code)` → 22023, and every new error code gets copy in `lib/data/copy.ts`.
- Branch scope: page reads use `portal_scope(p_branch)`, and writes check `in_branch`/`has_perm_in_branch`.
- Permissions per page (nav): retention/feedback `members`, leads `leads`, announcements `announce`, events `events`, checklists and staff `staff`, expenses `expenses`, reports and activity `reports`. Sticker tokens are readable only by owner and manager.
- Money is kept in paise (int). Dates use the gym's day (`gym_today`).
- Closed days never count as absences (§8.3).

## Review Focus
1. Announcements to an audience: `fee_due` / `expiring` / `women` / `pt` / `staff`. Each audience must reach exactly that group, scoped to the branch when one is set, and members without an app account are skipped (reach counts people notified).
2. Re-running a job on the same day (cron retries) must not notify twice. `automation_sent` dedupes.
3. A lead converted twice, or a Joined lead whose member was deleted: Make member must not create duplicates. `create_member` with a lead that already has `member_id` → `already_member`.
4. A manager or front desk reading reports or expenses for a branch they are not in → empty or refused, never another branch's money.
5. A CSV export with commas, quotes or newlines in names/notes → valid CSV (quoted, doubled quotes).

---

### Task 1: Migration — growth and operations RPCs + jobs, pgTAP 024
**Files:** Create `supabase/migrations/20261209002400_growth_ops.sql`, `supabase/migrations/20261209002500_cron.sql`, `supabase/tests/024_growth_ops.sql`. Modify the lockdown whitelist and `scripts/db-test.sh` plan counts if needed.

**Produces (all return jsonb unless noted):**
- Leads: `portal_leads(p_branch uuid)` → `{rows:[{id,name,phone,source,goal,gender,age_band,preferred_time,pt_interest,temperature,stage,lost_reason,follow_up_on,assigned_to,assigned_name,member_id,notes,created_at,branch_id}], staff:[{id,name}]}`; `save_lead(p jsonb) → uuid`; `move_lead(p_id uuid, p_stage lead_stage, p_lost_reason text) → void`.
- Retention: `portal_retention(p_branch uuid)` → `{absent, expiring, grace, inactive: [{id,name,no,phone,trainer,trainer_id,days,ends_on,action}], automations, trainers}`; `set_automations(p jsonb) → void` (owner or `settings`); `assign_trainer(p_member uuid, p_trainer uuid) → void` (`members`; notifies the trainer).
- Announcements: `portal_announcements(p_branch uuid)` → `{rows:[{id,title,body,audience,branch,also_whatsapp,send_at,sent_at,reach}]}`; `save_announcement(p jsonb) → jsonb {id, sent, reach}` (send_at ≤ now sends at once); `cancel_announcement(p_id uuid)`; internal `send_announcement(a announcements) → int`; job `send_due_announcements(p_now timestamptz default now()) → int`.
- Feedback: `portal_feedback(p_branch uuid)` → `{issues:[…,assigned_name,member,reporter], ratings:[…], average, count, staff:[{id,name,role}]}`; `assign_issue(p_id uuid, p_staff uuid)`; `fix_issue(p_id uuid)`; `reply_rating(p_id uuid, p_text text)`.
- Events (owner): reuse `trainer_events`/`upsert_event`/`set_registration`; `upsert_event` gains `cover_path`; storage policy lets `events` holders write `branding/{gym}/events/*`.
- Checklists: `portal_checklists(p_branch uuid, p_day date)` → `{tasks:[{id,name,slot,branch_id,branch,assignee_role,assignee_staff,assignee,proof,active,sort,done:{by,at,photo_path,note}|null}], staff, can_stickers}`; `save_checklist_task(p jsonb) → uuid`; `delete_checklist_task(p_id uuid)` (sets inactive when it has history, otherwise deletes); `checklist_stickers(p_branch uuid)` → `[{id,name,branch,qr_token}]` (owner/manager only).
- Staff: `portal_staff()` → `{rows:[{id,name,role,phone,email,status,shift,pay_type,pay_amount_paise,pt_commission_pct,certifications,permissions,branch_ids,branches,has_account,last_sign_in,clients}]}` (`staff` perm; pay fields only for owner).
- Expenses: `portal_expenses(p_branch uuid, p_month date)` → `{rows, by_category:[{category,amount_paise}], total_paise, collected_paise, profit_paise}`; `save_expense(p jsonb) → uuid`; `delete_expense(p_id uuid)`.
- Reports: `report_collections|report_dues|report_attendance|report_leads|report_trainers(p_branch uuid, p_from date, p_to date)` → `{rows:[…], months:[{month,value}]}` (`reports`).
- Activity: `portal_activity(p_q text, p_action text, p_from date, p_to date, p_offset int)` → `{rows:[{id,at,actor,action,entity,details}], actions:[text], more:boolean}` (`reports`).
- Jobs (service role): `refresh_statuses(p_today date default null) → int`, `run_absence_nudges() → int`, `run_birthdays() → int`, `run_review_requests() → int`. Dedupe table `automation_sent(kind, member_id, on_day)` PK.

- [ ] Write 024 tests first (permissions refused per role, branch isolation, audience reach, dedupe on re-run, lead convert, sticker tokens owner-only), run, see failures.
- [ ] Write the migration; `bash scripts/db-test.sh` green.
- [ ] Commit.

### Task 2: Leads + Retention pages (flow 7)
**Files:** `app/admin/(app)/leads/page.tsx`, `app/admin/(app)/retention/page.tsx`, `components/portal/members/MemberForm.tsx` (optional `lead` prefill → `lead_id`), e2e `tests/e2e/phase6-leads.spec.ts`.
- [ ] e2e: add an enquiry → move New→Contacted→Trial→Joined → Make member (prefilled name/phone) with a plan → lands on Collect fee → collect → member exists, lead shows the member. Retention: automations switch persists; absent member is listed with a Call link.
- [ ] Implement; e2e green; commit.

### Task 3: Announcements + jobs (flows 10, 12)
**Files:** `app/admin/(app)/announcements/page.tsx`, e2e `tests/e2e/phase6-announce.spec.ts`, `scripts/run-job.sh` (local stand-in for pg_cron).
- [ ] e2e flow 12: schedule for tomorrow 07:00 → listed as Scheduled → move send_at back and run `send_due_announcements()` → member inbox shows it, reach shown. Flow 10: the membership ended 1 day ago → `refresh_statuses` → member inbox has the grace reminder; at day 8 sign-in shows the renew message; collect → sign in again with the same code works.
- [ ] Implement; e2e green; commit.

### Task 4: Feedback & issues + Events (flows 8, 9)
**Files:** `app/admin/(app)/feedback/page.tsx`, `app/admin/(app)/events/page.tsx`, `components/portal/events/*`, e2e `tests/e2e/phase6-feedback-events.spec.ts`.
- [ ] e2e flow 9: member reports → owner assigns to Manoj → Manoj sees it in /t/issues → owner marks fixed → member inbox "Fixed". Ratings reply is shown to the member. Flow 8: owner creates + publishes → member applies → owner marks paid + approved → member sees "You're in".
- [ ] Implement; commit.

### Task 5: Daily checklists + Staff & roles
**Files:** `app/admin/(app)/checklists/page.tsx`, `app/admin/(app)/checklists/stickers/page.tsx` (printable), `app/admin/(app)/staff/page.tsx`, `components/portal/staff/*`, e2e `tests/e2e/phase6-team.spec.ts`.
- [ ] e2e: add a task with QR proof → today's list shows it not done → sticker page shows a QR; staff table → add staff (phone + temp password) → edit shift → disable.
- [ ] Implement; commit.

### Task 6: Expenses + Reports + Activity
**Files:** `app/admin/(app)/expenses/page.tsx`, `app/admin/(app)/reports/page.tsx`, `app/admin/(app)/activity/page.tsx`, `lib/portal/csv.ts`, unit `tests/unit/csv.test.ts`, e2e `tests/e2e/phase6-business.spec.ts`.
- [ ] Unit: `toCsv(columns, rows)` quotes commas/quotes/newlines; leading `=+-@` is prefixed with `'` (formula injection).
- [ ] e2e: add an expense → totals and profit update; Reports Collections shows a row and Export CSV downloads a file with a header; Activity search finds "expense".
- [ ] Remove `soon` flags and the `[section]` placeholder route once nothing uses it; commit.

### Task 7: Gate, review, docs
- [ ] Full gate (lint, typecheck, unit, functions, db, e2e). Opus review on the phase range. Fix Critical/Important. DECISIONS "Phase 6" section. Commit. Update the user.
