import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanForSecrets } from '@/scripts/check-bundle-secrets';
import { ANON_KEY, SERVICE_KEY, VAPID_PRIVATE_KEY } from '@/scripts/standin/keys';

function bundle(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'gp-bundle-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

describe('scanForSecrets', () => {
  it('passes a bundle with only the publishable (anon) key', () => {
    expect(scanForSecrets([bundle({ 'chunks/a.js': `const k="${ANON_KEY}";` })])).toEqual([]);
  });
  it('finds a service_role JWT', () => {
    const f = scanForSecrets([bundle({ 'chunks/b.js': `x="${SERVICE_KEY}"` })]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ file: expect.stringMatching(/chunks\/b\.js$/), what: 'service_role JWT' });
  });
  it('finds new-style secret keys and known secret values', () => {
    const dir = bundle({ 'c.js': 'k="sb_secret_abcdefghijklmnop1234"', 'd/e.js': `v="${VAPID_PRIVATE_KEY}"` });
    expect(scanForSecrets([dir], { VAPID_PRIVATE_KEY }).map((x) => x.what).sort()).toEqual(['VAPID_PRIVATE_KEY', 'sb_secret_ key']);
  });
  it('ignores short or empty values', () => {
    expect(scanForSecrets([bundle({ 'f.js': 'abc' })], { SENTRY_DSN: '', X: 'abc' })).toEqual([]);
  });
});
