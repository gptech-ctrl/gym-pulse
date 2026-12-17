# GymPulse — Build Plan (adapting BUILD-SPEC.md to this environment)

`docs/BUILD-SPEC.md` is the source of truth for *what* gets built. This document covers
*how* it gets built here and in what order, plus the calls made where the spec or the
environment forced a choice.

## Intent
A multi-tenant gym-management product (Kerala launch): one Next.js app serving three
installable PWAs (Member `/m`, Trainer `/t`, Owner portal `/admin`) on Supabase with RLS.
Delivered as a single zip that the owner uploads to GitHub manually.

## Working agreement (from the product owner)
- Plan first, approval early, then build phase by phase.
- Move straight to the next phase once that phase's checks pass, and post a short update after each phase.
- Questions are asked up front, not mid-build, unless something blocks.
- Final deliverable: `gympulse.zip` (no `node_modules`, no `.next`, no secrets).

## Environment constraints and approaches

| Need | Constraint | Approach (picked) | Alternatives considered |
|---|---|---|---|
| Supabase local (`supabase start`) | Docker images can't be pulled (registry data limit / 429) | Plain **Postgres 16** (installed) + a small **Supabase shim** (`auth` schema with `auth.users`, `auth.uid()`, `auth.jwt()`, roles `anon`/`authenticated`/`service_role`, `storage` schema stubs). Real migrations, real RLS, real pgTAP tests. The migrations stay unchanged for real Supabase; the shim lives in `supabase/tests/shim/` and is never shipped as a migration. | Cloud Supabase dev project (needs credentials from you); skip DB tests (rejected, because the spec says never skip RLS) |
| Edge Functions | No Supabase runtime | Written for Deno; core logic split into pure modules with **Deno/Vitest unit tests**. DB parts are RPCs tested in Postgres. | — |
| Auth end-to-end (Playwright sign-in flows) | No GoTrue | Playwright runs against the Next app with a **mock Supabase layer** (`NEXT_PUBLIC_DEMO_MODE=1`, seeded in-memory data) so UI flows are tested. Real-auth e2e is listed as a check to run once a Supabase project exists. | — |
| Lighthouse / real-device install | No phones; headless Chromium only | Automated: manifest validity, SW registered per scope, offline fallback, standalone emulation (Playwright). Real-device checks are listed in `docs/CHECKS-MANUAL.md`. | — |
| Sentry, Vercel, PITR, VAPID | No accounts | Code and config wired behind env vars; documented in `docs/DEPLOY.md`. | — |

## Phases (spec section 17, with the checks run here)

**Phase 0 — Setup and PWA foundation.**
Next.js (App Router, TS strict), Tailwind with CSS-variable tokens from §5, fonts (Barlow Condensed and Inter),
ESLint/Prettier, env handling (`lib/env.ts` with Zod), tenant middleware (subdomain / `?gym=` / dev slug),
the UI primitives listed in §5, ThemeSwitch (Light/Dark/Auto), and the `/dev/ui` gallery.
PWA: per-gym manifest route for each of `/m`, `/t`, `/admin`; generated icons (ImageResponse); one Serwist
service worker per scope; app-styled offline page; InstallPrompt (Android/iPhone/Computer tabs, 7-day snooze);
UpdateToast.
*Checks:* typecheck, lint, Vitest (tenant resolution, theme, money/date utils), build, and Playwright: `/dev/ui` in light and dark,
three manifests valid with distinct `id`/`scope`, SW registered per scope, offline navigation shows the offline page.

**Phase 1 — Database and security.**
All §7 migrations, helper functions, RLS on every table, storage buckets and policies, `get_gym_public`,
the §8.2 RPCs that guard money, codes and status (the rest are added in their phase), `member_status_v`, generated TS types (hand-maintained
`lib/supabase/types.ts` because the CLI type generator needs a running Supabase), and `seed.sql` (§16).
*Checks:* pgTAP: a member can't read another member; a trainer can't read payments without `collect`;
branch A staff can't see branch B; nobody can read `member_codes`; status-rule tests; plus per-table RLS tests.

**Phase 2 — Auth.**
Edge Functions `member-signin`, `member-request-code`, `staff-signin`, `staff-invite`, `staff-reset`;
rate limits; device registration; sign-in, forgot and reset pages; role chooser; route guards.
*Checks:* unit tests for each function's logic; SQL tests for rate limit and device limit; Playwright (demo mode):
code sign-in, wrong code, expired, 3rd phone, staff phone and email sign-in.

**Phase 3 — Owner portal core.** Shell, sidebar, drawer, branch filter, Dashboard, Members, Collect fee and receipts,
App codes, Approvals, Attendance and desk check-in, Plans & offers, Branches, Settings, phone layout.
*Checks:* flows 1–4 (§14), portal installable.

**Phase 4 — Member app.** Shell, splash, onboarding, Home and QR check-in, Workout, Diet, Progress, Lifts body map,
Membership, Events, Inbox, Feedback, Profile; TanStack Query persisted to IndexedDB; outbox.
*Checks:* Playwright at 393×852, nav stays fixed, offline Home/Workout/Diet, outbox sync.

**Phase 5 — Trainer app.** Shift check-in and checklist, Today, Members, Plans builder, Add member, Collect fee, Codes,
Events, Inbox, Profile, leave, reduced housekeeping view. *Checks:* flows 5, 6, 11.

**Phase 6 — Growth and operations.** Leads, Retention and automations, Announcements, Feedback & issues, Events,
Checklists, Staff & roles, Expenses, Reports and CSV, Activity, `pg_cron` jobs (SQL; scheduled only where `pg_cron` exists).
*Checks:* flows 7, 8, 9, 10, 12.

**Phase 7 — PWA polish and push.** Shortcuts, screenshots, badge, wake lock, Web Share, Background Sync,
offline audit, Web Push (subscribe, `send-push`, per-category switches). *Checks:* automated PWA checks per scope.

**Phase 8 — Hardening.** Register-your-gym and trial, Sentry hooks, a11y pass, privacy and terms pages, member
data export/delete, CI workflow (`.github/workflows/ci.yml` incl. secret-key grep). *Checks:* full suite green;
§18 checklist in `docs/SECURITY-CHECKLIST.md`.

## Calls made (recorded in `docs/DECISIONS.md` as they come up)
- Package manager: **pnpm**. Next.js 16, React 19, Tailwind v4, Serwist 9.
- i18n: simple key-based dictionary (`lib/i18n`), English only (Malayalam later, per spec).
- Prototype is a reference for look and copy; no code copied.
- Spec's "stop after each phase" is replaced by the owner's instruction to continue when checks pass.

## Tech stack (versions checked on npm, 2026-12-09)
Next.js 16.5 (App Router, Turbopack) · React 19.3 · TypeScript 6.0 strict (7.0 if Next supports it cleanly) ·
Tailwind CSS 4.3 with CSS-variable tokens · @supabase/supabase-js 2.120 + @supabase/ssr 0.12 ·
Postgres 16 + pgcrypto + pgTAP (local tests) · Supabase Edge Functions on Deno 2.9 · TanStack Query 5.108 +
IndexedDB persister (idb-keyval) · React Hook Form 7.93 + Zod 4.6 (shared schemas) · Serwist 9.6 ·
web-push 4 (VAPID) · Recharts 3.11 + light SVG charts · qrcode 1.5 + @zxing/browser · date-fns 4 + @date-fns/tz ·
Vitest 5 · Playwright 1.63 (pinned to the preinstalled Chromium) · ESLint 10 + Prettier 3 · pnpm 10.

## Left to the builder
Exact component APIs, file names within the spec's layout, and test granularity.
