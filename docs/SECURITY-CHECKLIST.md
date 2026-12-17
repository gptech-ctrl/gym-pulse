# Security and quality checklist (BUILD-SPEC §18)

Each line of §18, where it is enforced, and the test that proves it. Run everything with:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm check:functions && pnpm test:db && pnpm build:e2e && pnpm check:secrets && pnpm test:e2e
```

CI (`.github/workflows/ci.yml`) runs the same steps on every push and pull request.

| §18 item | Enforced in | Proved by |
|---|---|---|
| RLS on every table; nothing readable by `anon` except `get_gym_public` | `supabase/migrations/20261209001200_rls.sql`; `20261209999900_lockdown.sql` revokes writes from `anon` and all function execute rights, then grants a named whitelist (`get_gym_public`, `slug_available` for `anon`) | `supabase/tests/001_schema.sql` (RLS on for every table, the table list is complete), `003`–`006` (members, money, branches, misc), `010_hardening.sql` |
| Secret key only in Edge Functions / server, never in client bundles | `supabase/functions/_shared/supabase-deps.ts` reads it from function secrets; the web app only gets `NEXT_PUBLIC_*` (`lib/env.ts`) | `pnpm check:secrets` (`scripts/check-bundle-secrets.ts`: service-role JWTs, `sb_secret_` keys, secret env values in `.next/static` and `public/`), `tests/unit/bundle-secrets.test.ts`; runs in CI after the build |
| Codes hashed (bcrypt via pgcrypto), shown once, rate-limited sign-in, generic answer for unknown phones | `issue_member_code` stores `crypt(code, gen_salt('bf'))`; `auth_member_signin` / `auth_rate_limited` (5 per phone per 15 min, 15 per day, 30 per IP per hour, 300 per gym per hour) | `supabase/tests/006_rls_misc.sql` (nobody reads `member_codes`), `011_auth.sql` (rate limits, device limit), `tests/unit/edge-member.test.ts` (code requests answer the same for members and non-members), `tests/e2e/phase2-auth.spec.ts` |
| Phones normalised to E.164 on write | `normalize_phone` / `try_normalize_phone` in every write path | `supabase/tests/002_helpers_status.sql`, `026_register.sql` (owner phone `+91…`) |
| Money in paise integers; totals in SQL | `int` paise columns; totals in `portal_dashboard`, `report_*`, `member_status_v` | `supabase/tests/004_rls_money.sql`, `015_collect.sql`, `018_business.sql`; `tests/unit/money.test.ts` |
| "Today" in the gym timezone, in SQL | `gym_today(g)` = `(now() at time zone g.timezone)::date` | `supabase/tests/002_helpers_status.sql`, `014_portal_members.sql`, `024_growth_ops.sql`; `tests/unit/dates.test.ts` |
| Every sensitive action writes `activity_log` | `log_activity` in payments, voids, codes, staff changes, PIN locks, member export/delete, gym registration | `supabase/tests/007_rpc.sql`, `004_rls_money.sql`, `028_member_privacy.sql`; `tests/e2e/phase6-business.spec.ts` (activity page) |
| Health notes only for allowed roles; never in notifications or push | column guarded by `can_see_member` + role checks in member RPCs; push carries the title only (`push_claim` returns no body) | `supabase/tests/003_rls_members.sql`, `025_push.sql` ("push text never carries the message body") |
| Zod on client and server; SQL validates again | `supabase/functions/_shared/schemas.ts` (shared by Edge Functions and the web app); `bad_input()` checks in SQL functions | `tests/unit/edge-*.test.ts`, `register-gym.test.ts`; `22023` assertions across `supabase/tests/*` |
| Accessibility: labels, `aria-live` toasts, visible focus, reduced motion | `components/ui/Field.tsx` labels every input; `Toast.tsx` `aria-live="polite"`; focus styles; `@media (prefers-reduced-motion)` in `app/globals.css` | `tests/e2e/phase8-a11y.spec.ts` (axe WCAG 2.1 AA, light and dark, phone and desktop; keyboard focus on sign-in) |
| PWA: service worker never caches authenticated API responses; per-user offline data cleared on sign-out | `worker/sw.ts` sends Supabase REST/Auth/Functions and every non-GET through `NetworkOnly`; `signOut` clears the data cache, session copy, push subscription and user caches (`lib/auth/session.ts`) | `tests/e2e/phase0.spec.ts`, `phase4-offline.spec.ts`, `phase7-offline.spec.ts`, `phase8-site.spec.ts` ("signing out clears what was saved…"), `phase7-push.spec.ts` (sign-out removes push) |
| Tests: unit, pgTAP, Playwright on mobile and desktop, light and dark | `vitest`, `supabase/tests`, `playwright.config.ts` (phone + desktop projects) | CI |

## Also checked in Phase 8

- **Register spam:** `register-gym` allows 5 tries per IP per hour (`auth_register_attempt`), `026_register.sql`.
- **Paused gyms:** sign-in refuses members and staff of a paused gym (owners still reach billing), `027_gym_access.sql`, `tests/unit/edge-*.test.ts`, `phase8-paused.spec.ts`.
- **Member data requests:** owner-only export and delete with the owner PIN; payments kept, account deleted, `028_member_privacy.sql`, `phase8-privacy.spec.ts`.
- **Error reports** never include phone numbers or 6-digit codes, `tests/unit/monitoring.test.ts`.

## Security audit (December 2026)

- **Security headers on every response:** HSTS (2 years, subdomains), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, a `Permissions-Policy` that allows only the camera (QR check-in); no `X-Powered-By`. `next.config.ts`; `tests/e2e/phase10-security.spec.ts`.
- **Content Security Policy with a per-request nonce:** scripts run only with the nonce (`'strict-dynamic'`, no `'unsafe-inline'`, no eval in production); the app may reach only itself, its Supabase project and Sentry; `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. `lib/csp.ts`, `proxy.ts`, `app/layout.tsx`; `tests/unit/csp.test.ts`, and `phase10-security.spec.ts` walks member, owner and trainer screens asserting zero CSP violations. Zod runs `jitless` so it never probes eval.
- **Apps kept out of search engines:** `X-Robots-Tag: noindex, nofollow` on `/m/`, `/t/`, `/admin/`. Hiding a route is not protection: every portal action is checked in Postgres for the signed-in user's gym and role.
- **Edge Function CORS:** only `https://ROOT_DOMAIN` and its gym subdomains (localhost when `ROOT_DOMAIN` is unset); other sites get no CORS headers. `supabase/functions/_shared/http.ts`; `tests/unit/edge-http.test.ts`. `ROOT_DOMAIN` must be set as a function secret (`docs/DEPLOY.md`).
- **Nothing private served:** `/.env*`, `/.git/*`, `package.json`, the lockfile, config files, migrations, the seed and scripts all answer 404; no source maps in `.next/static`. `phase10-security.spec.ts`.
- **Database:** RLS on every table; `anon` may execute only `get_gym_public` and `slug_available`; every `SECURITY DEFINER` function pins `search_path`; the two owner-rights views (`member_status_v`, `staff_directory`) filter by the caller's gym and visibility and refuse `anon`. Cross-gym reads checked with a second gym's owner.
- **Dependencies:** `pnpm audit` reports no known vulnerabilities; run it before each release.
- **No direct table writes (fixed in this audit):** signed-in users could write some tables straight through the API wherever an RLS policy allowed it. That let any staff member create or flip PT sessions (and so change any membership's PT count, even in another gym), and let an owner set the gym's billing `status` or clear the owner PIN without the old one. Now `anon` and `authenticated` hold only `SELECT` on tables and views (`20261209999900_lockdown.sql`, including default privileges for future tables); every write goes through a definer function that checks permissions. The app already wrote only through those functions. `supabase/tests/035_security_audit.sql`.
- **Plans stay in the member's gym (fixed):** `can_write_plan` now requires the member to belong to the plan's gym, so another gym's owner cannot place a plan in your member's app. `20261209003106_security_audit.sql`.
- **A sign-in spray no longer locks everyone out (fixed):** the gym-wide ceiling (300 failures an hour) now holds back only sign-ins that prove nothing. A member on a phone already registered to them, and a lookup of a real staff account, skip it; the per-account (5 per 15 minutes, 15 a day) and per-IP (30 an hour) limits still apply to everyone.
- **Owner sign-in cannot be captured (fixed):** a staff row given the owner's email as its contact email no longer wins the lookup; the account's sign-in email wins, then the phone.
- **Photo uploads under the CSP:** photos are decoded locally (`dataUrlToBlob`), not with `fetch('data:…')`, so `connect-src` stays free of `data:`.
- **Known and accepted (small, inside one gym):** any staff member of a gym can read or replace checklist photos of any of its branches, and expense receipts are scoped by the expenses permission, not by branch; a push endpoint registered by a second person on the same phone moves to them (by design, for shared phones; endpoints are unguessable); the owner dashboard's recent-activity list shows all branches to any staff member who can open it; the client IP used by rate limits comes from `cf-connecting-ip` and must be checked on the real Supabase project (`docs/CHECKS-MANUAL.md` #7).

## Before launch (manual, see `docs/CHECKS-MANUAL.md`)

- Supabase project: PITR backups on (paid plan), auth rate limits, SMTP for staff emails, `pg_cron` and `pg_net` enabled, Vault secrets for push.
- Secrets set only as Edge Function secrets / hosting env, never committed: `SUPABASE_SECRET_KEY`, `VAPID_PRIVATE_KEY`, `SENTRY_DSN`.
- A lawyer reviews `/privacy/` and `/terms/`.
