// Builds the web app as plain files for GitHub Pages (out/). No server there, so:
//  - one site serves every gym: each page picks its gym from ?gym= in the link (remembered on the phone), so
//    NEXT_PUBLIC_GYM_SLUG is optional and only names the gym a bare link opens; install icons are GymPulse's own,
//  - the request proxy (proxy.ts), the health check and the developer pages are left out of this build,
//  - security headers become a <meta> Content-Security-Policy (see app/layout.tsx).
// The normal server build (pnpm build) is untouched.
import { execSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const need = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
const missing = need.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing ${missing.join(', ')}. Set them as repository variables (Settings → Secrets and variables → Actions → Variables).`);
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '');
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const slug = process.env.NEXT_PUBLIC_GYM_SLUG?.toLowerCase() || '';
if (/^sb_secret_|service_role/.test(key)) {
  console.error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY looks like a SECRET key. Use the publishable (anon) key: it ships to every browser.');
  process.exit(1);
}

// Optional default gym: warn (don't stop) if it can't be found, so a typo is noticed.
if (slug) {
  const r = await fetch(`${url}/rest/v1/rpc/get_gym_public`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_slug: slug }),
  }).catch((e) => ({ ok: false, status: 0, statusText: String(e), json: async () => null }));
  const gym = r.ok ? await r.json() : null;
  if (!gym) console.warn(`Warning: default gym "${slug}" wasn't found at ${url} (${r.status} ${r.statusText ?? ''}). Links with ?gym= still work.`);
}
// GitHub Pages serves <owner>.github.io at the top of its address and every other repository under /<repo>/.
// PAGES_BASE_PATH is that path ('/gym-pulse'), or empty for a site at the top (the workflow works it out).
const basePath = (process.env.PAGES_BASE_PATH ?? '').trim().replace(/\/+$/, '').replace(/^(?=[^/])/, '/');
if (basePath && !/^(\/[A-Za-z0-9._-]+)+$/.test(basePath)) {
  console.error(`PAGES_BASE_PATH "${basePath}" isn't a plain path like /gym-pulse.`);
  process.exit(1);
}
console.log(`Building GitHub Pages site${basePath ? ` at ${basePath}/` : ''}${slug ? ` (default gym: ${slug})` : ''}`);

const aside = '.pages-build-aside';
const moved = ['proxy.ts', 'app/healthz', 'app/dev'].filter((p) => existsSync(p));
// Files written once at build time: their handlers use the generic GymPulse name and colours in this mode, and a
// static export needs them marked static (a literal Next can't take from a setting, so it's added here only).
const pinned = ['app/m/manifest.webmanifest/route.ts', 'app/t/manifest.webmanifest/route.ts', 'app/admin/manifest.webmanifest/route.ts', 'app/icons/[app]/[size]/route.tsx'];
const keep = (p) => join(aside, `${p.replaceAll('/', '__')}.orig`);
mkdirSync(aside, { recursive: true });
try {
  for (const p of moved) renameSync(p, join(aside, p.replaceAll('/', '__')));
  for (const p of pinned) { copyFileSync(p, keep(p)); appendFileSync(p, "\nexport const dynamic = 'force-static';\n"); }
  rmSync('out', { recursive: true, force: true });
  execSync('pnpm sw:build && next build', { stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_STATIC_SITE: '1', NEXT_PUBLIC_DEV_PAGES: '', NEXT_PUBLIC_BASE_PATH: basePath } });
  writeFileSync('out/.nojekyll', ''); // serve the _next/ folder as is
} finally {
  for (const p of pinned) if (existsSync(keep(p))) copyFileSync(keep(p), p);
  for (const p of moved) renameSync(join(aside, p.replaceAll('/', '__')), p);
  rmSync(aside, { recursive: true, force: true });
}
console.log('Done: out/ is ready for GitHub Pages.');
