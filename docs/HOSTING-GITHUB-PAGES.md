# Free hosting: GitHub Pages + Supabase

The web app (member `/m/`, trainer & desk `/t/`, owner `/admin/`) is built as plain files and published by GitHub
Pages. All data, sign-in and push stay on your Supabase project. Cost: nothing, no domain needed.

Your site will be at **`https://<github-username>.github.io/<repository>/`**, for this repository
`https://gptech-ctrl.github.io/gym-pulse/`. Each gym's apps open with its code in the link, for example
`https://gptech-ctrl.github.io/gym-pulse/m/?gym=irontemple`; the phone remembers the gym, so later visits to
`https://gptech-ctrl.github.io/gym-pulse/m/` open the same gym.

The examples below use the repository `gym-pulse`. If you rename it, the path changes with it (the workflow works it
out from the name), and a repository named exactly `<github-username>.github.io` is served at the top of the address
with no path. Use your own address wherever this guide says `https://gptech-ctrl.github.io/gym-pulse`.

## What is different from a normal server host

| | GitHub Pages | Vercel / Cloudflare (see DEPLOY.md) |
|---|---|---|
| Gyms per site | Any number: the gym comes from `?gym=<code>` in the link | Any number, one subdomain each |
| Gym name, colours, logo, theme | Live (loaded in the browser) | Live |
| Home-screen icon and app name | GymPulse's own (one site for every gym) | The gym's own |
| Security headers | Content-Security-Policy as a page tag only; no clickjacking or HSTS headers | Full set |
| `/register/` new-gym sign-up, `/healthz/` | Register works and sends the new gym to `/admin/signin/?gym=<code>`; no health check | Work |
| `/signin/` one sign-in for every gym | Asks who you are and the gym code, then opens `/<app>/signin/?gym=<code>` | Opens the gym's subdomain |
| Repository | Must be **public** (free plan) | Can stay private |

Members and staff see "Gym account paused" as soon as the gym is disabled. Nothing secret is in the repository or the built site: the publishable key is meant
to be public and every table is protected by row-level security.

## 1. The repository

1. Any repository name works. GitHub serves it under `/<repository>/` (here `/gym-pulse/`) and the build puts that
   path in front of every page, file and link.
2. Make it public (Settings → General → Danger zone → Change visibility).
3. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
4. Settings → Secrets and variables → Actions → **Variables** tab → New repository variable, for each of these:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` (Supabase → Project Settings → API) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the **publishable** key (`sb_publishable_…`) or legacy `anon` key. Never the secret / service_role key: the build refuses it. |
   | `NEXT_PUBLIC_GYM_SLUG` | optional: the gym a link without `?gym=` opens, e.g. `irontemple` (step 3 below) |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | optional, the push public key (step 2.4) |
   | `NEXT_PUBLIC_DEMO_GYM_SLUG` | optional: a gym the home page's "See the demo gym" button opens, e.g. a test gym you registered. No button when unset. |
   | `NEXT_PUBLIC_CONTACT_EMAIL` | optional: the email shown under "Contact us" on the home page. support@gympulse.app when unset. |
   | `NEXT_PUBLIC_CONTACT_PHONE` | optional: a phone number with country code, e.g. `+919876543210`. Shows a phone link and a WhatsApp link under "Contact us". Hidden when unset. |
   | `NEXT_PUBLIC_CONTACT_OFFICE` | optional: office address and hours, e.g. `Kochi, Kerala · Mon–Sat, 9 am–7 pm`. Hidden when unset. |

   The support phone and email set in HQ → Platform settings take the place of the two contact variables above, so
   you can change them without rebuilding. Plans and prices on the home page always come live from HQ → Plans.

## 2. Supabase (once)

Install the CLI (`brew install supabase/tap/supabase`), then from the project folder:

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

1. **Extensions:** Database → Extensions → enable `pg_cron` and `pg_net`, then run `supabase db push` again so
   the nightly and push jobs are scheduled.
2. **Auth** → URL Configuration: Site URL `https://gptech-ctrl.github.io/gym-pulse/`, Redirect URLs
   `https://gptech-ctrl.github.io/gym-pulse/**`. Email provider on.
3. **Edge Functions:**

   ```bash
   supabase functions deploy member-signin member-request-code staff-signin staff-invite staff-reset register-gym send-push \
     hq-create-gym hq-invite-admin send-reports
   ```

