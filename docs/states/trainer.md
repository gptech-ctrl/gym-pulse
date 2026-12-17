# Screen states — trainer / desk web app (`/t/`)

How each trainer page handles the 10 states, the ones that can't happen and why, and how to trigger each one for real.

**Preview any state (dev only):** add `?state=<name>` to a page URL. The names are `empty`, `loading`, `error`,
`offline`, `slow`, `no-results`, `permission-denied`, `session-expired`, `validation` and `success`; `?state=off`
clears it. The preview changes what the data layer answers (lib/states/preview.ts), so each page shows its real
handling.

**Shared behaviour on every `/t/` page that loads data** (through `Loaded`, components/portal/Page.tsx):

- **Loading:** a skeleton shaped like the page.
- **Slow:** after 3 s the skeleton shows the steps with a seconds counter, plus "Show saved copy" when this phone has one.
- **Error:** says what happened and how to fix it, with Retry and Reload.
- **Offline:** the saved copy stays on screen, with a banner saying what still works on that page.
- **Permission denied:** "Your account can't open this page", why, and a link home.
- **Session expired:** the shell saves what was typed, sends the person to sign-in, then brings them back to the same page with their typing restored.

Action errors always use `errorCopy`, never a bare "Something went wrong". A `signed_out` answer to an action does
nothing extra, because the shell handles it.

**Offline actions:**

- **Queued:** only checklist ticks, including photo and QR ticks. They wait on the phone ("Waiting to sync"), and the queue is sent when the connection comes back (components/trainer/outbox.ts).
- **Not queued:** every other action. Offline, it says why it isn't queued and what to do instead. What was typed stays in the form.

## Pages

### Today — `app/t/(app)/page.tsx` (CheckIn, Opening, Today, PtRequests)

| Built | How |
|---|---|
| Loading / slow | Today-shaped skeleton: header, 3 KPI tiles, two cards |
| Error, offline, permission, session | `Loaded`. Offline note: "Checklist ticks are saved on this phone…; calls and PT marks need a connection." |
| Empty | No branch to check in to (why, plus "Check again"). No tasks today (why, plus "See issues to fix"). No one to call (why, plus "Open members"). |
| Offline actions | Ticks are queued. Check-in, PT Done/Missed, "Called" and PT accept/decline are **not queued**: arrival time, sessions left and the member's answer must be right when tapped. The toast or banner says so, with Try again. |
| Form validation | Check-in stays disabled until a branch is picked, with a hint. The decline note is optional, with a hint; an error shows inside the dialog and the note is kept. |
| Success | Checked in · PT came / missed · called · request accepted / declined. Each says what happens next. |
| Can't happen | **No results:** there is no search on this page. |

### Checklist — `app/t/(app)/checklist/page.tsx` (TaskList, ReportIssue, SyncNote)

| Built | How |
|---|---|
| Loading / slow | Checklist-shaped skeleton (slot labels and task rows) |
| Offline | The saved list stays. Ticks are queued: "Saved on this phone. It will sync…", and SyncNote shows how many are waiting. |
| Empty | Not checked in (why, plus "Check in"). No tasks (why, plus "Back to today"). |
| Error | A wrong or old sticker or a failed tick shows ErrorState, with Try again where retrying can help, plus "scan again, or tick from the list". |
| Permission denied (camera) | QrScanner explains why the camera is needed before asking. If the camera is blocked or missing, it says how to allow it. The page offers the manual ways: the phone's own camera app (the sticker link ticks the task), or report a missing sticker. |
| Form validation | Report a problem: per-field error under "What is wrong?". |
| Success | `Ticked · <task>` / `Undone · <task>` / report sent, each with what happens next |
| Can't happen | **No results:** no search. |

### Members — `app/t/(app)/members/page.tsx`

| Built | How |
|---|---|
| Loading / slow | List-shaped skeleton |
| Empty | "No members here", with a reason for each filter and one next step ("Show all gym", or "Add a member" when allowed) |
| No results | "Nothing matches '…'".<br>• **Did you mean:** typo fixes from the names this person can see (`suggestFixes`).<br>• **Other searches:** "Search all gym", "Search by phone", "Show all members", and "Add as new member" (when allowed).<br>• **Tip:** what search covers. |
| Offline | The list stays. Searches need a connection. |
| Can't happen | **Form validation:** only a search box, and any text is valid. A one-letter search shows a hint instead.<br>**Success:** nothing is saved here.<br>**Offline actions:** this page only reads. |

### Member — `app/t/(app)/member/page.tsx`

