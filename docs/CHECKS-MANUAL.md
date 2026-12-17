# Checks that need a real phone or a real project

Everything here was out of reach of the automated tests (they run in a headless browser against a local stand-in
for Supabase). Do each one once before the first real gym goes live, and again after big changes to the shells,
the service worker or push.

## 1. Install and push on real phones

Use a real deployment over HTTPS (push and install do not work on plain http, except localhost).

**Android (Chrome):**
- [ ] Open `https://<gym>.gympulse.app/m/`, sign in as a member. The install prompt appears; install it.
- [ ] The home-screen icon and splash use the gym's logo and colours, and the app opens full-screen at `/m/`.
- [ ] Repeat for `/t/` (trainer) and `/admin/` (owner). All three can sit on the same phone as separate apps.
- [ ] Turn on notifications in Profile. From the portal, send an announcement: it arrives with the app closed and
      tapping it opens the right screen.
- [ ] Put the phone in airplane mode: the member app still opens and shows the last-loaded workout and QR.

**iPhone (Safari, iOS 16.4 or later):**
- [ ] Safari shows the "Add to Home Screen" instructions sheet (iOS has no install prompt). Add it.
- [ ] Push can only be turned on from the installed app, not from a Safari tab. Turn it on and repeat the
      announcement test.
- [ ] Check the status bar and the bottom tab bar clear the notch and home indicator, in light and dark.

## 2. Lighthouse

- [ ] Run Lighthouse (mobile) on `/m/`, `/t/` and `/admin/` of the real deployment. Each should pass the
      "Installable" check and score 90+ for Accessibility. Note the Performance score.

## 3. Speed in the field

The local tests measured LCP under 1 s with throttling on a fast machine. Real numbers depend on the host and the network.
- [ ] On a mid-range Android phone on 4G, open the member app cold. The home screen should be usable within
      about 2.5 s. If you add Vercel Speed Insights or similar, watch the 75th-percentile LCP for a week.

## 4. Supabase project

- [ ] **Backups:** turn on point-in-time recovery (Pro plan or higher). Restore a backup to a scratch project once,
      to prove it works.
- [ ] **Email:** set up a custom SMTP sender under Auth settings (the built-in sender is rate-limited and is
      only meant for testing). Send yourself a staff password reset.
- [ ] **Text messages:** if gyms use SMS codes, connect an SMS provider and check one code arrives.
- [ ] **Secrets:** the service key and VAPID private key are set only as Edge Function secrets, never as
      `NEXT_PUBLIC_*` variables. `pnpm check:secrets` on the production build should report nothing.
- [ ] Run the steps in `docs/SECURITY-CHECKLIST.md` against the real project (RLS on for every table, no anon
      access beyond the public gym lookup and slug check).

## 5. Monitoring

- [ ] Set `NEXT_PUBLIC_SENTRY_DSN` (web) and `SENTRY_DSN` (Edge Functions). Trigger one error on purpose and check
      it arrives in Sentry with phone numbers and codes scrubbed.
- [ ] Point an uptime checker at `https://gympulse.app/healthz/`. It answers 200 when the database is reachable
      and 503 when it is not.

## 6. Legal

- [ ] Have a lawyer read `/privacy/` and `/terms/` before charging gyms. The current text is a plain-language draft
      written to match how the app actually handles data (including the member export and delete in the portal),
      not legal advice.

## 7. Two things to confirm on the real Supabase project

- [ ] **Client IP for the register limit:** call the deployed `register-gym` function twice from two different
      networks and check `signin_attempts` (reason `register`) records two different IPs, not one shared proxy IP.
- [ ] **Deleting a member's personal data:** on a scratch member, use Members → Privacy → Delete personal data and
      check it completes (it deletes the member's sign-in account from `auth.users`).

## 8. GST tax invoice

- [ ] Before a gym turns GST on, have a chartered accountant look at one tax invoice (Settings → Tax (GST) on,
      collect a payment, open the receipt) and one month's Reports → GST summary CSV, and confirm the wording,
      the SAC code and the CGST/SGST split suit their filing.

## 9. HQ console and billing (Update 1.1)

- [ ] On the live project, Authentication → Multi-Factor has TOTP on. Run `scripts/hq-first-admin.ts` once, open the
      email link, choose a password, scan the QR code with a real authenticator app (Google Authenticator, 1Password,
      Authy) and sign in to `/hq/`. A wrong 6-digit code is refused; the right one opens Overview.
- [ ] Leave the console idle for 30 minutes: it signs out. Sign in again on a second device and check both work.
- [ ] Add a test gym from Gyms → Add gym: the gym admin gets the invite email and its link opens the gym admin
      portal for that gym (`?gym=` in the link on GitHub Pages).
- [ ] Disable the test gym: a member on a real phone sees "App paused" (web and the Flutter app); enable it again
      and they can carry on.
- [ ] Billing enforcement stays in dry run for the first billing cycle. Read HQ → Audit for `would.*` entries (what the job would have done)
      each morning; turn dry run off in HQ → Settings only when they match what you expect.
- [ ] Report emails: with `RESEND_API_KEY` and the `send_reports_url` Vault secret set, schedule "Email me" for
      Daily attendance on the test gym. The next evening an email arrives with an Excel file that opens in Excel /
      Google Sheets and a PDF that opens on a phone. Check the numbers against the Reports page.
