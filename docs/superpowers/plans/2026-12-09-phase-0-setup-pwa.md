# Phase 0 — Setup and PWA Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app with design tokens, UI primitives, tenant resolution, theme switching and three independently installable PWAs (`/m`, `/t`, `/admin`).

**Architecture:** One Next.js App Router project. Tenant slug resolved in `middleware.ts` from host / `?gym=` / env. Each app scope has its own manifest route, icon route, and a Serwist-built service worker registered with that scope. A demo data module provides gym branding until Supabase exists.

**Tech Stack:** Next.js 16, React 19, TS 6 strict, Tailwind 4, Serwist 9, Vitest 5, Playwright 1.63.

**Spec:** `docs/BUILD-SPEC.md` (§2, §3, §4, §5, §10, §17 Phase 0) and `docs/superpowers/specs/2026-12-09-gympulse-build-design.md`.

## Global Constraints
- Tokens exactly as §5 table (light on `:root`, dark on `html.dark`).
- Headings Barlow Condensed 700/800 uppercase; body Inter.
- `min-height: 100dvh`, `viewport-fit=cover`, fixed bottom nav with `bottom: max(12px, env(safe-area-inset-bottom))`.
- Tap targets ≥ 44px; inputs font ≥ 16px.
- Money integer paise, `Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})`; dates like "Wed 9 Dec"; gym timezone default `Asia/Kolkata`.
- Manifest `id` = `/{app}/?gym={slug}`, `scope` = `/{app}/`, `start_url` = `/{app}/?source=pwa`.
- Service worker never caches Supabase REST/RPC (network-only); navigation fallback = app-styled offline page.
- Install sheet: Android/iPhone/Computer tabs; "Continue in browser" snoozes 7 days; hidden when `display-mode: standalone` or `navigator.standalone`.

