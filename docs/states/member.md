# Member app (web, `/m/`) — screen states

Every member page handles the ten states below, or says why a state can't happen there. The same list sits in a
doc comment at the top of each page component.

| # | State | Shared piece |
|---|-------|--------------|
| 1 | Empty | `Loaded empty={{ when, title, body, action }}` or `EmptyState` (why it's empty, plus one next step) |
| 2 | Loading | `Loaded skeleton={<…/>}`: a skeleton shaped like the real page |
| 3 | Error | `LoadError` (what went wrong, how to fix it, Retry, plus another way through `other`); actions use `errorCopy` |
| 4 | Offline | Loaded keeps the last copy and shows `offlineNote`. Safe writes go through `sendOrQueue`; the rest say why they can't wait |
| 5 | Slow | Loaded shows real steps with the seconds so far and "Show saved copy". Check-in has its own seconds counter |
| 6 | No results | `NoResults` with fixes and other searches |
| 7 | Permission denied | Loaded → `NoAccessState home="/m/"`. Camera: `QrScanner` |
| 8 | Session expired | Shell: AuthGate saves drafts, goes to sign-in, then comes back here; DraftRestorer refills inputs |
| 9 | Validation | The `error` prop on `Input`, `Textarea`, `DateInput` or `Select`; server codes are mapped with `fieldOf` |
| 10 | Success | Toast `doneText(done, next)`: what was done, then what happens next |

"Shell" means AuthGate handles it on every page; an action that gets `signed_out` does nothing extra.

## What can wait on the phone (outbox) and what can't

Some writes are queued with `sendOrQueue`: they're kept on the phone and sent once, when the connection is back.

| Queued | Key | Why it's safe |
|--------|-----|---------------|
| Meal tick | `tick:<day>:<meal>` | Idempotent; last value wins |
| Water glasses | `water:<day>` | Absolute count, not "+1" |
| Workout set | `set:<client_id>` | Each set has its own id, so it's saved once |
| Inbox read mark | `inbox:<id>`, `inbox:all` | Marking read twice is harmless |
| Weight and waist | `body:<day>` | One entry per day (upsert) |
| Notification switches, leaderboard, theme | `profile:notify:<k>`, `profile:board`, `profile:theme` | Small settings; last write wins |

| Not queued | What the member is told |
|------------|-------------------------|
| Check-in | It records that you're here now, so replaying it later would log the wrong visit. Try again, or ask the desk |
| PT book, cancel, request | It changes the trainer's diary and could double-book. Try again online, or call the gym |
| Renewal and freeze requests | The desk has to see the request. Try again online, or ask at the front desk |
| Event apply | It saves your place with the gym. Try again online, or apply at the desk |
| Report and rating | The gym needs to see it now. Your text is kept; send it again online, or tell the desk |
| Save own diet or own plan | It replaces the whole plan. Edits stay on screen; tap Save when you're back online |
| Save profile details | Typed values stay on screen; save again online |
| Remove a signed-in phone | It must sign that phone out straight away. Try again online, or ask the desk |
| Finish workout | The totals and records are worked out on the server. Ticked sets stay safe on the phone |
| Welcome: finish | Answers stay on screen; tap again online |

## Per page

### Home `/m/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** header, workout card, check-in row, streak and tiles. **Error:** retry, or open today's workout. **Offline:** what still opens, and that check-in needs the desk. **Slow.** **Session expired.** **Empty (inline):** no workout today → Build my plan. | **Whole-page empty:** the streak, week and membership tile always show. **No results:** no search. **Validation:** no form. **Permission:** own data only. **Success:** there are no actions on this page. |

### Check-in `/m/checkin/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** skeleton while checking in. **Slow:** seconds so far, plus "ask the desk". **Error:** message, Try again, ask the desk; a bad code gets Scan again. **Offline:** explained, not queued, with Try again. **Permission (camera):** why it's needed, how to allow it, Try again, and the manual way. **Validation:** a foreign or non-check-in QR, said under the camera. **Success:** streak, then "Open today's workout". **Session expired.** | **Empty:** with no code, the page shows the scan prompt. **No results:** no search. **Offline queueing:** a visit must be logged at the time it happens. |

### Diet `/m/diet/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** meal cards and water. **Error.** **Offline:** ticks and water are queued, with a note that clears once they're sent; saving your own plan is explained. **Slow.** **Empty:** no plan → Build my own plan. **Validation:** water limits (0–30) under the water card. **Success:** all meals ticked; own diet saved, with what's next. **Session expired.** | **No results:** foods are free text with suggestions, so anything typed can be added. **Permission:** own diet only. |

### Events `/m/events/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** event cards and leaderboard. **Error.** **Offline:** applying is explained. **Slow.** **Empty:** no events → Turn on gym news. An empty leaderboard explains how to join. **Validation:** category, under the choices. **Success:** "Applied. Next: pay ₹… at the desk", or "You're in". **Session expired.** | **No results:** no search or filter. **Permission:** events are scoped to your gym. |

### Feedback `/m/feedback/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** history skeleton; the forms work straight away. **Error:** the forms still work. **Offline:** sending is explained and your text is kept. **Slow.** **Empty:** no reports or replies → Report an issue. **Validation:** area, text and stars, each under its field; `text_required` goes to the text field. **Success:** report sent → status updates below; rating → replies show here. **Session expired.** | **No results:** no search. **Permission:** own history only. |

### Inbox `/m/inbox/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** message rows. **Error.** **Offline:** open messages and mark them read (queued). **Slow.** **Empty (All):** → Choose what you're told about. **Empty (one category):** → Show all. **Success:** Mark all read → what's next (or "marked on this phone"). **Session expired.** | **No results from typing:** the filter is fixed chips, and an empty chip offers Show all. **Validation:** no form. **Permission:** own inbox only. |

### Body & lifts `/m/lifts/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** body map, bars, chart and PR list. **Chart:** its own skeleton, and an error with Try again. **Error.** **Offline.** **Slow.** **Empty:** nothing logged → Open today's workout. No PRs → the same next step. **Session expired.** | **No results:** the picker lists only lifts you've logged. **Validation and success:** the page is read-only. **Permission:** own data only. |

### Membership `/m/membership/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** card, buttons, requests and payments; the receipt has its own skeleton. **Error:** the receipt error has Try again and "ask the desk for a printed copy". **Offline:** requests are explained. **Slow.** **Empty:** no plan → Renew. No payments → when receipts appear. No plans online → ask the desk. **Validation:** plan; freeze From and Days, under each field; `bad_dates` and `fieldOf` go to the right field. **Success:** renewal → pay at the desk; freeze → the desk reviews it. **Permission:** someone else's receipt number. **Session expired:** the freeze reason is kept. | **Whole-page empty:** every member has a card. **No results:** no search. |

### My plan `/m/plan/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading.** **Error:** retry, or open my own plan. **Offline:** the whole plan reads fine. **Slow.** **Empty:** no plan from a trainer → Build my own plan. **Session expired.** | **No results, validation, success:** the page is read-only. **Permission:** own plan only. |

### Profile `/m/profile/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading.** **Error.** **Offline:** switches and theme are queued; details and removing a phone are explained. **Slow.** **Validation:** name, email, date of birth and height, each under its field; `fieldOf` maps name, date and value; typed values are kept. **Success:** details saved → your trainer sees them; phone removed → it must sign in again. Switch failures put the switch back and say why. **Session expired.** | **Empty:** there's always your name and this phone. **No results:** no search. **Permission:** own profile. |

### Progress `/m/progress/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** tiles, calendar and weight card. **Error:** retry, or open Body & lifts. **Offline:** weight and waist are queued; the note changes to "Sent" once synced. **Slow.** **Empty:** no weights → the log form right there. **Validation:** weight 20–300 kg and waist 30–250 cm, under each field; typed values are kept; `bad_value` comes from the server. **Success:** "Saved. It's in the list below…". **Session expired.** | **Whole-page empty:** the calendar always shows. **No results:** no search. **Permission:** own data only. |

### Personal training `/m/pt/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading:** balance, day chips and slot chips; the slots have their own skeleton. **Error:** the slot error has Try again and "request another time". **Offline:** booking is explained. **Slow.** **Empty:** no trainer → Back to Home. No sessions left → See my membership. **No results:** no free times → Try another day, Try another trainer, Request another time. **Validation:** request Date and Time, under the fields; `in_past` and the membership-date codes go to the right field. **Success:** booked, cancelled, request sent or withdrawn, each with what happens next. **Session expired.** | **Offline queueing:** it could double-book a trainer. **Permission:** every member can open PT; without a pack it explains how to get one. |

### Welcome `/m/welcome/`

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading.** **Error.** **Offline:** every step works, and finishing is explained. **Slow.** **Validation:** name, email, height and weight, each under its field. Goal and level say "pick one". A server field error sends you back to that field. **Success:** toast "You're all set…", then Home. **Session expired.** | **Empty:** the form starts from your profile. **No results:** no search. **Permission:** your own welcome. |

### Workout `/m/workout/`, including My own plan

| Built | Can't happen, and why |
|-------|-----------------------|
| **Loading.** **Error:** retry, or open My plan. **Offline:** sets are queued ("Saved on this phone"); finishing and saving your own plan are explained. **Slow.** **Empty:** no workout → Build my own plan. Own plan with no days → name your first day. **Validation:** "tick a set first"; the day name goes under New day. **Success:** a summary with what's next; "Plan saved" with what's next. Exercise suggestions that fail to load are flagged, and typing still works. **Session expired.** | **No results:** exercises are free text with suggestions. **Permission:** own workouts only. |

### Offline fallback `/m/offline/` (`components/member/MemberOffline.tsx`)

| Built | Can't happen, and why |
|-------|-----------------------|
| **Offline:** what still works and what doesn't. Try again checks the connection first and says "Still offline" instead of reloading. Go to Home. | **Every other state:** there's no data and no form. The real page handles permission and session expiry. |

## Preview each state (dev only)

Add `?state=<name>` to any member URL:
`empty`, `loading`, `error`, `offline`, `slow`, `no-results`, `permission-denied`, `session-expired`, `validation` or `success`.
`?state=off` clears it.

In preview, actions are never sent: `success` answers OK and `validation` answers `invalid`. `no-results` empties
only search-like reads, which on member pages means PT free times (`pt_free_slots` matches `free_slots`).

## How to trigger each state for real (member pages)

| State | How to trigger it |
|-------|-------------------|
| Empty | Inbox: pick **Offers** when you have no offers. Events: a gym with no upcoming events. Plan and Diet: a member with no trainer plan (e.g. a new member from Members → Add). Lifts: a member who has never logged a set. Feedback: a member with no reports. PT: a member with no PT pack → "All your PT sessions are used". |
| Loading | DevTools → Network → **Slow 3G**, then open any page. You see the skeleton before the data arrives. |
| Error | DevTools → Network → block the URL pattern `*/rest/v1/rpc/member_*`, then reload. To see the receipt error, open `/m/membership/?receipt=` plus a number while that call is blocked. |
| Offline | Open the page once, then DevTools → Network → **Offline** (or airplane mode), and reload. To see queueing: tick a set or meal, add water, mark inbox items read, log a weight or flip a notification switch — "Saved on this phone" shows, and the note clears when you go back online. To see "not queued": try check-in, booking, renew, freeze, apply, report or rate. To see the fallback page: go offline and open a member page you've never opened (e.g. `/m/lifts/` on a fresh phone). |
| Slow | **Slow 3G** with a page you've opened before. After 3 s the steps show with seconds, plus **Show saved copy**. Check-in: open `/m/checkin/?t=<token>` on Slow 3G. |
| No results | PT: as the trainer, remove all PT hours in Trainer app → Profile → PT hours → Save hours (or book every slot), then open `/m/pt/` as their member. |
| Permission denied | Camera: block the camera for the site (lock icon → Camera → Block), then Check in → Scan QR code → Open camera. Receipt: open `/m/membership/?receipt=<another member's receipt no>`. Whole page: member RPCs are scoped to the signed-in member, so a member can't open another member's data — use `?state=permission-denied` to see the page version. |
| Session expired | Sign in, then in DevTools → Application → Local Storage delete the Supabase auth token (or wait for the refresh token to expire). Type into the feedback text or freeze reason, then tap send: you go to sign-in with `?expired=1`, and after signing in you come back with the text refilled. |
| Validation | Progress: weight `900`. Welcome: height `50`. Membership → Going away? → Days `3`. Feedback: Send report with no area. Profile: email `abc`. PT: request with an empty time. Workout: Finish with no sets ticked. Diet: + water past 30. |
| Success | Any action above with valid input, e.g. book a PT slot ("Booked. It's under Upcoming…"), Save details, Mark all read, apply to an event. |
