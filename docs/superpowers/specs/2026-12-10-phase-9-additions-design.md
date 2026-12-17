# Phase 9: Additions after the first build (design)

Status: approved by the product owner on 2026-12-10.

## Why

After Phases 0–8 shipped, the product owner answered the spec's open questions (§20) and added one feature:

- GymPulse is sold to gyms directly as SaaS. There is **no free trial**.
- **Personal training (PT) booking is in this release.**
- **GST on receipts is in this release**, and each gym's owner decides whether to use it.
- **Member and trainer ID numbers**, configurable per branch (`docs/ID-NUMBERS.md`, the add-on to BUILD-SPEC).
- Malayalam stays for later. The domain stays `gympulse.app` with a subdomain per gym. Member data is never deleted automatically; the owner exports or deletes it on request (already built).

Success: an owner can run a GST-registered gym, keep their old member numbers, and let members book PT sessions. All of this works without anyone at GymPulse touching the database, except to turn a gym on or off.

## Goals

1. Remove the trial. A gym is pending (just signed up), active or paused, and only GymPulse moves it between these.
2. Build ID numbers exactly as `docs/ID-NUMBERS.md` says. Where it and BUILD-SPEC disagree, it wins.
3. PT booking both ways: members pick from a trainer's free slots (confirmed straight away), or request another time (the trainer accepts or declines).
4. GST that the owner can turn on, with prices either including GST or with GST added on top, set per gym.

## Non-goals

- Taking payment in the app, from gyms or from members.
- A GymPulse admin dashboard. Turning gyms on and off is a command for GymPulse staff (see Approaches).
- IGST or interstate supplies. A gym's services are supplied where the gym is, so receipts use CGST + SGST only.
- Group classes and class timetables.
- Malayalam.

## Anti-goals (a failure even if it works)

- Old receipts change when the GST settings change. Each payment keeps its tax figures as they were on the day.
- An ID number changes after it was given, or gets reused.
- Two members book the same trainer slot.
- A member books more PT sessions than they have paid for.

## Approaches considered

**Turning gyms on and off without a trial:**
- **A. A command-line script for GymPulse staff (picked).** `pnpm gym:status <slug> active|paused`, run with the service key. It's small and fits a sales-led business with a handful of gyms. A web admin can come later.
- B. A web admin screen for GymPulse staff: a second login type, its own RLS role and its own pages. This is more to build and secure than the current need justifies.

**PT slots:**
- **A. Weekly hours per trainer, with slots worked out on the fly (picked).** The trainer sets day, start, end and slot length per branch. Free slots = hours minus booked sessions minus approved leave. There's no slots table to keep in step. Double booking is stopped by a unique index on (trainer, start time) for live sessions.
- B. Pre-generated slot rows: easier to query, but they have to be regenerated whenever hours or leave change.

**GST amounts:**
- **A. Work out the tax at payment time and store it on the payment (picked).** Receipts and reports read the stored figures.
- B. Work it out when the receipt is shown. Old receipts would change when the settings do, which is ruled out.

## The design

### 1. No trial

