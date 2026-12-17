import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const cfg = readFileSync('supabase/config.toml', 'utf8');
const fns = readdirSync('supabase/functions').filter((d) => !d.startsWith('_') && statSync(`supabase/functions/${d}`).isDirectory());
const jwt = (fn: string) => cfg.match(new RegExp(`\\[functions\\.${fn}\\]\\s*\\nverify_jwt\\s*=\\s*(true|false)`))?.[1];

describe('supabase/config.toml', () => {
  it.each(fns)('%s has an explicit verify_jwt setting', (fn) => {
    expect(jwt(fn)).toBeDefined();
  });
  // Called by pg_cron with the secret key, which is not a JWT on current projects: the gateway must not check it.
  it.each(['send-push', 'send-reports'])('%s skips the gateway JWT check (it checks the service key itself)', (fn) => {
    expect(jwt(fn)).toBe('false');
  });
  // Deploying bundles each function on Supabase's servers: bare imports ('@supabase/supabase-js', 'zod') resolve only
  // through the shared import map, which newer CLIs don't pick up unless each function names it.
  it.each(fns)('%s names the shared import map, and the file exists', (fn) => {
    const block = cfg.split(new RegExp(`\\[functions\\.${fn}\\]`))[1]?.split(/\n\[/)[0] ?? '';
    const map = block.match(/import_map\s*=\s*"([^"]+)"/)?.[1];
    expect(map).toBe('./functions/deno.json');
    expect(statSync(`supabase/${map}`).isFile()).toBe(true);
  });
  // Called from the HQ console with the signed-in admin's token.
  it.each(['hq-create-gym', 'hq-invite-admin'])('%s requires a signed-in caller', (fn) => {
    expect(jwt(fn)).toBe('true');
  });
});
