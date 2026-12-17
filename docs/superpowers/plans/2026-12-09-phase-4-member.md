# Phase 4 — Member app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The member PWA at `/m/`: first-time details + onboarding, Home with QR check-in, Workout (today + own plan), Diet (today + own plan), Progress, Lifts body map, My plan, Membership (renew, freeze, receipts), Events, Inbox, Feedback, Profile.

**Architecture:** Same pattern as the portal. Reads are `member_*` RPCs returning JSON (security invoker where RLS covers it, definer where a member reads gym data such as plans or events); writes are member RPCs that resolve the member from `auth.uid()` (never from an argument). Client pages use `useRpc('member', …)`, which already caches the last answer for offline. A `MemberShell` gives the fixed bottom nav and the header bell.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4, Postgres RPCs + pgTAP, Playwright (phone 393×852 + desktop), Vitest.

**Spec:** `docs/BUILD-SPEC.md` §11 (screens), §10.5 (offline), §14 flows 1–4 (member side), §15 (notifications), §17 Phase 4.

## Global Constraints
- The gym's date comes from the server (`gym_today`), never the device.
- New user-facing functions go in the lockdown whitelist (`20261209999900_lockdown.sql`).
- A member RPC never takes a member id: it uses `my_member_id()` / `auth.uid()`.
- Copy: plain English, sentence case; i18n keys for member strings (`lib/i18n/en.ts`), English only.
- Bottom nav fixed: Home · Workout · Diet · Progress · Profile; content padded by `--nav-h` + safe area.
- Money is integer paise; dates `YYYY-MM-DD`.

## Review Focus
1. A member passes another member's id/receipt number anywhere (receipt, plan, event): they get nothing.
2. Logging a workout set offline, then coming back online: the set is saved once (client_id), never twice.
3. Check-in at a closed day, a branch of another gym, an inactive membership, or twice in a day: clear message, one check-in row.
4. Bottom nav stays fixed while a long Workout page scrolls on a 393×852 phone.
5. Home/Workout/Diet opened offline after one load show the last data with an offline note, never a blank page.

---

### Task 1: Member data layer (SQL)
**Files:** Create `supabase/migrations/20261209002000_member_app.sql`, `supabase/tests/021_member_app.sql`; Modify lockdown whitelist.
**Produces:**
- `member_home() → {today, closed_note, name, first_name, streak, week[7]{day,done,closed}, checked_in, membership{plan,ends_on,days_left,status,can_renew}, workout{plan_id,day_id,day_name,exercises,done}|null, diet{meals_total,meals_done,water}, announcement|null, event|null, unread}`
- `member_membership() → {card{no,name,plan,starts_on,ends_on,status,branch}, balance_paise, payments[{receipt_no,received_on,amount_paise,method,voided}], requests[{kind,status,payload,created_at,decision_note}], plans[{id,name,price_paise,duration_months}], max_freeze_days, today}`
- `member_plan() → {workout{id,name,author,by,updated_at,days[{id,name,items[...]}]}|null, diet{...}|null}`
- `member_workout(p_day date) → {today, plan{...}|null (trainer plan if any), own{...}|null, log{id,day_id,finished_at,sets[]}|null, last{exercise_name: [{set_no,reps,weight_kg}]}}`
- `save_sets(p jsonb)` → upsert workout_log for (member, day, day_id) + set_logs by client_id (idempotent) → `{log_id}`; `finish_workout(p_log uuid) → {volume_kg, sets, prs[{exercise, weight_kg}]}`
- `save_own_workout(p jsonb)` replaces the member's own workout plan days/items → `{plan_id}`; `exercise_library(p_q text) → [{id,name,muscles}]`
- `member_diet(p_day date) → {today, plan{meals{meal: items[]}}|null, own|null, ticks{meal:bool}, water}`; `tick_meal(p_day,p_meal,p_done)`; `set_water(p_day,p_glasses)`; `save_own_diet(p jsonb)`
- `log_body(p_day,p_weight,p_waist)`; `member_progress() → {weights[{day,kg}], waist[], calendar{month days{day,in,closed}}, streak, best_month{month,visits}}`; `member_lifts(p_exercise text) → {muscles{muscle: sets_7d}, prs[{exercise,weight_kg,day}], series[{day,weight_kg}], exercises[]}`
- `member_inbox(p_category text) → [{id,category,title,body,link,created_at,read}]`; `mark_inbox_read(p_id uuid default null)` (null = all)
- `member_events() → {events[{id,name,kind,starts_on,fee_paise,categories,description,registration{category,paid,approved}|null}], leaderboard[{name,visits}]}`; `apply_event(p_event,p_category)`
- `member_feedback() → {issues[{id,area,text,status,created_at}], ratings[...]}`; `report_issue(p_area,p_text)`; `rate_gym(p_stars,p_text)`
- `member_profile() → {...member fields, trainer, notify, language, theme, devices[{id,label,last_seen,this?}]}`; `update_my_profile` extended (height, goal, health_notes, notify, language, theme, level, preferred_time, days_per_week, gender, weight); `finish_onboarding(p jsonb)` sets fields + `onboarded_at`; `sign_out_my_device(p_device uuid)`
- [ ] Write 021 tests (each RPC's shape; another member's data never returned; save_sets twice with same client_id → one row; finish_workout PRs; tick/water bounds; apply twice → one registration; issue notifies desk; onboarding clears first_time)
- [ ] Run → FAIL; implement; run → PASS; full db suite green; commit.

