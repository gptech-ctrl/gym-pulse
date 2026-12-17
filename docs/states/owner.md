# Screen states — owner portal (`/admin/`) and gym sign-up

How each owner-portal page handles the 10 states, which states can't happen there and why, and how to trigger each one for real.

**Preview any state (dev only):** add `?state=<name>` to a page URL. The names are `empty`, `loading`, `error`,
`offline`, `slow`, `no-results`, `permission-denied`, `session-expired`, `validation` and `success`. `?state=off`
clears it. The preview changes what the data layer answers (lib/states/preview.ts), so each page shows how it really
handles the state.

**What every `/admin/` page that loads data gets from `Loaded`** (components/portal/Page.tsx):

- **Loading:** a skeleton shaped like the real page (helpers in components/portal/states.tsx: `TableSkeleton`, `StatsSkeleton`, `CardsSkeleton`, `FormSkeleton`, `ListSkeleton`).
- **Slow:** after 3 s the skeleton shows a seconds counter, plus "Show saved copy" when this browser has one.
- **Error:** what happened and how to fix it (`explainLoad`), with Retry and Reload.
- **Offline:** the saved copy stays on screen. A banner says when it was saved and what still works on that page (`offlineNote`).
- **Permission denied:** handled by `Loaded` and `PageGate`. A way back home is given with `home="/admin/"`.
- **Session expired:** the shell saves what was typed, goes to sign-in, then returns to the same page with the typing restored.

**Rules for actions:**

- **Action errors** use `portalActionError(code, what)`, which falls back to `errorCopy`. Nothing ever says a bare "Something went wrong".
- **`signed_out`** on an action does nothing extra, because the shell handles it.
- **Offline actions are never queued in the owner portal.** Money, members, staff, codes and settings must be checked by the server when they happen (receipt numbers, balances, who is allowed, codes that are shown once). Offline, the message says exactly that and asks the user to reconnect. What was typed stays in the form.
- **Success** toasts use `doneText(done, next)`: what happened, then what happens next.
- **Forms** show errors under the field that's wrong, with how to fix it. They use `useFieldErrors`, and server codes are placed with `fieldOf` or a page-specific map. Typing in a field clears its error. Typed values are never cleared on an error.
- **Searches** use `NoResults`, so a search never dead-ends. It offers:
  - "Did you mean" suggestions from member names already seen, via `suggestFixes`
  - all branches
  - clear the search or filters
  - add a new member
  - a tip to search by member number or phone

## Pages

