# Speed checklist — GymPulse web app and Flutter member app

Status of the 25 common speed fixes, checked against the code on 17 Dec 2026. **Fixed now** = changed in this pass. **Already** = was in place. **N/A** = doesn't apply, with the reason.

## Top 5 for this app

These matter most for gym staff and members on mid-range Android phones and patchy mobile data.

| # | Fix | Status |
|---|---|---|
| 6 | Debounce search | **Fixed now.** Member search (Members, Collect fee, Codes, Attendance, Activity) used to call the server on every key. It now waits for a 300 ms pause (`useDebounced`, `lib/states/debounce.ts`). |
| 9 / 11 | No duplicate requests, cache stable answers | **Fixed now.** Identical reads made at the same time share one request, and an answer is reused for 30 s when moving between pages (`lib/data/read-cache.ts`). Any successful save, function call or sign-out clears it, and Retry or reload always asks the server. |
| 24 | Timeouts | **Fixed now.** Web: server calls give up after 20 s and uploads after 60 s (`lib/supabase/timeout.ts`); the screen says the connection is too slow and offers Try again. Offline-capable writes (sets, meals, water, checklist ticks) are kept and sent later. Mobile: calls give up after 20 s (`withTimeout`). Database: Supabase limits each statement to 8 s for signed-in users by default. |
| 7 / 8 | 20 results per page, long lists | **Fixed now.** Members and Activity show 20 per page (were 50). The Leads board loaded every enquiry ever; it now shows all open ones plus the latest 30 Joined and 30 Lost, with a count of the older ones (`portal_leads`). Other lists are already bounded by day, month or status, so no list needs virtualizing. |
| 16 / 17 | Code splitting, drop unused weight | **Fixed now.** The schema library (Zod, about 30 KB gzipped) was in every page's bundle just to check seven settings and one password rule. It's now server-only. Every package in `package.json` is used. Next splits code per page, and the QR decoder loads only when the camera opens. |

## All 25

| # | Fix | Status |
|---|---|---|
| 1 | Skeleton screens | **Already.** Every page shows a skeleton in the shape of its content (screen states work). |
| 2 | WebP/AVIF images | **Fixed now.** Photos (bills, event covers, checklist photos) are shrunk to 1280 px and saved as WebP, or JPEG where the browser can't make WebP. The app has no other photos. |
| 3 | Lazy-load images | **Fixed now.** List images (event covers, checklist photos) load when scrolled to (`loading="lazy"`, `decoding="async"`). |
| 4 | Instant like button | **Already.** Taps such as set ticks, meals, water and checklist ticks update the screen at once and roll back if the server refuses. The app has no like button. |
| 5 | Stream AI answers | **N/A.** The app has no AI features. |
| 6 | Debounce search | **Fixed now** (above). |
| 7 | 20 results per page | **Fixed now** (above). |
| 8 | Virtualize long lists | **N/A.** Every list is paged or bounded (above), so no screen renders hundreds of rows. |
| 9 | No duplicate requests | **Fixed now** (above). |
| 10 | Parallel requests | **Already.** A page's reads start together; no code waits for one request before sending an unrelated one. Each page mostly needs one combined database call. |
| 11 | Cache stable answers | **Fixed now** (above). The last answer of each page is also kept on the phone for offline use. |
| 12 | Browser caching | **Already.** Scripts and styles are cached for a year (`immutable`, content-hashed names). Pages carry per-user data and a per-request security nonce, so they're not cached; the service worker keeps the app shell for offline use. |
| 13 | CDN | **Already, on deploy.** On Vercel (docs/DEPLOY.md), static files are served from its CDN. Public gym images come from Supabase Storage's CDN. |
| 14 | Gzip/Brotli | **Already.** The Next server gzips responses (checked: `Content-Encoding: gzip`); Vercel serves Brotli. |
| 15 | Server rendering | **Already, where it helps.** Sign-in and public pages are server-rendered. Signed-in pages render on the phone on purpose: they must open offline from the installed app, and per-user data is never rendered on the server. |
| 16 | Code splitting | **Already, plus the Zod fix** (above). |
| 17 | Drop unused packages | **Checked.** All dependencies are used; Zod no longer ships to browsers. |
| 18 | Load chat + trackers last | **Already.** No chat widget or third-party trackers. Error reports go to Sentry only when an error happens, with no SDK loaded up front. |
| 19 | 2 self-hosted fonts | **Already.** Inter and Barlow Condensed (2 weights), self-hosted by `next/font`, with `font-display: swap`. |
| 20 | DB indexes | **Already.** All 119 foreign keys have indexes, and the hot lists have matching ones (activity by gym and time, check-ins by gym and day, payments by gym and date, leads by gym and stage). Member search scans one gym's members, which is fine at gym scale. Add a trigram index if one gym passes about 20,000 members. |
| 21 | Fix N+1 queries | **Already.** Pages make one combined database call instead of one per row. The loops in SQL run in nightly jobs or over a small saved list, not per page view. |
| 22 | Select only needed columns | **Already.** No `select *` from the apps; each database function returns only the fields its screen shows. |
| 23 | Background job queue | **Already.** Push notifications are queued and sent by a job every 15 s; reminders, expiry and birthday messages run as scheduled jobs (pg_cron). |
| 24 | Timeouts | **Fixed now** (above). |
| 25 | Test on cheap phone + slow 3G | **Fixed now.** `tests/e2e/phase8-perf.spec.ts` now also runs Chrome's Slow 3G (2 s round trip, 400 kbps) with a CPU 6× slower. |

## Measured (production build, emulated phone)

| Test | Result | Limit |
|---|---|---|
| Sign-in page, 4G, CPU 4× slower | Largest paint 0.8 s | 2.5 s |
| Member Home, 4G, CPU 4× slower | Largest paint 1.1 s | 2.5 s |
| Sign-in page, Slow 3G, CPU 6× slower, first visit | Form on screen at 5.2 s | 8 s |
| Member Home, Slow 3G, CPU 6× slower | Skeleton at 2.7 s, content at 7.6 s | 10 s / 20 s |

Emulation is not a real phone. Before launch, also open the apps on a real low-end Android phone (2–3 GB RAM) with Chrome's network throttling or a weak signal.
