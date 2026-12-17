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
  // Called from the HQ console with the signed-in admin's token.
  it.each(['hq-create-gym', 'hq-invite-admin'])('%s requires a signed-in caller', (fn) => {
    expect(jwt(fn)).toBe('true');
  });
});