- **Sign-up stays public, and GymPulse activates the gym after the sale (owner's decision).**
  - `register-gym` creates the gym with a new status, `pending`. `trial_ends_at` is no longer set.
  - While a gym is `pending`, the owner can sign in and set things up: branches, plans, staff, ID formats, GST. A banner says "Waiting for activation. We'll contact you, or write to support@gympulse.app."
  - While a gym is `pending`, members and trainers can't sign in. They get "This gym isn't open on GymPulse yet."
  - `pnpm gym:status <slug> active` switches the gym on.
  - The `gyms.status` check gains `pending`. `gym_access()` returns `pending`, `active` or `paused`.
- `gym_access()` returns `paused` only when `status = 'paused'`. Existing `trial` gyms are migrated to `active`. The `trial` status value is no longer used; the check constraint keeps it, so old rows don't break.
- Removed: the trial banner on the dashboard, `trial_days_left` in `get_gym_public` and `my_app_session`, and the "14-day free trial" wording on the site, the register page, the terms and DECISIONS.
- The billing page (shown to the owner when the gym is paused) says: "Your GymPulse account is paused. Contact us to continue: support@gympulse.app."
- New script `scripts/gym-status.ts`, run as `pnpm gym:status <slug> active|paused`. It uses a service-only RPC `set_gym_status(slug, status)`, which writes to the activity log. It is documented in DEPLOY.md.

### 2. ID numbers

Build everything in `docs/ID-NUMBERS.md` §1–§7. It was planned for Phases 1, 3 and 5 but arrives now, so:

**Existing data:**
- Every member keeps their current `member_no` (e.g. IT-1001).
- Each branch gets a code: the seed's three branches get KDV, EDP and KKN, matching their areas.
- Each branch gets the default formats. `next_seq` starts above the highest existing number, so a new number never clashes with an old one. If one did, `generate_id` would skip it (§3 step 3).
- Existing trainers get `home_branch_id` = their first assigned branch, then a trainer ID from that branch's format.

**Changes to existing code:**
- `create_member` stops building `prefix-next_number`; the insert trigger fills `member_no` instead.
- `register-gym` asks for a branch code. It's filled in from the city's first three letters and the owner can change it.
- `gyms.member_no_prefix` stays, because receipt numbers use it.

**Screens:**
- Branch form: a code field and an "ID numbers" section. **The owner sets and changes each branch's code** (2–5 capital letters, unique in the gym, checked in the form and in the RPC). The seeded or derived codes are only starting values. Changing a code affects only IDs given afterwards; IDs already given keep the old code.
- Settings → ID numbers: a table of each branch × (Member, Trainer).
- Staff form: a Home branch field, required for trainers.
- Show and search IDs everywhere §5 lists.

**Hand-editing an ID:** the owner PIN is asked for when the gym's "PIN for sensitive actions" setting is on. That setting already exists from Phase 3.

### 3. PT booking

**Balance:**
- A member's PT balance = `pt_sessions_total − pt_sessions_used` on their current membership, minus sessions already booked (`scheduled`).
- Booking is refused at 0, with "No PT sessions left. Ask at the desk to add a PT pack."
- A PT pack is an existing plan with `sessions > 0`.

**Which trainer:**
- The member's assigned trainer.
- If they have none, any trainer at their branch with "Taking clients" on. That switch exists from Phase 5.

**Trainer availability (trainer app, Profile → PT hours):**
- Weekly rows of: branch, day, start, end and slot length (30, 45 or 60 minutes).
- Approved leave blocks those days.
- New table `trainer_hours (gym_id, trainer_id, branch_id, weekday, starts, ends, slot_minutes)`.

**Pick a slot (member app, new PT screen reached from Home):**
- Free slots for the next 14 days, by day, in gym time.
- Slots that start within the booking cut-off (default 2 hours) aren't shown.
- Tapping a slot gives "Book Tue 6:00 am with Neethu?" and then Confirmed.
- This creates `pt_sessions` (status `scheduled`, `source='slot'`).
- A partial unique index on `(trainer_id, starts_at) where status in ('scheduled','requested')` stops double booking. Whoever loses the race gets "That slot was just taken."

**Request another time:**
- The member picks a day and time, plus an optional note.
- This creates `pt_sessions` with status `requested`. The trainer is notified.
- The trainer accepts (it becomes `scheduled`, if still free) or declines with a note. The member is notified either way.
- An unanswered request lapses when its start time passes.
- `status` gains `requested` and `declined`.

**Cancelling:**
- The member can cancel up to the cut-off (gym setting `pt_cancel_hours`, default 2) and the session comes back. After the cut-off, the cancel button is gone and they're told to call the gym.
- The trainer can cancel any time; the session comes back and the member is notified.
- The owner sees and can cancel any session.
- No-show: the trainer marks it `missed`, and it counts as used. Done and missed sessions both count, as today.

**Lists:**
- The member sees Upcoming and Past sessions with their balance.
- The trainer's Today timeline already lists sessions. It gains a "Requests" card (accept/decline) and shows booked sessions.
- In the portal, the member panel shows PT balance and upcoming sessions.

**Notifications:**
- In-app plus push, using the existing system: booked, requested, accepted, declined, cancelled.
- No reminders before a session in this phase.

### 4. GST

**Settings → Tax (owner only):**
- GST on/off.
- GSTIN: 15 characters in the standard pattern (2-digit state code, PAN, entity number, `Z`, check character). The check character is validated.
- Legal name and address for the invoice.
- Rate, default 18%.
- SAC code, default 999723.
- "Plan prices include GST" yes/no.
- Saved to `gyms` (`gst_enabled`, `gstin`, `gst_legal_name`, `gst_address`, `gst_rate_bp` in basis points, `gst_sac`, `gst_inclusive`), with an activity log entry. Turning GST on requires a valid GSTIN.

**At fee collection:**
- With GST on and prices including GST, the amount stays as it is and the tax is split out of it.
- With GST added on top, the form shows "Plan ₹1,800 + GST 18% ₹324 = ₹2,124" and collects the total.
- Splitting the tax, all in paise:
  - **Inclusive:** taxable = round(amount × 10000 / (10000 + rate)). Tax = amount − taxable. CGST = floor(tax / 2). SGST = tax − CGST.
  - **On top:** tax = round(price × rate / 10000), split the same way.
  - Rounding is half-up.
- Each payment stores `taxable_paise`, `cgst_paise`, `sgst_paise`, `gst_rate_bp`, `gstin` and `sac`, a snapshot of that day's settings. Payments with GST off store nulls.
- Discounts reduce the price before tax.
- Refunds and voids reverse the stored figures.

**Receipt:**
- With GST: the title becomes "Tax invoice". It adds the gym GSTIN, the legal name, SAC, a taxable value line, CGST x% and SGST x% lines, and the total.
- Without GST: unchanged.
- The WhatsApp or text receipt (`receiptText`) gets the same lines.
- Receipt numbers keep the existing per-financial-year sequence.

**Reports:** a new "GST summary" report: taxable value, CGST, SGST and total by month, with CSV.

## Builder's calls (made by the designer after the builder check; the owner can overrule)

1. **PT balance.**
   - `pt_sessions` gains `membership_id`. At booking, it's set to the membership that covers the session's date.
   - The session must fall inside that membership's dates, and the member must not be frozen, expired or in grace on that date.
   - `pt_sessions_used` becomes a stored counter. A trigger adds 1 when a session becomes `done` or `missed`, and takes 1 off if it's changed back.
   - Balance = total − used − scheduled on that membership.
   - Unused sessions don't carry over to a renewal. The owner can add sessions by hand from the member panel (logged).
   - The hard-coded `includes_pt → 12` stays as it is.
2. **GST is on the bill, not the payment.**
   - Each membership stores the gym's GST settings at the moment it's created (`gst_rate_bp`, `gst_inclusive`, `gstin`, `sac`, or nulls when GST is off).
   - With GST added on top, the membership price is stored with GST included, so balances and "Fee due" work as they do now.
   - Every payment on a membership is then split as GST-inclusive at that membership's rate. Part payments split the same way.
   - A membership created while GST was off carries no tax, even if it's paid later.
   - A previous balance carried forward was taxed on its own bill, so it isn't taxed again.
   - Add-ons and PT packs are taxed at the bill's rate.
3. **No refunds or credit notes in this phase.**
   - A voided payment keeps its stored tax figures. In the GST summary it shows as a negative line in the month it was voided, so a month that's already been filed never changes.
4. **ID numbers for gyms other than the seed.**
   - No real gym exists yet, so this covers new gyms and the seed only.
   - A branch code is the first three letters of its area (or name), in capitals. A clash within the gym adds a digit (KDV, KDV2).
   - The seed's existing members keep their IT-xxxx numbers. New members get the default `{BR}-{SEQ:4}`, starting at 1 per branch, as the add-on says.
5. **Leave and hours.**
   - Approved leave keeps today's behaviour: sessions on those days are flagged for the owner to reassign or cancel, and those days show no free slots. Members whose sessions are flagged are notified "Your trainer is on leave that day; the gym will confirm your session".
   - Changing hours never touches existing bookings.
6. **Which trainer and branch.**
   - Slots are only at the member's own branch.
   - The member books their assigned trainer.
   - If they have no assigned trainer, or that trainer has "Taking clients" off or no hours at that branch, the member picks from the branch's trainers who are taking clients and have hours.
   - "Request another time" uses the same trainer choice.

## Constraints

- Everything in BUILD-SPEC's Global Constraints still holds: RLS on every table, `security definer set search_path = ''` RPCs, money in paise, dates in gym time, the lockdown whitelist, health notes never in notifications, and sensitive actions logged.
- New migrations sort before `20261209999900_lockdown.sql`, and new RPCs are added to its whitelist.
- Copy stays plain, in sentence case.
- Every existing test keeps passing. The ID-numbers tests in `docs/ID-NUMBERS.md` §7 must pass.

## Left to the builder

- Exact screen layouts, following the prototype's patterns (Settings sections, sheet forms, list cards).
- File and RPC names beyond those named here.
- How free slots are computed: SQL function vs. client. The double-booking guard must stay in the database.
- Test split across pgTAP, unit and Playwright, following existing practice.

## After building

The full Excel test report (every case in every suite) is produced once all of this is done.