### Task 2: Member shell, i18n, first-time screens, check-in page
**Files:** `components/member/{MemberShell,MemberContext,BottomNav,Header}.tsx`, `lib/i18n/{en,index}.ts`, `app/m/(app)/layout.tsx`, `app/m/(app)/welcome/page.tsx` (details "Is this right?" + 10-step onboarding), `app/m/(app)/checkin/page.tsx` (`?t=` → check_in_qr → success with streak / error copy), e2e `phase4-shell.spec.ts`.
- [ ] e2e: first sign-in → "Is this right?" → onboarding → Home; returning member lands on Home; bottom nav fixed while scrolling (phone); `/m/checkin/?t=<branch token>` → "You're checked in" + streak; second scan → "Already checked in today"; bad token → message.
- [ ] Implement; pass; commit.

### Task 3: Home + Membership + My plan
**Files:** `app/m/(app)/page.tsx`, `membership/page.tsx`, `plan/page.tsx`, `components/member/home/*`; e2e `phase4-home.spec.ts`.
- [ ] e2e: Home shows "Hi, Aparna", streak, membership days left, check-in card; Membership card + payment history + receipt opens; Renew → request shows "Waiting for the desk"; Going away? freeze request shows; My plan shows trainer plan with "From …".
- [ ] Implement; pass; commit.

### Task 4: Workout (today + own plan)
**Files:** `app/m/(app)/workout/page.tsx`, `components/member/workout/*`, `lib/member/workout.ts` (volume, PR, ±2.5 kg helpers, outbox key), unit tests; e2e `phase4-workout.spec.ts`.
- [ ] Unit: `volume(sets)`, `bump(kg, ±2.5)` never < 0; e2e: tick sets, ±2.5 kg, Finish → summary with volume; own plan: add day, add exercise from library, sets ±, delete; reload keeps it.
- [ ] Implement; pass; commit.

### Task 5: Diet (today + own plan)
**Files:** `app/m/(app)/diet/page.tsx`, `components/member/diet/*`; e2e `phase4-diet.spec.ts`.
- [ ] e2e: tick breakfast, water + / −; own plan add/remove food; reload keeps ticks.
- [ ] Implement; pass; commit.

### Task 6: Progress + Lifts
**Files:** `app/m/(app)/progress/page.tsx`, `lifts/page.tsx`, `components/member/BodyMap.tsx`, `components/ui/Charts.tsx` (Line); e2e `phase4-progress.spec.ts`.
- [ ] e2e: add today's weight → appears in chart list; calendar shades closed days; Lifts body map marks muscles trained in last 7 days; PR list.
- [ ] Implement; pass; commit.

### Task 7: Inbox, Events, Feedback
**Files:** `app/m/(app)/{inbox,events,feedback}/page.tsx`; e2e `phase4-social.spec.ts`.
- [ ] e2e: inbox filter chips + mark all read clears the bell count; apply to an event with a category → "Applied · waiting"; report an issue → listed as Open, desk notified; rate 5 stars.
- [ ] Implement; pass; commit.

### Task 8: Profile
**Files:** `app/m/(app)/profile/page.tsx`, `components/member/profile/*`; e2e `phase4-profile.spec.ts`.
- [ ] e2e: edit name/emergency contact → saved; notify switches persist; theme Dark applies; devices list shows this phone; sign out → sign-in page.
- [ ] Implement; pass; commit.

### Task 9: Offline + phase gate
- [ ] e2e: after one load, offline Home/Workout/Diet show last data + offline note (phone); a set ticked offline is saved once when back online.
- [ ] Full gate: lint, typecheck, unit, deno, db, e2e; review package; fresh reviewer; one fix pass; DECISIONS; update.
