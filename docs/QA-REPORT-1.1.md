# Update 1.1: senior QA report

**Scope.** Everything Update 1.1 added or changed: the HQ console, gym status, plans and limits, billing jobs,
audit, the Reports page, the gym-app changes and the Flutter "App paused" screen.

**How it was tested.**
- **Independent review.** A separate reviewer read the whole branch with no stake in the code. It ran the test
  suites and checked suspected bugs directly in a throwaway copy of the database.
- **Hands-on sweep.** Every page was opened as the gym admin, a trainer and a member, with the gym in each status
  (active, trial, overdue, read-only, disabled), on a phone-sized screen and a desktop screen. Each page was
  checked for crashes, console errors, error banners and broken text, and the status screens were looked at by eye.
- **Automated suites.** Every suite listed under "State after the fixes" was run.

Each bug fixed has a test that failed before the fix and passes after it. The database tests are in
`supabase/tests/048_qa_fixes.sql` and the unit tests in `tests/unit/`.

## Fixed

| # | Severity | Issue | Steps to reproduce | Fix | Test |
|---|---|---|---|---|---|
| QA-1 | Critical | **Support view could upload and delete the gym's files.** Logos, receipts and checklist photos were affected. A read-only gym could also still change its logo and receipts. | HQ support admin → View as support → upload or delete under `receipts/<gym>/`. | File rules now match the table rules: no writes from a support view, the gym admin's files are locked while read-only, everything is locked while disabled. Reads are unchanged. | 048: QA-1 block (9 checks, including that uploads by allowed staff still work) |
| QA-2 | Critical | **A payment that paid no invoice still pushed "paid till" a full year ahead.** Two cases: a part payment, or the same cash entry recorded twice. HQ had no way to undo it. | Gym has an open ₹49,990 invoice → record ₹100 cash → paid-till jumps a year. Record the same cash entry again after paying → another year. | Paid-till moves only for invoices actually paid, or a cycle paid ahead (nothing open and at least the plan price). A repeat entry with no reference (same amount, method and day) is refused. | 048: QA-2 block; `lib/hq/copy.ts` message |
| QA-3 | Important | **Read-only gyms blocked members and trainers.** Members and trainers are meant to keep working. A trainer marking PT "done" failed. A member's first sign-in failed (the sign-in service returned a server error). Invited staff couldn't become active, and a temporary-password reset failed halfway. | Gym read-only → trainer marks a PT session done; or a member with a fresh code signs in for the first time. | The write guard now allows exactly these side effects: the PT count, linking a member's account, invited → active, temporary-password flags. Every other change to those records is still refused. | 048: QA-3 block (7 checks) |
| QA-4 | Important | **Editing a plan changed limits and features for gyms already on it, at once.** The documents say new limits apply at each gym's next renewal. | HQ edits Pro: max members 50, leads off → Iron Temple (311 members) can't add members, and every lead update fails. | Each subscription keeps its plan's limits and features (`plan_terms`). They are refreshed when HQ changes that gym's plan or at renewal. | 048: QA-4 block |
| QA-5 | Important | **Automatic payment reminders could never fire.** Invoices were raised on their due date, so "7, 3 and 1 days before" never matched. | Renewal 7 days out → job raises nothing, reminder job sends nothing. | Renewal invoices are raised 7 days before they're due. | 048: QA-5 block |
| QA-6 | Important | **HQ → Settings "Allow sign-ups" and "Trial length" did nothing.** | Sign-ups off → a gym can still self-register. Trial 21 days → new gyms still get the plan's 14. | Self-registration is refused with a clear message when sign-ups are off. Self-registered gyms get HQ's trial length. | 048: QA-6 block; `tests/unit/register-gym.test.ts` (signups_closed) |
| QA-7 | Important | **Attendance → Monthly with one branch selected: the Check-ins tile didn't match the chart.** The tile counted a member's visits at any branch; the chart counted visits at the selected branch. | A Ladies member checks in at Fitness → Ladies tile 389 vs chart 388. | A visit counts at the branch visited, in the tile, the chart and the rows. | 048: QA-7 |

The browser suite caught a regression from the QA-1 fix: event cover uploads stopped working, because an upload reads the new file back and the split rules had no read rule for the branding bucket. Fixed, with a test (048, first block).

Found earlier in this update and already fixed, each with a test:
- **Report columns came out in the wrong order** in CSV, Excel and emails (`report-columns.test.ts`).
- **Changing a report's period kept showing the old numbers** under the new period's name (`fresh-only.test.ts`, `u11-reports`).
- **The scheduled report email function would have been rejected** by Supabase with the new secret keys (`functions-config.test.ts`).

## Not changed (decisions, with the cost if wrong)

- **Read-only portal buttons stay clickable.** For example "Add member" and "Collect fee". The banner says changes
  aren't saved; a save is refused with that message and what was typed is kept. Cost: a gym admin may fill in a form
  before seeing it refused.
- **"App paused" before sign-in can lag a disable by up to 5 minutes.** The gym's public details are cached that
  long. Signed-in sessions check live.

## Minor, left for later

- **M1.** A support view could reset a member's devices if a permission check let it through. The probe was refused,
  so this is plausible only. Tables still unguarded: activity log, member devices, notifications, push queue,
  exercises, set logs, counters.
- **M2.** Plan limits can be exceeded by two adds at the same instant (no lock). "Forgotten" members still count
  toward the member limit.
- **M3.** After a downgrade with leads off, adding a member from an old lead fails.
- **M5.** If two invoice jobs ran at the same moment, the second would stop with an error. No duplicate invoices.
- **M6.** Anyone who knows a gym's web address can see from its public details that it is overdue or read-only.
- **M7.** Smaller items:
  - Existing gyms' first renewal overlaps their paid year by one day.
  - The HQ six-month revenue chart uses today's plans for every month.
  - A badly shaped plan "features" value gets a raw error.
  - Scheduled report emails don't keep the branch filter.
  - A failed weekly or monthly report email isn't retried.
  - One feature message reads "aren't" for "isn't".
  - The HQ admin list's "two-step" column really means "has signed in".
- Fixed by QA-3: a temporary password set while the gym was read-only failed halfway (M4).

## State after the fixes

- Database tests: 974 passed.
- Unit tests: 412 passed.
- Type checks and lint: clean.
- Flutter: 107 tests passed.
- Browser (Playwright, phone and desktop) and static site: see the commit for this report.
