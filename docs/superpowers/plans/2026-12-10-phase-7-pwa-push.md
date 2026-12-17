# Phase 7 — PWA polish and notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web Push for all three apps (subscribe, deliver, per-category switches), an in-app QR scanner, and the native touches from §10.6 (badge, wake lock, Web Share, Background Sync, manifest screenshots), with an offline audit of §10.5.

**Architecture:** `notifications` rows already feed the in-app inbox. An insert trigger queues one push per subscription of that user and app, unless the user switched that category off. The `send-push` Edge Function claims the queue, encrypts each payload (RFC 8291 aes128gcm) and signs VAPID (RFC 8292 ES256) with WebCrypto only (no npm push library, so the same code runs in Deno and in the Node stand-in). pg_cron calls it every 15 s through pg_net when both are present. The service worker shows the notification and opens the deep link inside the installed app.

**Tech Stack:** Next 16, Serwist worker (`worker/sw.ts`), Supabase Postgres (pg_cron, pg_net, Vault on hosted), Deno Edge Functions with shared handlers, `jsqr` for scanning where `BarcodeDetector` is missing, Vitest, Playwright, pgTAP.

**Spec:** `docs/BUILD-SPEC.md` §10 (esp. 10.2, 10.5–10.8), §15, Phase 7 line in §17.

## Global Constraints
- One subscription per user per app (`push_subscriptions.app`); endpoint unique.
- Ask for push only after a user action: member after first check-in or Profile → Notify me; staff on the first sign-in card "Get alerts for code requests and approvals".
- iPhone: push only when installed to the Home Screen on iOS 16.4+; the UI says so and links to install steps.
- Per-category switches respected server-side before sending. Health details never appear in push text.
- Money, codes and check-ins are never queued offline.
- Service worker never caches authenticated API responses.
- Copy in plain English; no model ids in repo artifacts.

## Review Focus
1. A subscription row whose endpoint answers 404/410 must be deleted, never retried forever; 5xx retries with backoff, max 5 attempts.
2. A user who switched a category off still gets the inbox row but no push; a member of two gyms gets each gym's switch applied.
3. `save_push_subscription` with someone else's endpoint moves it to the caller (same device, new sign-in) — it must never let a caller read or delete another user's rows.
4. Scanner decodes a URL from another origin or another app's path → refuse ("This isn't a GymPulse check-in code"), never navigate off-site.
5. Background Sync with no open window must not try to send writes without a session; the next app start flushes.

---

### Task 1: Push queue in the database
**Files:** Create `supabase/migrations/20261209002700_push.sql`, `supabase/tests/025_push.sql`; modify lockdown whitelist, `001_schema.sql` tables list.
**Interfaces — Produces:**
- `save_push_subscription(p_app app_kind, p_endpoint text, p_p256dh text, p_auth text) → void` (caller must be a member for `member`, active staff for `trainer`/`admin`; upsert on endpoint, user := caller).
- `delete_push_subscription(p_endpoint text) → void` (own rows only).
- table `push_queue(id bigint, subscription_id → push_subscriptions on delete cascade, notification_id → notifications on delete cascade, attempts int, next_at timestamptz)`; RLS on, no policies.
- trigger `notifications_push` after insert: queue for each subscription of `(user_id, app)` when `push_wanted(user, gym, app, category)`; switch key = category; unknown key = on.
- `push_claim(p_limit int default 100) → table(id, endpoint, p256dh, auth, title, body, link, unread int)` service_role only; skip locked; bumps `next_at` by 2 min as a lease.
- `push_result(p_sent bigint[], p_gone bigint[], p_retry bigint[]) → void` service_role only: sent → delete row; gone → delete subscription; retry → attempts+1, next_at backoff (1, 5, 15, 60 min), drop after 5.
- pg_cron `send-push` every 15 seconds via `net.http_post` to `vault` secret `send_push_url` with `service_role_key`, created only if pg_cron and pg_net exist.
- [ ] pgTAP: member saves a sub (member app) ✓; member cannot save for `admin` (42501); notification for a user with a sub queues one row; category switched off → inbox row, no queue row; claim as authenticated → 42501; claim as service_role returns title/link/unread; result gone deletes the subscription; retry 5× drops the row; same endpoint saved by another user moves it.
- [ ] Run → FAIL; implement; run → PASS; commit.