| Page | States built | Can't happen, and why |
|---|---|---|
| **Dashboard** `app/admin/(app)/page.tsx` | Stats-shaped skeleton. Offline note: collecting and adding need a connection. Each card's empty state explains why and links one next step (Approvals, Add daily tasks, Collect a fee). | **No results:** no search. **Validation:** no form. |
| **Approvals** `approvals/` | Cards skeleton. An empty state per tab ("Show all requests" or "Back to the dashboard"). Approve and reject toasts say what the member sees next. Offline: "A decision isn't saved for later…". | **No results:** the tabs are filters, and an empty tab offers the other tab. **Validation:** no typed input. |
| **Activity** `activity/` | List skeleton. `NoResults` when filters are on: typo fixes from known names, plus "All actions", "Any date" and "Clear all filters". Otherwise "No activity yet" with a link to Collect. | **Offline queueing / success / validation:** the page only reads. |
| **Members** `members/` (MemberPanel, MemberForm, PtSection) | Table skeleton. `NoResults` for search or status/branch filters (fixes, All statuses, All branches, Clear search, Add new member). "No members yet" with "Add your first member". The form shows field errors for name, phone, branch and trainer, and `phone_exists` goes under phone. The panel has its own skeleton. Freeze form: errors under From and Days. Delete data: PIN errors under the PIN. PT adjust: error under the field. Every action has a doneText toast. | **Offline queueing:** member changes are checked by the server. |
| **Collect** `collect/` (CollectForm, MemberPicker) | Form skeleton plus a list skeleton for today's payments. The picker has a skeleton, an error with Retry, and `NoResults` (fixes, Search all branches, Add a new member). Errors go under amount, date, offer or PIN, with a summary line. Success opens the receipt with a "Payment recorded" banner. | **Offline queueing:** a receipt number and balance must come from the server. |
| **Receipt** `receipt/` (ReceiptPage) | No `?no=` shows "No receipt chosen" with a link to Collect (before, it loaded forever). Receipt-shaped skeleton. A `?done=1` success banner with next steps. Void form: errors under reason and PIN. | **No results:** it opens one receipt by number. |
| **Attendance** `attendance/` | Stats + list + chart skeleton. Desk search: skeleton, error with Try again, and `NoResults` (fixes, Search all branches, Clear, Add a new member). Empty day: "No one yet today" with how members appear, or "closed today". Check-in toast says they're on the list. Plan errors use specific copy. | **Validation:** the only input is a search. **Offline queueing:** the plan is checked at entry (the trainer app's scanner has its own offline handling). |
| **Check-in QR** `attendance/qr/` | No `?branch=` shows "Pick a branch first" with a link back (before, it loaded forever). Poster skeleton. Offline: the poster can still be printed. | **No results / validation / success:** it only prints. |
| **Announcements** `announcements/` | List skeleton. Field errors for title, message and send-at (a time in the past). Sent and scheduled toasts say what happens next. Cancel toast. Empty: "Nothing sent yet" with what shows here. | **No results:** no search. **Offline queueing:** a message reaches real people, so it isn't saved for later. |
| **Branches** `branches/` | Cards skeleton. Field errors for name and code, and `branch_code_taken` goes under code. Saving keeps the dialog open on error. Close and reopen toasts. | **Empty:** a gym always has its first branch. **No results:** no search. **Offline queueing:** branch changes move IDs and scopes. |
| **Plans & offers** `plans/` | Cards skeleton. Each kind group explains when it's empty. Offers have an empty state with "Add your first offer". Plan form: errors under name, price, months and sessions. Offer form: errors under name and value. Show, hide and on/off toasts say what changes on Collect. | **No results:** a short list with no search. **Offline queueing:** prices change what is charged. |
| **Expenses** `expenses/` | Stat tiles + list skeleton. An empty month has "Add an expense". Field errors for amount, date (not in the future) and bill photo. If the photo fails, it says you can save without it. Add and delete toasts mention the profit update. | **No results:** the month and branch pickers aren't searches. An empty month shows the empty state. |
| **Events** `events/` | Cards skeleton. "No events yet" with "Create an event". Form: errors under name, date, end date (before start), fee and cover photo. Saved toasts say whether members can see the event or it's a draft. Publish, approve and paid toasts. | **No results:** no search. |
| **Leads** `leads/` | Kanban skeleton. "No enquiries yet" with "Add your first enquiry". Form: errors under name and phone, saying how many digits were typed. The move toast gives the next step for each stage. "Member added" leads to Collect. | **No results:** no search; an empty column says "None". |
| **Staff & roles** `staff/` | Table skeleton. Form errors under name, phone, email, temporary password, branches, home branch, pay and PT %. `email_exists`, `phone_exists` and `weak_password` from the invite go under their fields. Reset, disable and enable toasts say what happens next. | **Empty:** the owner is always listed. **No results:** small team, no search. **Offline queueing:** security changes. |
| **App codes** `codes/` (MemberCodes, NewCode) | Cards skeleton. Each list explains when it's empty. Member search: skeleton, error with Try again, and `NoResults` (fixes, Search all branches, Clear, Add a new member — that last one only in the owner portal). Every action toast gives the next step (share the code, the member can sign in). | **Empty page:** the search and rules are always there. **Offline queueing:** codes are made by the server and shown once. |
| **Daily checklists** `checklists/` | Progress + 3-column skeleton. "No tasks yet" with "Add your first task". Form: errors under task name and branch. The added toast reminds you to print the QR sticker for QR tasks. | **No results:** the day and branch pickers aren't searches. **Offline queueing:** task setup is shared (ticking is in the trainer app, which queues). |
| **QR stickers** `checklists/stickers/` | Sticker grid skeleton. Empty: why there are no stickers, with "Go to checklists". Offline: the loaded stickers can still be printed. | **No results / validation / success:** it only prints. |
| **Feedback & issues** `feedback/` | Cards skeleton. Each tab's empty state explains where items come from. Assign, fixed and reply toasts say who is told. A failed reply keeps its text. | **No results:** the tabs aren't searches. |
| **Retention** `retention/` | List + switches skeleton. Each tab's empty state explains who shows there. Assign-trainer and automation toasts say what happens next, and a failed switch flips back. Read-only users are told who to ask. | **No results:** the tabs aren't searches. Call and WhatsApp still work offline, because they open the phone's apps. |
| **Reports** `reports/` | Chart + table skeleton. An empty period shows `NoResults` with This year, Last month and All branches, plus a tip. Custom period: errors under From and To (missing, or To before From), and no request is sent until it's fixed. Offline: the loaded report can still be exported. | **Validation on save / success:** nothing is saved. **Offline queueing:** read-only. |
| **Settings** `settings/` | Form skeleton. **Gym:** errors under name, phone and grace days. **Holidays:** errors under date and name, and `duplicate` goes under date. **PT rules:** inline error. **Owner PIN:** errors under current, new and repeat, with `wrong_pin` and `pin_locked` under current. **Tax:** errors under GSTIN, legal name, rate and SAC, with server codes mapped too. **Apps:** "Copied ✓", or a message if the browser blocks copying. **Users:** list skeleton, and member search through MemberCodes. **ID numbers:** cards skeleton; the format editor's toast names the next ID. **Edit ID:** errors under ID and PIN. Every save toast says what happens next. | **Empty:** settings always exist. Owner-only tabs are hidden rather than shown as no access. **Offline queueing:** settings affect the whole gym. |
| **My profile** `profile/` (ProfileTab) | Name: error under the field. Password: errors under new and repeat (8+ characters, not only numbers; must match), and auth errors go under the field. Toasts give the next step. | **Loading / slow / empty / no results:** the name comes from the session. **Permission:** everyone can open their own profile. |
| **Plans & billing** `billing/` | Non-owners see `NoAccessState`: why, who to ask (the gym owner) and a link home. | **Loading / slow / error / offline:** built from the session with no request. **Empty / no results / validation / success:** no list or form; billing is by email. |
| **Choose gym** `choose/` | The states live in components/auth/ChooseContext (shared, owned elsewhere). | **No results:** a short list, no search. **Validation:** no typing. |
| **Forgot / reset password** `(public)/forgot`, `(public)/reset` | The states live in components/auth (shared). | **Empty / no results / permission / session expired:** not signed in, and only one form. |
| **Offline page** `(public)/offline` | This page is the offline state, with Try again. | Everything else: the service worker shows it only when an uncached page is opened offline. |
| **Register your gym** `app/register` (components/site/RegisterForm.tsx) | Errors under gym name, web address (taken or invalid, with a suggestion), city, your name, phone (says how many digits were typed), email and password. A line says "Check the highlighted fields above". Server `slug_taken`, `email_exists` and `weak_password` go under their fields. `offline` and `server` have specific copy (the gym isn't created; try again; typing is kept). Unknown codes use `errorCopy`. Success shows the address and "Open your portal". | **Loading / slow / empty:** nothing to load except the address check ("Checking…") and the Create button ("Setting up your gym…"). **No results:** no search. **Permission / session expired:** not signed in. |

## How to trigger each state for real

| State | How |
|---|---|
| **Loading / slow** | DevTools → Network → throttle to "Slow 3G" and open any page. After 3 s you see the counter, and "Show saved copy" if the page was opened before. |
| **Empty** | Use a new gym from `/register` (no members, leads, events, expenses, offers or tasks), or pick a branch with no data in the branch chips. Reports: pick "Today" before anyone has paid. Receipt: open `/admin/receipt/` with no `?no=`. QR: open `/admin/attendance/qr/` with no `?branch=`. |
| **Error** | Stop the local database or Supabase (`supabase stop`, or stop the Postgres stand-in) while the portal is open, then reload a page and press Retry. |
| **Offline** | DevTools → Network → Offline after a page has loaded once: the saved copy stays, and the banner says what still works. Then try any action, such as Collect, Add member or Save settings: it says it isn't saved for later and why, and your typing stays. |
| **No results** | Members, Collect → Choose member, Attendance desk search or App codes: search `Aprana` (typo) to get "Did you mean Aparna R.?", or search `zzz`. Members: set the status filter to "Frozen" with a branch that has none. Activity: filter by an action with no rows. Reports: a custom period in the future. |
| **Permission denied** | Sign in as a front-desk user and open `/admin/staff/`, `/admin/settings/`, `/admin/reports/` or `/admin/billing/`. Or remove a permission from a manager under Staff → Edit → Can do, then open that page as them. |
| **Session expired** | Sign in, type into a form (such as Add member), then in another tab sign out on every device from Staff → your row → Sign out devices. Or delete the `sb-*` auth cookie. Submit the form: you're sent to sign in, then back with your typing restored. |
| **Validation** | **Add member:** phone `98470`. **Collect:** amount `abc`. **Branch code:** `k1`. **Announcement:** a time in the past. **Holiday:** the same date twice. **Tax:** GSTIN `27AAPFU0939F1ZW`. **PIN:** `12`. **Staff:** trainer with two branches and no home branch. **Register:** an address that's taken (`irontemple`). |
| **Success** | **Collect a fee:** the receipt opens with the "Payment recorded" banner. **Other actions:** add a plan, publish an event, move a lead or save settings. Each toast says what happens next. |
