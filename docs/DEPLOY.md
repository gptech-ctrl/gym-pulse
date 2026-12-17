# Deploying GymPulse

Production runs on a Supabase project (database, auth, storage, Edge Functions) and a Next.js host (Vercel or
any Node host). Gyms live on subdomains of one root domain: `irontemple.gympulse.app`.

## 1. Supabase project

1. Create a project (region: Mumbai, `ap-south-1`). Note the project ref, URL, publishable key and secret key.
2. **Database:** link and push the migrations (they run in file order; `20261209999900_lockdown.sql` must stay last):

   ```bash
   supabase link --project-ref <ref>
   supabase db push
   ```

   Do **not** run `supabase/seed.sql` in production: it is the local demo gym with a shared demo password.
3. **Auth** (Dashboard → Authentication):
   - Site URL `https://gympulse.app`; redirect URLs `https://*.gympulse.app/**`.
   - Email provider on, "Confirm email" on (owners registering are confirmed by the function itself).
   - SMTP: your own sender (staff invites and password resets are emailed). The default Supabase sender is rate-limited.
   - JWT expiry 3600 s or less (see *Signing people out* below).
   - Hooks → Password verification attempt → Postgres function `public.hook_password_verification_attempt`.
4. **Storage:** the migrations create the buckets and their policies. Nothing to click.
5. **Extensions:** enable `pg_cron` and `pg_net` (Database → Extensions), then re-run `supabase db push` or the
   two `do $$ … $$` blocks at the end of `20261209002500_cron.sql` and `20261209002700_push.sql` so the jobs are scheduled.
6. **Backups:** turn on Point-in-Time Recovery (Pro plan add-on, Database → Backups). Daily backups alone lose up to a day.

## 2. Edge Functions

```bash
supabase secrets set ROOT_DOMAIN=gympulse.app VAPID_PUBLIC_KEY=<…> VAPID_PRIVATE_KEY=<…> VAPID_SUBJECT=mailto:support@gympulse.app SENTRY_DSN=<optional>
supabase functions deploy member-signin member-request-code staff-signin staff-invite staff-reset register-gym send-push \
  hq-create-gym hq-invite-admin send-reports
```

`SUPABASE_URL`, the keys and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions by Supabase. `verify_jwt` per
function is set in `supabase/config.toml` (public ones check their own input and rate limits).

## 3. Web app

Environment variables (see `.env.example`):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable (anon) key |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `gympulse.app` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | VAPID public key (same as the function secret) |
| `NEXT_PUBLIC_SENTRY_DSN` | optional, browser error reports |

Never set `SUPABASE_SECRET_KEY` on the web host: the web app does not need it, and CI fails the build if a secret
appears in the browser bundle (`pnpm check:secrets`).

Build command `pnpm build` (it builds the service workers first), start command `pnpm start`.

**Domains:** add `gympulse.app` and the wildcard `*.gympulse.app` to the host, with DNS `A`/`CNAME` records for
both. Each gym's subdomain works as soon as the gym registers.

## 4. Monitoring

- **Errors:** set `NEXT_PUBLIC_SENTRY_DSN` (web) and `SENTRY_DSN` (functions). Reports carry the page path and the
  error only; phone numbers and 6-digit codes are removed before sending.
- **Uptime:** point an uptime monitor (Better Stack, UptimeRobot, …) at `https://gympulse.app/healthz/` every
  minute. It answers `200 {"ok":true,"db":true}` when the web app can reach the database, `503` otherwise.
- **Jobs:** `select * from cron.job_run_details order by start_time desc limit 20;` shows the nightly status job,
  scheduled announcements and push delivery.

## 5. Running a gym account

- GymPulse is sold to gyms directly; there is no trial. A gym signs up at `https://gympulse.app/register/` and starts
  **pending**: the owner can sign in and set up branches, plans, staff, ID formats and GST, while members and trainers
  are told the gym isn't open on GymPulse yet.
- Since Update 1.1 gyms are run from the **HQ console** at `/hq/` (see *HQ console* below): add a gym, change its
  plan, record payments, make it read-only or disable it. Every action is written to the platform audit log.
- The older command-line switch still works (it keeps the new status in step) but writes no audit entry; prefer the console.
  After the sale, switch it on (and later pause it if needed) from your computer with the service key:

  ```bash
  NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co SUPABASE_SECRET_KEY=<service key> pnpm gym:status <slug> active
  ```

  Use `paused` to pause a gym: members and staff see "Gym account paused" and the owner sees the billing page.
  Nothing is deleted. Each change is written to the gym's activity log.
- Member data requests are handled by the owner in the portal (member → Privacy). Deleting personal data clears
  the photo path but Supabase does not let SQL delete Storage files; remove leftovers from the `members`
  bucket with the Storage API or Dashboard if needed.

## 6. Signing people out

