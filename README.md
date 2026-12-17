# GymPulse

Gym management as three installable web apps (PWAs), branded per gym:

- **Member app** `/m/` — check in by QR, today's workout and diet, progress, membership and renewals, PT booking, events, inbox.
- **Trainer app** `/t/` — shift check-in and checklists, today's PT and PT requests, PT hours, calls, members, plan builder, codes.
- **Owner portal** `/admin/` — dashboard, members, fees and receipts, app codes, approvals, attendance, plans,
  leads, retention, announcements, feedback, events, staff, expenses, reports (with a GST summary), activity, settings
  (including ID numbers per branch and optional GST tax invoices).
- **Public site** `/` — landing, **Register your gym** (GymPulse activates the account after the sale), privacy policy, terms.

Each gym is a tenant on its own subdomain (`irontemple.gympulse.app`); every table is protected by Postgres
row-level security. The full product spec is `docs/BUILD-SPEC.md`; the clickable prototype is `docs/prototype/`.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 · Supabase (Postgres 16, Auth,
Storage, Edge Functions) · Serwist service workers · Zod · Vitest · Playwright · pgTAP.

## Layout

```
app/                 routes: (site) pages, m/, t/, admin/ — each app has (public) and (app) route groups
components/          ui/ (design system), shell/ (PWA shell, install, push), member/, trainer/, portal/, auth/, site/
lib/                 auth, data (RPC + offline cache + outbox), pwa (manifest, push, QR, share), tenant, money, dates
worker/sw.ts         service worker source (built per app into public/{m,t,admin}/sw.js)
supabase/migrations  schema, RLS, RPCs (the lockdown migration runs last)
supabase/functions   Edge Functions; handlers live in _shared/ and also run in Node for local tests
supabase/tests       pgTAP tests
scripts/standin      local stand-in for Supabase's REST, Auth, Storage and Functions (no Docker needed)
tests/unit, tests/e2e
docs/                spec, decisions, deploy guide, security checklist, manual checks
```

## Run it locally

Needs Node 22+, pnpm 10, PostgreSQL 16 (with pgTAP for the database tests) and, for the function type check, Deno 2.

```bash
pnpm install
```

Start Postgres on port 54322 with its socket in `/tmp` (or set `PGHOST`/`PGPORT`), then load the schema and the demo gym:

```bash
pnpm db:reset
```

Run the local Supabase stand-in (port 54321) and the app:

```bash
pnpm standin
```

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(node scripts/standin/keys-cli.ts anon) pnpm dev
```

Open `http://localhost:3000/m/?gym=irontemple` (member), `/t/` (trainer) or `/admin/` (portal). Without any
Supabase settings the apps still build and show "Not connected yet".

**Demo gym (local only, from `supabase/seed.sql`):** member Aparna R. `9446022871`, code `418203`; owner Anand
`9847000001`; trainer Neethu S. `9048077351`. All demo staff share the local password in `supabase/seed.sql`, and the
demo owner PIN is set there too. Never load the seed into a real project.

You can also use the Supabase CLI (`supabase start`) instead of the stand-in; the migrations and functions are the same.

## Tests

```bash
pnpm lint && pnpm typecheck && pnpm test
```

```bash
pnpm check:functions
```

```bash
pnpm test:db
```

```bash
pnpm build:e2e && pnpm check:secrets && pnpm test:e2e
```

Playwright starts the stand-in and the production build itself, and every test starts from a fresh copy of the
demo database. It runs a phone project (iPhone-size, light and dark) and a desktop project.

## Docs

- `docs/DECISIONS.md` — product and technical decisions, phase by phase, in plain words.
- `docs/DEPLOY.md` — setting up Supabase, the web host, push, monitoring and backups.
- `docs/SECURITY-CHECKLIST.md` — the spec's security checklist, with where each rule is enforced and tested.
- `docs/CHECKS-MANUAL.md` — what still needs a real phone or a real Supabase project before launch.
