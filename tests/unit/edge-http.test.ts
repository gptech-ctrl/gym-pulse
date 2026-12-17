import { describe, expect, it } from 'vitest';
import { clientIp, serveHandler } from '@/supabase/functions/_shared/http.ts';

const req = (h: Record<string, string>) => new Request('https://x.test/', { headers: h });

describe('clientIp', () => {
  it('prefers the platform header over anything the client sends', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' }))).toBe('203.0.113.9');
  });
  it('takes the last x-forwarded-for hop (appended by the nearest proxy), not the client-supplied first one', () => {
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 198.51.100.7' }))).toBe('198.51.100.7');
  });
  it('falls back to x-real-ip, then null', () => {
    expect(clientIp(req({ 'x-real-ip': '192.0.2.1' }))).toBe('192.0.2.1');
    expect(clientIp(req({}))).toBeNull();
  });
});

describe('serveHandler CORS', () => {
  const ok = async () => ({ status: 200, body: { ok: true } });
  const serve = (root: string | undefined) => serveHandler(ok, () => ({}), { rootDomain: root });
  const call = (h: (r: Request) => Promise<Response>, origin: string, method = 'POST') =>
    h(new Request('https://fn.test/member-signin', { method, headers: { origin, 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined }));

  it('allows the product domain and its gym subdomains, echoing the exact origin', async () => {
    const h = serve('gympulse.app');
    expect((await call(h, 'https://gympulse.app')).headers.get('access-control-allow-origin')).toBe('https://gympulse.app');
    expect((await call(h, 'https://irontemple.gympulse.app', 'OPTIONS')).headers.get('access-control-allow-origin')).toBe('https://irontemple.gympulse.app');
    expect((await call(h, 'https://irontemple.gympulse.app')).headers.get('vary')).toMatch(/origin/i);
  });
  it('gives other websites no CORS permission (look-alike and plain-http origins included)', async () => {
    const h = serve('gympulse.app');
    for (const o of ['https://evil.example', 'https://gympulse.app.evil.example', 'https://evilgympulse.app', 'http://irontemple.gympulse.app', 'null']) {
      expect((await call(h, o)).headers.get('access-control-allow-origin'), o).toBeNull();
      expect((await call(h, o, 'OPTIONS')).headers.get('access-control-allow-origin'), o).toBeNull();
    }
  });
  it('with no root domain set (local development) allows only localhost', async () => {
    const h = serve(undefined);
    expect((await call(h, 'http://localhost:3000')).headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect((await call(h, 'http://127.0.0.1:3000')).headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:3000');
    expect((await call(h, 'https://evil.example')).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('pgError passes Update 1.1 refusals through', () => {
  it('plan limits, switched-off features and gym status keep their code', async () => {
    const { pgError } = await import('@/supabase/functions/_shared/deps.ts');
    expect(pgError({ code: '22023', message: 'plan_limit:staff:5' })).toMatchObject({ status: 400, body: { error: 'plan_limit:staff:5' } });
    expect(pgError({ code: '22023', message: 'gym_read_only' })).toMatchObject({ status: 400, body: { error: 'gym_read_only' } });
    expect(pgError({ code: '22023', message: 'name_required' })).toMatchObject({ status: 400, body: { error: 'invalid' } });
  });
});
