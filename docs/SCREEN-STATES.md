# Screen states — GymPulse web app (member `/m/`, trainer & desk `/t/`, owner `/admin/`)

A screen isn't done until all ten states below are built. A state is skipped only where it can't happen, and the reason is written down: in a comment at the top of each page component, and in the per-app tables:

- [docs/states/member.md](states/member.md)
- [docs/states/trainer.md](states/trainer.md)
- [docs/states/owner.md](states/owner.md)

## Shared pieces

| Piece | File | Does |
|---|---|---|
| `Loaded` | `components/portal/Page.tsx` | Every load state of a page from one `useRpc` answer:<br>• a skeleton shaped like the page<br>• slow progress after 3 s, with **Show saved copy**<br>• `empty` (why + one step)<br>• error (what + fix + **Retry** + another way)<br>• offline (the saved copy stays, plus `offlineNote`, what still works)<br>• permission denied (why + **Go to the home page**)<br>• session expired |
| `EmptyState`, `Skeleton`, `ErrorState`, `LoadError`, `NoAccessState`, `SlowNotice`, `NoResults`, `doneText` | `components/ui/States.tsx` | The state components. |
| `errorCopy`, `explainLoad`, `fieldOf` | `lib/data/copy.ts` | Wording for every error code: what happened and what to do. An unknown code gives "The server turned this down (code)…", never a bare "Something went wrong". `fieldOf` maps a server code to the form field it belongs to, so the message sits under that field. |
| `suggestFixes` | `lib/states/search.ts` | "Did you mean…" from known names (edit distance), and phone numbers without +91 or spaces. |
| Outboxes | `components/member/outbox.ts`, `components/trainer/outbox.ts` | Actions that can wait are kept on the device offline and sent when back online. |
| Session expiry | `lib/states/expiry.ts`, `lib/states/drafts.ts`, `components/shell/DraftRestorer.tsx`, `components/auth/AuthGate.tsx` | See state 8 below. |
| Preview switch | `lib/states/preview.ts`, `components/shell/PreviewBadge.tsx` | `?state=…`, dev only. |

## The ten states

1. **Empty**: why it's empty, then one button.
2. **Loading**: a skeleton in the page's shape. Never a lone spinner.
3. **Error**: what went wrong and how to fix it, plus **Retry** and another way (reload, call the gym, go home).
4. **Offline**: what was loaded stays, with a banner saying what still works. Actions that can wait (sets, meal ticks, water, checklist ticks) are queued and sent later. Actions that can't wait (money, bookings, new members, staff) say why and what to do instead.
5. **Slow network**: after 3 s, real steps and the seconds so far. The lighter option is **Show saved copy**: the last version saved on this device, shown while the fresh one loads.
6. **No results**: "Did you mean…" fixes, plus other searches (by phone, clear filters, All branches, add new). Never a dead end.
7. **Permission denied**:
   - A role without the permission gets a page saying why, who to ask, and a link home.
   - The camera explains why it's needed, how to allow it, and the manual way.
8. **Session expired**: when the server says the session is over (`PGRST301`/`PGRST303`, revoked or expired token), or when a call is refused because the client had to drop a session it couldn't renew:
   - The form fields on the page are saved. Passwords, PINs and files are never saved.
   - The offline outbox is left alone.
   - The device signs out and goes to `signin/?expired=1&next=<page>`, which explains what happened.
   - Choosing "Sign out" yourself goes to plain `signin/`, with no way back, so the next person on the phone doesn't land on your page.
   - After sign-in you return to that page, which must be in the same app; other sites and auth pages are refused. If it's the same account, the fields are filled back in.
   - A different account never gets the draft, and drafts are dropped after a day.
9. **Form validation**: the message sits under the wrong field (the `error` prop on `Input`/`Textarea`/`Select`) and says how to fix it. What was typed is kept.
10. **Success**: a toast says what was done and what happens next (`doneText`).

## Preview a state (dev only)

Add `?state=<name>` to any page:

```
http://localhost:3000/admin/members/?state=no-results
```

Names: `empty`, `loading`, `error`, `offline`, `slow` (or `slow-network`), `no-results`, `permission-denied`, `session-expired`, `validation`, `success`.

- The state stays on while you click around in that tab, and a badge shows it. `?state=off` (or the badge's **off**) turns it off.
- It changes what the data layer answers, so each page shows its real handling:
  - offline, error, permission-denied: reads fail that way.
  - loading: reads never finish.
  - slow: reads wait 8 s.
  - session-expired: the first call says the session is over.
  - empty: reads keep their shape with every list emptied.
  - no-results: search reads come back empty.
- **Actions are never sent to the server in a preview.** With `success` they pretend to work, so you see each success message; with `validation` they're refused as invalid.
- To see field-level validation, submit a form with a field left empty or wrong.
- The switch exists only when `NODE_ENV !== 'production'` (`pnpm dev`) or in test builds made with `NEXT_PUBLIC_DEV_PAGES=1` (`pnpm build:e2e`). Never set that variable on a real deployment.

## Trigger each state for real

| State | How |
|---|---|
| Empty | Use a new gym, or a member/staff account with nothing yet (no plan, no payments, no leads, no announcements). |
| Loading | Open any page. To see it longer, Chrome DevTools → Network → throttling "Slow 3G". |
| Error | Stop the backend (Supabase / the local stand-in `pnpm standin`) and open a page this browser hasn't opened before. |
| Offline | Open a page, then DevTools → Network → **Offline** (or Airplane mode on a phone), and reload or move between pages you've opened before. As a member, tick a set or a meal: it's queued, and sent when you go back online. |
| Slow network | DevTools → Network → "Slow 3G" (or a custom profile with 10 s latency). After 3 s you get the steps; **Show saved copy** appears on pages this browser has opened before. |
| No results | Search members, leads, activity or expenses for a misspelt name (e.g. "Aparan") or a phone number with +91 and spaces. |
| Permission denied | Sign in as a desk or trainer account and open an owner-only page (e.g. `/admin/billing/`, `/admin/staff/`). Camera: block the camera for the site in the browser and open check-in, or the checklist sticker scan. |
| Session expired | Signed in, with a form half filled: revoke the session in the database (`delete from auth.sessions where user_id = '<id>';`). On a test project set Auth → JWT expiry to 60 s so the browser has to renew soon; after a minute the renewal fails, the client drops the session, and the next save is refused. Then save the form: you go to sign-in with the notice, and after signing in you're back on the page with your typing filled in. |
| Form validation | Submit any form with a field empty or wrong (a 9-digit phone, a 5-digit gym code, an amount of 0). |
| Success | Record a payment, add a member, book PT, send an announcement, tick a checklist task, check in. |