4. **Push notifications** (optional): make VAPID keys and set them as in DEPLOY.md → "Push notifications"
   (function secrets, Vault secrets). Put the public key in the `NEXT_PUBLIC_VAPID_PUBLIC_KEY` variable.

5. **HQ console** (GymPulse staff): Authentication → Multi-Factor → TOTP enabled; add
   `https://gptech-ctrl.github.io/gym-pulse/hq/reset/` to the redirect URLs; then make the first super admin as in
   DEPLOY.md → "HQ console, billing and scheduled reports" with `CONSOLE_URL=https://gptech-ctrl.github.io/gym-pulse/hq`.
   The console is at `https://gptech-ctrl.github.io/gym-pulse/hq/`. Billing enforcement starts in dry-run (log only).

Do **not** run `supabase/seed.sql` or `supabase/seed-demo.sql` on this project: it is the demo gym with a shared demo password.

## 3. Create your gym

The site needs the gym to exist before it is built. Create it once from your Mac, with the app running locally
against your Supabase project:

1. `.env.local` in the project folder:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
   ```

2. Start it and open `http://localhost:3000/register/`:

   ```bash
   pnpm install && pnpm dev
   ```

3. Register the gym. The code you choose (e.g. `irontemple`) goes in your links: `/m/?gym=irontemple`.
   Optionally set the repository variable `NEXT_PUBLIC_GYM_SLUG` to it, so a link without `?gym=` opens this gym.
4. Switch it on — from the HQ console (Gyms → the gym → Enable gym), or from your Mac (the secret key stays there, never in GitHub):

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co SUPABASE_SECRET_KEY=<secret key> pnpm gym:status <slug> active
   ```

5. Now lock the functions to your site. They accept calls from `localhost` only until this is set, so do it after
   registering. The CORS check uses `ROOT_DOMAIN` (the host only, no path); links in emails use `SITE_URL`
   (the full address, with the path):

   ```bash
   supabase secrets set ROOT_DOMAIN=gptech-ctrl.github.io SITE_URL=https://gptech-ctrl.github.io/gym-pulse
   ```

## 4. Publish

Push to `main`, or Actions → "Publish web app to GitHub Pages" → Run workflow. It takes about three minutes.
Then open:

- Members: `https://gptech-ctrl.github.io/gym-pulse/m/?gym=irontemple`
- Trainers & front desk: `https://gptech-ctrl.github.io/gym-pulse/t/?gym=irontemple`
- Gym admin portal: `https://gptech-ctrl.github.io/gym-pulse/admin/?gym=irontemple`
- GymPulse HQ console (your staff only): `https://gptech-ctrl.github.io/gym-pulse/hq/`

Share these links (or QR codes of them) with each gym. Email links (invites, password resets) carry `?gym=` too.

Each can be installed to the phone's home screen from the browser menu.

Name, colours and logo changes show up straight away; there is nothing to rebuild.

## If something goes wrong

| What you see | Fix |
|---|---|
| Workflow warns "default gym … wasn't found" | `NEXT_PUBLIC_GYM_SLUG` is wrong or the gym doesn't exist yet; links with `?gym=` still work |
| "This gym isn't on GymPulse" | The `?gym=` code in the link is wrong, or the phone has no gym saved yet: open the gym's full link once |
| Workflow: "looks like a SECRET key" | You pasted the secret key. Use the publishable key. |
| Sign-in says "Couldn't reach the server" | `ROOT_DOMAIN` secret missing or wrong (step 3.5), or the functions aren't deployed |
| Email links open the wrong address, or land on a GitHub 404 | `SITE_URL` secret must include the path, e.g. `https://gptech-ctrl.github.io/gym-pulse` (step 3.5), and the Auth URL settings (step 2.2) |
| Pages shows 404 | Settings → Pages source must be "GitHub Actions" |

## Testing the Pages build locally

```bash
NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… PAGES_BASE_PATH=/gym-pulse pnpm build:pages
```

```bash
mkdir -p .static-serve && ln -sfn "$PWD/out" .static-serve/gym-pulse && python3 -m http.server 3100 --directory .static-serve
```

Then open `http://localhost:3100/gym-pulse/m/?gym=<code>`. Automated check against the local stand-in (after building
with the stand-in's URL and key): `pnpm exec playwright test -c playwright.static.config.ts`. It serves the build under
`/gym-pulse/` and opens every page as each role; for a build with no path, run it with `STATIC_BASE=`.