## Review Focus
- Unknown gym slug → "This gym isn't on GymPulse" page, not a crash (test in Task 2).
- Slug with uppercase / invalid characters from `?gym=` → rejected by `^[a-z0-9-]{3,30}$` (test in Task 2).
- Theme "auto" follows `prefers-color-scheme` and no flash of wrong theme on load (inline head script; Playwright in Task 6).
- Install snooze persisted per app (snoozing `/m` doesn't snooze `/admin`) (unit test in Task 5).
- Offline navigation inside each scope shows that app's offline page (Playwright in Task 6).

---

### Task 1: Project scaffold + utilities
**Files:** `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `.prettierrc`, `.env.example`, `lib/env.ts`, `lib/money.ts`, `lib/dates.ts`, `tests/unit/money.test.ts`, `tests/unit/dates.test.ts`, `vitest.config.ts`
**Produces:** `formatINR(paise: number): string`; `formatDay(d: Date, tz?: string): string` ("Wed 9 Dec"); `todayInTz(tz: string, now?: Date): string` (YYYY-MM-DD); `env` (Zod-parsed public env).
- [ ] Tests: `formatINR(12500000) === '₹1,25,000.00'` or no-decimals variant `formatINR(150000,{whole:true}) === '₹1,500'`; `formatDay(new Date('2026-12-09T05:00:00Z'),'Asia/Kolkata') === 'Wed 9 Dec'`; `todayInTz('Asia/Kolkata', new Date('2026-12-09T20:00:00Z')) === '2026-12-10'`.
- [ ] Run failing → implement → `pnpm vitest run` passes → `pnpm tsc --noEmit` clean → commit.

### Task 2: Tenant resolution + middleware + gym-not-found page
**Files:** `lib/tenant.ts`, `middleware.ts`, `lib/demo/gyms.ts`, `lib/gym-public.ts`, `app/not-found-gym/page.tsx`, `tests/unit/tenant.test.ts`
**Produces:** `resolveSlug({host, searchGym, cookieGym, rootDomain, devSlug}): string | null`; `isValidSlug(s): boolean`; `getGymPublic(slug): Promise<GymPublic | null>` (demo source now, `get_gym_public` RPC in Phase 1). `GymPublic = {slug,name,shortName,tagline,logoUrl,memberColor,trainerColor,memberTheme,trainerTheme,weeklyOff,devicesPerCode,timezone}`.
- [ ] Tests: `irontemple.gympulse.app` → `irontemple`; `gympulse.app` → null; `localhost:3000` + devSlug → devSlug; `?gym=powerhouse` beats cookie; `?gym=Bad_Slug` → falls through; `www` → null.
- [ ] Middleware sets `x-gym-slug` request header + `gym` cookie when from `?gym=`; app layouts call `getGymPublic` and render not-found-gym when null.

### Task 3: Design tokens, fonts, theme
**Files:** `app/globals.css`, `app/layout.tsx`, `lib/theme.ts`, `components/shell/ThemeSwitch.tsx`, `components/shell/ThemeScript.tsx`, `tests/unit/theme.test.ts`
**Produces:** `resolveTheme(pref: 'light'|'dark'|'auto', systemDark: boolean): 'light'|'dark'`; `getStoredTheme(app)`/`setStoredTheme(app, pref)` (key `gp-theme-{app}`); `<ThemeSwitch app>` segmented Light/Dark/Auto.
- [ ] Tests for `resolveTheme` (4 cases) and storage key per app.

### Task 4: UI primitives + `/dev/ui`
**Files:** `components/ui/*.tsx` (Card, Button, ChipGroup, Segmented, SwitchRow, Tag, Input, Select, DateInput, Sheet, Modal, Toast, Avatar, Stat, Bars, Donut, Table, EmptyState, Skeleton), `app/dev/ui/page.tsx`
**Produces:** Button `variant: 'primary'|'soft'|'line'|'volt'|'red'`, `size?: 'sm'`; Tag `tone: 'green'|'orange'|'red'|'violet'|'sky'|'grey'`; `statusTone(status)` in `lib/status.ts` mapping Active→green, Expiring→orange, Fee due→red, In grace→orange, Inactive→grey, Frozen→sky.
- [ ] Gallery renders every component with the theme switch.

### Task 5: PWA — manifests, icons, service workers, install, offline, update
**Files:** `lib/pwa/manifest.ts`, `app/{m,t,admin}/manifest.webmanifest/route.ts`, `app/icons/[app]/[size]/route.tsx`, `worker/sw.ts` (shared source), build of `public/{m,t,admin}/sw.js`, `lib/pwa/register.ts`, `lib/pwa/install.ts`, `components/shell/InstallPrompt.tsx`, `components/shell/UpdateToast.tsx`, `app/{m,t,admin}/offline/page.tsx`, `app/{m,t,admin}/layout.tsx`, `app/{m,t,admin}/page.tsx` (placeholders), `tests/unit/manifest.test.ts`, `tests/unit/install.test.ts`
**Produces:** `buildManifest(app: AppKind, gym: GymPublic): WebAppManifest`; `detectPlatform(ua): 'android'|'ios'|'ios-other-browser'|'in-app'|'desktop'`; `isSnoozed(app, now)` / `snooze(app, now)` (7 days, key `gp-install-snooze-{app}`).
- [ ] Manifest tests: id/scope/start_url per app; names `Iron Temple Fitness`/`Iron Temple Coach`/`Iron Temple Admin`; theme_color = gym colour; icons 192, 512, 512 maskable; shortcuts per §10.2.
- [ ] Install tests: platform detection for Android Chrome, iPhone Safari, CriOS, WhatsApp/Instagram UA, desktop Chrome; snooze per app expires after 7 days.
- [ ] SW: precache shell + offline page, static cache-first, images SWR, supabase network-only, navigation fallback `/{app}/offline`. Served at `/{app}/sw.js` with `Service-Worker-Allowed` not needed (inside scope).

### Task 6: Phase 0 checks (Playwright)
**Files:** `playwright.config.ts`, `tests/e2e/phase0.spec.ts`
- [ ] `/dev/ui` screenshots in light + dark, no console errors.
- [ ] For each app: manifest link resolves, JSON valid, distinct ids; `navigator.serviceWorker` registration scope ends with `/{app}/`; go offline → navigate to an uncached in-scope URL → offline page text visible.
- [ ] Auto theme with `colorScheme: 'dark'` → `html.dark` present on first paint.
- [ ] `pnpm build` passes; `pnpm lint` clean. Write `docs/DECISIONS.md` entries. Commit.