| Built | How |
|---|---|
| Loading / slow | Detail-shaped skeleton |
| Empty | No member in the link (one next step: "Find a member"). No workout / diet yet ("Write one" when allowed). |
| Permission denied | A member this trainer may not see shows NoAccessState, with "Back to members". |
| Offline | The saved member stays. Call and WhatsApp still work. |
| Can't happen | **No results:** no search.<br>**Validation, success and offline actions:** the page only reads; each edit opens its own page. |

### Inbox — `app/t/(app)/inbox/page.tsx`

| Built | How |
|---|---|
| Loading / slow | List-shaped skeleton |
| Empty | "Nothing here yet": what will arrive here, plus "Back to today" |
| Error | Mark read now handles failure with an errorCopy toast and Try again. Before, it ignored the error. |
| Offline | The list stays. Read marks are **not queued**: they only clear the dot, which stays until you're online. |
| Success | "All marked read", plus what happens next |
| Can't happen | **No results:** no search.<br>**Form validation:** no form. |

### Issues — `app/t/(app)/issues/page.tsx`

| Built | How |
|---|---|
| Loading / slow | Card-shaped skeleton |
| Empty | "Nothing broken right now": where issues come from, plus "Back to today" |
| Offline | The list stays. "Mark fixed" is **not queued**, because the desk is told at that moment. |
| Error / success | errorCopy toast with Try again / "Marked fixed. The desk is told and it leaves your list." |
| Can't happen | **No results:** no search.<br>**Form validation:** reporting happens on Today / Checklist. |

### Events — `app/t/(app)/events/page.tsx`

| Built | How |
|---|---|
| Loading / slow | Card-shaped skeleton |
| Empty | Why, plus "+ New event" (only when allowed) |
| Form validation | Per-field errors under the name, start or end date, and fee, checked before sending and mapped from the server with `fieldOf`. A line under the fields says to fix the one marked in red. |
| Offline | The form keeps what was typed. Events, Mark paid and Approve are **not queued**: paid is money, and approve tells the member "You're in". |
| Success | Event saved (members can apply / stays a draft) · marked paid · approved |
| Can't happen | **No results:** no search. |

### Plans — `app/t/(app)/plans/page.tsx`

| Built | How |
|---|---|
| Loading / slow | Two list-shaped skeletons |
| Empty | No members assigned (why, plus "Open members"). No templates (what a template is, plus "Make the first one"). |
| Can't happen | **No results:** no search.<br>**Validation, success and offline actions:** this page only lists. |

### Plan builder — `app/t/(app)/plans/edit/page.tsx` (DaysEditor)

| Built | How |
|---|---|
| Loading / slow | Form-shaped skeleton |
| Empty | No member in the link, plus "Pick a member" |
| No results | An exercise not in the library offers close library names, or "tap Add to use it as your own exercise" |
| Form validation | Per-field errors: plan name; days (under "New day": at least one day, day or exercise name); calories (800–6000) |
| Offline | **Not queued**, because sending replaces the member's plan and tells them. The banner says so; the plan stays on the page. |
| Success | `Sent to <name>.` + "They see it in their app now and get a notification." |

### Template — `app/t/(app)/plans/template/page.tsx`

| Built | How |
|---|---|
| Loading / slow | Form-shaped skeleton |
| Empty | The template was deleted or isn't from this gym, plus "Make a new template" |
| Form validation | Per-field errors on the name and days |
| Offline | **Not queued**: templates are shared by every trainer, so a late save could undo someone else's edit |
| Success | Saved (every trainer can use it) / deleted (plans already sent from it stay with the members) |
| Can't happen | **No results** (page level): no search. The days editor has its own exercise no-results. |

### Profile — `app/t/(app)/profile/page.tsx` (TrainerProfile, PtHours)