### Task 2: send-push Edge Function
**Files:** Create `supabase/functions/_shared/webpush.ts`, `_shared/send-push.ts`, `send-push/index.ts`; modify `_shared/deps.ts` (AuthDeps gets `pushKeys(): {publicKey, privateKey, subject}` and `isServiceRole(auth)`), `supabase-deps.ts`, `scripts/standin/functions.ts`, `scripts/standin/keys.ts` (local VAPID pair), standin server: `POST /standin/push/<id>` fake push service that records requests (`GET /standin/push/<id>` returns them).
**Interfaces — Produces:** `encryptPayload(sub:{endpoint,p256dh,auth}, payload: Uint8Array) → Promise<{body: Uint8Array, headers: Record<string,string>}>`; `vapidAuth(endpoint, keys) → Promise<string>` (`vapid t=…, k=…`); handler returns `{ok:true, sent, gone, retry}`.
- [ ] Vitest `tests/unit/webpush.test.ts`: round-trip — encrypt with a generated receiver key, decrypt in the test per RFC 8291 and get the payload back; VAPID JWT verifies with the public key, `aud` = endpoint origin, `exp` ≤ 24 h.
- [ ] Vitest: handler maps 201→sent, 404/410→gone, 500→retry (fake fetch).
- [ ] e2e helper path covered in Task 3.
- [ ] `pnpm check:functions` clean; commit.

### Task 3: Subscribe in the apps; worker shows and opens notifications
**Files:** Create `lib/pwa/push.ts` (`pushSupport()`, `subscribePush(app)`, `unsubscribePush(app)`), `components/pwa/PushCard.tsx`; modify `worker/sw.ts` (push, notificationclick, badge), member Profile (Push row) and check-in success (one-time ask), trainer Profile, portal Settings → Apps & install, staff first sign-in card in portal and trainer shells; env `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (stand-in key in build:e2e).
- [ ] e2e `phase7-push.spec.ts` (stubs `PushManager.subscribe` with a fake subscription whose endpoint is the stand-in fake push service): member turns push on in Profile → row saved; desk collects a fee → `send-push` run → fake service received one aes128gcm POST with `Authorization: vapid`; switching Fee reminders off → next fee notification is in the inbox but not pushed; iPhone-not-installed shows the install hint instead of the switch.
- [ ] Unit: `deepLinkFor(scope, link)` keeps links inside the scope (else scope root).

### Task 4: In-app QR scanner
**Files:** Create `components/pwa/QrScanner.tsx`, `lib/pwa/qr.ts` (`parseCheckinQr(text, origin)`, `parseStickerQr(text, origin)`); modify member check-in (no token → Scan button), Home `?action=checkin` → opens scanner, trainer checklist "Scan sticker" → scanner; add `jsqr`.
- [ ] Unit: parsers accept own-origin `/m/checkin/?t=` and `/t/checklist/?qr=`, refuse other origins/paths.
- [ ] e2e with Chromium fake camera (`--use-file-for-fake-video-capture` of a generated QR .y4m): member scans → checked in; foreign QR → refusal copy.

### Task 5: Native touches and manifest screenshots
**Files:** `lib/pwa/native.ts` (`setBadge(n)`, `useWakeLock(active)`, `shareOrWhatsApp({title,text,url})`), shells (badge from unread inbox), member workout session (wake lock), `lib/portal/share.ts` and receipt/code/gym-link share buttons, `lib/pwa/manifest.ts` (screenshots narrow+wide per app), `scripts/screenshots.mjs` → `public/screenshots/*.png`.
- [ ] Unit: manifest has `screenshots` with `form_factor` narrow and wide per app; share falls back to `wa.me` when `navigator.share` is missing.
- [ ] e2e: badge set to unread count (stub `navigator.setAppBadge`); wake lock requested on workout start (stub).

### Task 6: Background Sync + offline audit
**Files:** `worker/sw.ts` (`sync` tag `outbox` → message clients `FLUSH_OUTBOX`), member/trainer outboxes register the tag and listen; portal `Loaded` offline note shows "as of 9:41"; offline e2e for member membership card + inbox, trainer members list + inbox, portal member list read-only.
- [ ] e2e `phase7-offline.spec.ts`; fix gaps found.

### Final: full gate, review, DECISIONS, update.
