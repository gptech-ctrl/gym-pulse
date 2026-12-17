import { describe, expect, it } from 'vitest';
import { buildCsp } from '@/lib/csp';

const parse = (csp: string) => Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [k, ...v] = d.split(/\s+/); return [k, v]; }));

describe('buildCsp', () => {
  const base = { nonce: 'abc123', supabaseUrl: 'https://proj.supabase.co', https: true, dev: false };
  it('scripts run only with the nonce; no inline or eval in production', () => {
    const d = parse(buildCsp(base));
    expect(d['script-src']).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
  });
  it('locks down the dangerous directives', () => {
    const d = parse(buildCsp(base));
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'self'"]);
    expect(d['frame-ancestors']).toEqual(["'none'"]);
    expect(d['form-action']).toEqual(["'self'"]);
    expect(d['upgrade-insecure-requests']).toEqual([]);
  });
  it('lets the app reach its Supabase project (REST, realtime, storage images) and nothing else', () => {
    const d = parse(buildCsp(base));
    expect(d['connect-src']).toEqual(["'self'", 'https://proj.supabase.co', 'wss://proj.supabase.co']);
    expect(d['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https://proj.supabase.co']);
  });
  it('adds the Sentry ingest host only when a DSN is set', () => {
    const d = parse(buildCsp({ ...base, sentryDsn: 'https://pub@o42.ingest.sentry.io/7' }));
    expect(d['connect-src']).toContain('https://o42.ingest.sentry.io');
    expect(parse(buildCsp({ ...base, sentryDsn: 'not a url' }))['connect-src']).toHaveLength(3);
  });
  it('local http: no upgrade-insecure-requests, ws for a local Supabase; dev mode allows eval for hot reload', () => {
    const d = parse(buildCsp({ ...base, https: false, dev: true, supabaseUrl: 'http://127.0.0.1:54321' }));
    expect(d['upgrade-insecure-requests']).toBeUndefined();
    expect(d['connect-src']).toEqual(["'self'", 'http://127.0.0.1:54321', 'ws://127.0.0.1:54321']);
    expect(d['script-src']).toContain("'unsafe-eval'");
  });
  it('without Supabase configured, only self', () => {
    expect(parse(buildCsp({ ...base, supabaseUrl: undefined }))['connect-src']).toEqual(["'self'"]);
  });
});