| Built | How |
|---|---|
| Loading / slow | Profile-shaped skeleton. PT hours has its own skeleton. |
| Form validation | **Leave:** per-field errors under From, To and Cover; the end must be on or after the start; overlapping leave shows under From.<br>**PT hours:** the error sits under the To field of the bad row. |
| Offline | Profile, switches, leave and PT hours are **not queued**. Each says why (rota check, members book against the hours) and keeps the typing. A switch that failed flips back and says so. |
| Success | Saved (members see it on your card) · leave sent (owner decides; you'll be notified) · PT hours saved (members can book) |
| Can't happen | **Empty:** the profile always has the person's details; empty sub-lists say so inline.<br>**No results:** no search. |

### Codes — `app/t/(app)/codes/page.tsx` (request list is trainer code; MemberCodes and NewCode are portal code)

| Built | How |
|---|---|
| Loading / slow | Request-list skeleton |
| Empty requests | Why (members ask from the sign-in page), plus how to give a code yourself |
| Offline | **Not queued**: a code is a sign-in secret only the server can make, and requests must be verified by a call first. The banner says what to do instead. |
| Error / success | errorCopy toast with Try again. "Verified. Next: Generate code" · "Marked as sent. The member can now sign in" · "Request turned down". |
| Permission denied | NoAccess, plus "Back to today" |
| Can't happen | **Form validation:** no typed form in the trainer part. |

### Collect fee — `app/t/(app)/collect/page.tsx` (wrapper only; the form is portal code)

| Built here | How |
|---|---|
| Loading / slow | Form-shaped skeleton |
| Offline | **Not queued**: the receipt number and balance must come from the server at the moment of payment. The banner says to take it online or hand it to the desk. |
| Empty | No member picked: "Who is paying?", plus "Choose member" |
| Permission denied | NoAccess, plus "Back to today" |
| In the portal components | Member search no-results, per-field errors and the receipt (success) |

### Add member — `app/t/(app)/members/new/page.tsx` (wrapper only; MemberForm is portal code)

| Built here | How |
|---|---|
| Offline | **Not queued**: the phone number must be checked for duplicates and a member number assigned. The banner says what to do. |
| Permission denied | NoAccess, plus "Back to members" |
| Can't happen | **Empty / no results:** it's a form. |

### Receipt — `app/t/(app)/receipt/page.tsx`

Re-exports the portal ReceiptPage, so its states are built there.

**Can't happen:** empty / no results (one receipt), form validation (no form), and offline actions (it only reads).

### Choose — `app/t/(app)/choose/page.tsx` (shared auth ChooseContext)

**Can't happen:** no results / validation (a list of choices), success toast (a choice navigates), and offline actions (picking only saves on the phone).

**Gaps in the shared component** (not trainer-owned):

- No skeleton while branches load.
- No empty text if an account has no options.

### Offline — `app/t/(public)/offline/page.tsx`

The page *is* the offline state: what happened, that opened pages still work, and Try again.

**Can't happen:** every other state. It loads nothing and has no form, search or sign-in.

### Forgot / Reset password — `components/auth/ForgotPassword.tsx`, `ResetPassword.tsx`

| Built | How |
|---|---|
| Form validation | **Forgot:** the error goes under Email (missing / not an email / phone-only account).<br>**Reset:** errors go under New password (rules, same as the temporary password) and Repeat password (must match). |
| Error | Offline / too many tries / server: what to do. The typed values are kept (uncontrolled inputs). |
| Session expired | An expired or used reset link explains what happened and links to "Ask for a new link". |
| Success | **Forgot:** what happens next (open within 1 hour, check spam).<br>**Reset:** a "Password saved" toast, then straight into the app. |
| Can't happen | **Loading / slow / empty / no results:** nothing is loaded and there's no list.<br>**Permission:** public page.<br>**Offline queueing:** a password is never saved to send later. |

## How to trigger each state for real

| State | How |
|---|---|
| Loading / slow | DevTools → Network → throttle to "Slow 3G" and open any `/t/` page. After 3 s the steps and seconds appear, plus "Show saved copy" if you opened the page before. |
| Empty | **Members:** sign in as a trainer with no assigned members, filter "Assigned". **Plans:** same trainer. **Inbox:** a new staff account. **Issues:** when every issue is fixed. **Events:** no future events. **Today:** a role with no checklist tasks, e.g. a branch with none set on the owner portal's Checklists page. |
| Error | Stop the database (`supabase stop`) after a page has loaded, then tap Retry, or block `*.supabase.co` in DevTools → Network → Block request URL. |
| Offline | Open a page once, then DevTools → Network → Offline and reload. The saved copy shows with the banner. Tick a checklist task: it shows "Waiting to sync" and sends when you go back online. Try Send to member / Collect / Mark paid to see the not-queued explanations. |
| No results | **Members:** type a name that isn't there ("Aprana" offers "aparna"), or a phone with +91 / spaces. **Plan builder:** type an exercise that isn't in the library. |
| Permission denied | **Page:** sign in as a trainer with only the workouts permission and open `/t/collect/`, `/t/codes/` or `/t/members/new/`; or open `/t/member/?id=<another trainer's member>`. **Camera:** block the camera for the site, then tap "Scan sticker". |
| Session expired | Sign in, type into a form (e.g. a plan), then delete the `sb-gp-trainer` cookie in DevTools → Application → Cookies and press Send (or use `?state=session-expired`). Sign-in brings you back with the text restored. |
| Form validation | **Events:** save with no name, an end before the start, or fee "abc". **Plan:** send with no name or no days; diet calories 300. **Leave:** To before From, or dates overlapping an existing request. **PT hours:** a row with From after To. **Forgot:** a phone number. **Reset:** "12345678", or two different passwords. |
| Success | Any save above with valid input. The toast says what was done, then what happens next. |
