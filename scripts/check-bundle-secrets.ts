// BUILD-SPEC §18: the secret key must never reach a client bundle. Scans the built browser files (and the service
// workers) for service-role JWTs, sb_secret_ keys and the values of secret env vars. Exit 1 on any finding.
// Usage: node scripts/check-bundle-secrets.ts [dir ...]   (default: .next/static public)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Finding = { file: string; what: string };

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
const SB_SECRET = /sb_secret_[A-Za-z0-9_-]{16,}/;
const TEXT = /\.(js|mjs|cjs|json|html|txt|map|css|webmanifest)$/;

function* files(dir: string): Generator<string> {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (TEXT.test(n)) yield p;
  }
}

function jwtRole(token: string): string | null {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

export function scanForSecrets(dirs: string[], secretValues: Record<string, string | undefined> = {}): Finding[] {
  const values = Object.entries(secretValues).filter(([, v]) => v && v.length >= 16) as [string, string][];
  const out: Finding[] = [];
  for (const dir of dirs) {
    for (const file of files(dir)) {
      const body = readFileSync(file, 'utf8');
      for (const m of body.matchAll(JWT)) if (jwtRole(m[0]) === 'service_role') out.push({ file, what: 'service_role JWT' });
      if (SB_SECRET.test(body)) out.push({ file, what: 'sb_secret_ key' });
      for (const [name, v] of values) if (body.includes(v)) out.push({ file, what: name });
    }
  }
  return out;
}

if (process.argv[1]?.endsWith('check-bundle-secrets.ts')) {
  const dirs = process.argv.slice(2).length ? process.argv.slice(2) : ['.next/static', 'public'];
  const { SERVICE_KEY, VAPID_PRIVATE_KEY } = await import('./standin/keys.ts');
  const env = process.env;
  const found = scanForSecrets(dirs, {
    SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
    VAPID_PRIVATE_KEY: env.VAPID_PRIVATE_KEY, SENTRY_AUTH_TOKEN: env.SENTRY_AUTH_TOKEN,
    'stand-in service key': SERVICE_KEY, 'stand-in VAPID private key': VAPID_PRIVATE_KEY,
  });
  for (const f of found) console.error(`SECRET IN BUNDLE: ${f.what} in ${f.file}`);
  if (found.length) process.exit(1);
  console.log(`No secrets in ${dirs.join(', ')}`);
}
