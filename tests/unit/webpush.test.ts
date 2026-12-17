import { describe, expect, it } from 'vitest';
import { b64url, encryptPayload, generateVapidKeys, vapidAuthorization, unb64url } from '@/supabase/functions/_shared/webpush.ts';
import { handleSendPush, type PushDeps } from '@/supabase/functions/_shared/send-push.ts';

const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const k = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bytes * 8));
}
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

/** The browser side of RFC 8291: what a push service hands the receiving browser. */
async function receiver() {
  const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  const auth = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const decrypt = async (body: Uint8Array) => {
    const salt = body.slice(0, 16);
    const idlen = body[20]!;
    const asPub = body.slice(21, 21 + idlen);
    const ct = body.slice(21 + idlen);
    const asKey = await subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, kp.privateKey, 256));
    const ikm = await hkdf(auth, ecdh, cat(te.encode('WebPush: info\0'), pub, asPub), 32);
    const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
    const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
    const pt = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
    expect(pt.at(-1)).toBe(2); // last-record delimiter
    return new TextDecoder().decode(pt.slice(0, -1));
  };
  return { p256dh: b64url(pub), auth: b64url(auth), decrypt };
}

describe('web push encryption (RFC 8291)', () => {
  it('round-trips: the browser decrypts exactly what was sent', async () => {
    const r = await receiver();
    const msg = JSON.stringify({ title: 'Payment received', body: '₹1,500 · thank you', link: '/m/membership/' });
    const { body, headers } = await encryptPayload({ endpoint: 'https://push.example/x', p256dh: r.p256dh, auth: r.auth }, te.encode(msg));
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(new DataView(body.buffer, body.byteOffset).getUint32(16)).toBe(4096);
    expect(await r.decrypt(body)).toBe(msg);
  });

  it('uses a fresh key and salt each time', async () => {
    const r = await receiver();
    const sub = { endpoint: 'https://push.example/x', p256dh: r.p256dh, auth: r.auth };
    const a = await encryptPayload(sub, te.encode('hi'));
    const b = await encryptPayload(sub, te.encode('hi'));
    expect(b64url(a.body)).not.toBe(b64url(b.body));
  });
});

describe('VAPID (RFC 8292)', () => {
  it('signs a JWT for the push service origin that verifies with the public key', async () => {
    const keys = await generateVapidKeys();
    const h = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { ...keys, subject: 'mailto:ops@example.com' });
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(h);
    expect(m).not.toBeNull();
    const [jwt, k] = [m![1]!, m![2]!];
    expect(k).toBe(keys.publicKey);
    const [hd, pl, sig] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(new TextDecoder().decode(unb64url(hd)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    const claims = JSON.parse(new TextDecoder().decode(unb64url(pl)));
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toBe('mailto:ops@example.com');
    expect(claims.exp - Date.now() / 1000).toBeLessThanOrEqual(24 * 3600);
    const pub = await subtle.importKey('raw', unb64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64url(sig), te.encode(`${hd}.${pl}`))).toBe(true);
  });
});

