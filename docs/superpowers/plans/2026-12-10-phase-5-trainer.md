# Phase 5 — Trainer app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The trainer PWA at `/t/` (spec §12) for trainers and housekeeping: shift check-in + opening checklist, Today, Members + detail, Plans builder + templates + Send, Add member, Collect fee, Codes, Events, Inbox, Profile (shown to members, taking clients, leave), and the reduced housekeeping view.

**Architecture:** Trainer reads come from `trainer_*` security-definer RPCs that resolve the caller with `require_staff()` and check permissions per row (`can_see_member`, `has_perm_in_branch`). Writes reuse the portal RPCs where they exist (create_member, collect_payment, issue_member_code, code_request_handle, update_my_staff_profile, decide_approval) and add trainer RPCs for shifts, checklist ticks, calls, PT status, plans, events and leave. Portal components that the trainer app reuses (MemberForm, CollectForm, MemberCodes) take the app (`admin` | `trainer`) and base path from `PortalContext`, so the same code runs with the trainer's session. Checklist ticks go through the same outbox as the member app; photo proofs are uploaded to the `checklists` bucket (the local stand-in gains a minimal Storage endpoint).

**Tech Stack:** as Phase 4 (Next 16, React 19, Supabase stand-in, pgTAP, Playwright 393×852).

**Spec:** `docs/BUILD-SPEC.md` §5 (permissions), §10.8, §12, §14 flows 5, 6, 11, §15.

## Global Constraints
- Permission keys and defaults exactly as §5; enforce in RPC (real guard), UI hiding and route guards.
- trainer/housekeeping use `/t`; owners and managers may also open `/t`.
- Bottom nav: Today · Members · Plans · Events · Profile (trainer). Housekeeping: Today · Issues · Inbox · Profile (§10 table: "reduced: checklists, issues, inbox, profile").
- Header: theme toggle, inbox bell.
- Earnings: "Coming soon" card.
- Gym date from the server (`gym_today`). Phone layout 393×852; nav fixed.
- Checklist ticks work offline (outbox); photo proofs upload when back online (§10.8).

## Review Focus
1. A trainer without `members` sees only assigned members; never another branch's or gym's members, tasks, events or plans.
2. A checklist task with QR proof can't be ticked without the right sticker token; a photo task can't be ticked without a photo; a task assigned to someone else can't be ticked.
3. A tick made offline (with or without a photo) is saved once when back online, and the photo arrives.
4. Sending a plan to a member who isn't the trainer's (no `workouts`, or member not visible) is refused; templates stay in the gym.
5. Leave: dates in the past / to before from / cover trainer from another gym are refused; approval flags PT sessions in the range and notifies the cover trainer.

---

### Task 1: Data layer
**Files:** `supabase/migrations/20261209002200_trainer_app.sql`, lockdown whitelist, `supabase/seed.sql` (PT sessions today for Neethu, a workout template, Manoj on the washroom task), `supabase/tests/023_trainer_app.sql`.
**Produces:** `trainer_home()`, `start_shift(p_branch)`, `end_shift()`, `tick_task(p)`, `checklist_by_qr(p_token)`, `mark_called(p_member, p_called)`, `pt_mark(p_session, p_status)`, `trainer_members(p_filter, p_q)`, `trainer_member(p_member)`, `trainer_plans()`, `trainer_plan_for(p_member)`, `save_trainer_workout(p)`, `save_trainer_diet(p)`, `save_template(p)`, `trainer_events()`, `upsert_event(p)`, `set_registration(p_reg, p_paid, p_approved)`, `trainer_profile()`, `request_leave(p_from, p_to, p_reason, p_cover)`, `staff_inbox(p_category)`, `mark_staff_inbox_read(p_id)`, `staff_issues()`, `staff_report_issue(p_branch, p_area, p_text)`, `staff_fix_issue(p_id)`.
- [ ] pgTAP first: perms (Akhil sees assigned only; Manoj no members), QR/photo proof rules, assignment, idempotent client_id, send plan notifies "New plan from Neethu", leave validation + approval flags PT, events approve → "You're in".

### Task 2: Shell + shared portal components
TrainerShell (role nav, header, theme, bell), PortalContext `app`/`base`; Storage stand-in endpoint. e2e: nav per role, fixed nav.

### Task 3: Shift check-in + checklist (flow 11)
Check-in screen (branch pick if several), tasks with tick / QR link `/t/checklist/?qr=` / photo capture, "Something's broken? Report it", Start shift. e2e flow 11 (owner progress via SQL; Daily checklists page is Phase 6).

### Task 4: Today
KPIs, Add member / Collect buttons by permission, App code requests card, PT timeline (Done/Missed/Next), Members to call (Call, WhatsApp, called tick).

### Task 5: Members + detail
Filters My PT / Assigned / All gym / Needs attention; detail with health, goal, attendance, weight trend, plan; Edit workout / diet, Call, WhatsApp, Collect, Give/reset code by permission.

### Task 6: Plans builder + templates + Send (flow 6)
### Task 7: Add member, Collect fee, Codes (reused portal components, trainer receipt page)
### Task 8: Events, Inbox, Profile + leave (flow 5), Earnings coming soon
### Task 9: Housekeeping view, offline checklist sync, gate, review