"Sign out of all devices" (staff) and the nightly job for members whose plan has ended delete rows from
`auth.sessions` and `auth.refresh_tokens` (`auth_revoke_sessions`). On current Supabase projects the `postgres`
role may do this. If your project refuses it (`permission denied for table sessions`), sign-out still takes
effect when the current access token expires, so keep the JWT expiry at an hour or less.

## Push notifications (Phase 7)

Push is sent by the `send-push` Edge Function. A pg_cron job calls it every 15 seconds; it claims queued
notifications from `push_queue`, sends them with Web Push (VAPID), and reports what happened.
If any step below is missing, notifications still appear in the in-app inbox; only the phone push is lost.

1. **Make VAPID keys** (once; keep the private key secret):

   ```bash
   node scripts/standin/keys-cli.ts vapid-new
   ```

   Or any Web Push key generator (P-256, base64url). Changing them later makes every saved
   subscription stop working until people turn push on again.

2. **Front end** (Vercel or wherever Next runs): `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>`.

3. **Edge Function secrets:**

   ```bash
   supabase secrets set VAPID_PUBLIC_KEY=<public key> VAPID_PRIVATE_KEY=<private key> VAPID_SUBJECT=mailto:support@gympulse.app
   ```

   Then deploy: `supabase functions deploy send-push` (`verify_jwt = false` is set in `supabase/config.toml`;
   the function itself only accepts the service role key). Without the VAPID secrets it answers 500
   and logs `send-push: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set`.

4. **Extensions:** enable `pg_cron` and `pg_net` (Dashboard → Database → Extensions). The migration
   schedules the job `gympulse-send-push` when pg_cron is present.

5. **Vault secrets** the cron job reads (SQL editor, as postgres):

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-push', 'send_push_url');
   select vault.create_secret('<service role / secret key>', 'service_role_key');
   ```

6. **Check:** turn push on in the member app, then post an announcement from the portal. In SQL,
   `select id, attempts, next_at from push_queue order by id desc limit 5;` shows rows still waiting
   (sent rows are removed; a row is dropped after 5 failed attempts). `select * from cron.job_run_details order by start_time desc limit 5;` shows the job.

## HQ console, billing and scheduled reports (Update 1.1)

The console at `/hq/` is for GymPulse staff only. It has its own sign-in, needs two-step sign-in (an authenticator
app) for everyone, signs out after 30 minutes idle and after 12 hours at most.

1. **Turn on authenticator apps:** Dashboard → Authentication → Multi-Factor → TOTP **enabled** (enroll and verify).
   Without it nobody can finish signing in to the console.
2. **Redirect URL:** add `https://<site>/hq/reset/` to Auth → URL Configuration (invite and reset links open it).
3. **First super admin** (once, from your computer; the secret key stays in your shell):

   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=<secret key> CONSOLE_URL=https://<site>/hq \
     node scripts/hq-first-admin.ts "Your Name" you@example.com
   ```

   It refuses if an HQ admin already exists. The email link opens `/hq/reset/` to choose a password (12+ characters);
   the console then asks you to set up the authenticator. Invite everyone else from the console (Admins).
4. **Billing jobs** (scheduled by the migrations when `pg_cron` is on; times are UTC):

   | Job | When (IST) | What |
   |---|---|---|
   | `gympulse-hq-invoices` | 05:45 daily | raises each gym's renewal invoice 7 days before it is due (skips disabled gyms and ones already invoiced); the plan's current price, limits and features apply from that invoice |
   | `gympulse-hq-reminders` | 09:00 daily | logs a reminder 7, 3 and 1 days before an open invoice is due, in the audit log; it sends no email itself (Send reminder in the console opens one) |
   | `gympulse-hq-overdue` | 00:15 daily | moves unpaid gyms: overdue → read-only → disabled (days in HQ → Settings) |
   | `gympulse-checkins-daily` | every 15 min | refreshes the daily check-in totals used by reports |
   | `gympulse-send-reports` | hourly at :05 | emails the reports gym admins scheduled |

   They run in this order each day: invoices, reminders, then the overdue step that night.
5. **Dry run:** HQ → Settings → "Only log what enforcement would do" starts **on** (`enforce_dry_run`). While it is on,
   the overdue job writes what it would change to the audit log (`would.overdue`, `would.read_only`, `would.disable`) and changes nothing. Watch the audit log for a
   billing cycle, then turn it off.
6. **Report emails** (optional; without them "Email me" saves the schedule but nothing is sent):

   ```bash
   supabase secrets set RESEND_API_KEY=<key> REPORTS_FROM="GymPulse Reports <reports@your-domain>"
   ```

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-reports', 'send_reports_url');
   -- 'service_role_key' is the same Vault secret push uses; create it if push is not set up.
   ```

   `verify_jwt = false` for `send-reports` is in `supabase/config.toml`; the function checks the service key itself.
7. **Demo data:** `supabase/seed-demo.sql` (HQ admins with demo authenticator secrets, 7 more gyms, invoices, a year
   of audit history) is for local use only and refuses to run on a hosted project. Never load it in production.