describe('send-push handler', () => {
  async function deps(statusFor: (endpoint: string) => number) {
    const r = await receiver();
    const rows = ['ok', 'gone', 'down'].map((e, i) => ({ id: i + 1, endpoint: `https://push.example/${e}`, p256dh: r.p256dh, auth: r.auth,
      title: 'App code request', body: 'Aparna R. · IT-1001', link: '/admin/members/', tag: 'codes', unread: 3 }));
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const sent: { url: string; headers: Record<string, string>; body: Uint8Array }[] = [];
    const d: PushDeps = {
      rpc: async <T,>(name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return (name === 'push_claim' ? (calls.length === 1 ? rows : []) : null) as T; },
      isServiceCaller: (a) => a === 'Bearer service',
      vapid: { ...(await generateVapidKeys()), subject: 'mailto:ops@example.com' },
      fetch: async (url, init) => {
        sent.push({ url: String(url), headers: init!.headers as Record<string, string>, body: init!.body as Uint8Array });
        return new Response(null, { status: statusFor(String(url)) });
      },
    };
    return { d, calls, sent, r };
  }

  it('refuses anyone but the service role', async () => {
    const { d } = await deps(() => 201);
    expect((await handleSendPush({}, { ip: null, authorization: 'Bearer user' }, d)).status).toBe(403);
  });

  it('sends each claimed push and reports delivered, gone and retry', async () => {
    const { d, calls, sent, r } = await deps((u) => (u.endsWith('/ok') ? 201 : u.endsWith('/gone') ? 410 : 503));
    const res = await handleSendPush({}, { ip: null, authorization: 'Bearer service' }, d);
    expect(res.body).toEqual({ ok: true, sent: 1, gone: 1, retry: 1 });
    expect(calls.find((c) => c.name === 'push_result')!.args).toEqual({ p_sent: [1], p_gone: [2], p_retry: [3] });
    expect(sent[0]!.headers.Authorization).toMatch(/^vapid t=/);
    expect(sent[0]!.headers.TTL).toBe('86400');
    const payload = JSON.parse(await r.decrypt(sent[0]!.body));
    expect(payload).toEqual({ title: 'App code request', body: 'Aparna R. · IT-1001', link: '/admin/members/', tag: 'codes', unread: 3 });
  });

  it('a network error is a retry, not a crash', async () => {
    const { d, calls } = await deps(() => 201);
    d.fetch = async () => { throw new Error('ECONNRESET'); };
    const res = await handleSendPush({}, { ip: null, authorization: 'Bearer service' }, d);
    expect(res.body).toMatchObject({ retry: 3 });
    expect(calls.find((c) => c.name === 'push_result')!.args).toMatchObject({ p_retry: [1, 2, 3] });
  });

  it('each send has a timeout, and results are reported after every round so a crash loses nothing', async () => {
    const { d, calls } = await deps(() => 201);
    const signals: (AbortSignal | null | undefined)[] = [];
    const inner = d.fetch;
    d.fetch = async (u, init) => { signals.push(init?.signal); return inner(u, init); };
    let claims = 0;
    const rpc = d.rpc;
    d.rpc = async <T,>(name: string, args: Record<string, unknown>) => {
      if (name === 'push_claim') { claims++; if (claims > 2) return [] as T; }
      return rpc<T>(name, args);
    };
    await handleSendPush({}, { ip: null, authorization: 'Bearer service' }, d);
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
    expect(calls.filter((c) => c.name === 'push_result').length).toBeGreaterThanOrEqual(1);
    expect(calls.findIndex((c) => c.name === 'push_result')).toBeLessThan(calls.map((c) => c.name).lastIndexOf('push_claim'));
  });

  it('never posts to a non-https endpoint (treated as gone) unless local http is allowed', async () => {
    const { d, sent } = await deps(() => 201);
    const rpc = d.rpc;
    const results: Record<string, unknown>[] = [];
    let first = true;
    d.rpc = async <T,>(name: string, args: Record<string, unknown>) => {
      if (name === 'push_claim') { if (!first) return [] as T; first = false; return [{ id: 9, endpoint: 'http://10.0.0.1/x', p256dh: 'x', auth: 'y', title: 't', body: null, link: null, tag: null, unread: 0 }] as T; }
      if (name === 'push_result') results.push(args);
      return rpc<T>(name, args);
    };
    await handleSendPush({}, { ip: null, authorization: 'Bearer service' }, d);
    expect(sent).toHaveLength(0);
    expect(results[0]).toEqual({ p_sent: [], p_gone: [9], p_retry: [] });
  });

  it('missing VAPID keys is a visible server error, not five silent retries', async () => {
    const { d, calls } = await deps(() => 201);
    d.vapid = { publicKey: '', privateKey: '', subject: 'mailto:x@y' };
    expect((await handleSendPush({}, { ip: null, authorization: 'Bearer service' }, d)).status).toBe(500);
    expect(calls).toHaveLength(0);
  });
});
