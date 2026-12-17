import type { Ctx, HandlerResult } from './deps.ts';
import { sendToSentry } from './sentry.ts';

// Deno only (Supabase sets SENTRY_DSN as a function secret); the Node stand-in has no Deno and reports nothing.
const denoEnv = (k: string) => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(k);
const serverDsn = () => denoEnv('SENTRY_DSN');

/**
 * CORS: only GymPulse's own pages may call these functions from a browser — the root domain and its gym
 * subdomains over https (ROOT_DOMAIN, a function secret), or localhost when no root domain is set (local work).
 * Other sites get no CORS headers, so the browser refuses to hand them the response.
 */
export function allowedOrigin(origin: string | null, rootDomain: string | undefined): string | null {
  if (!origin) return null;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return null;
  }
  if (u.origin !== origin) return null; // paths, credentials or odd spellings are not an origin
  const root = rootDomain?.trim().toLowerCase();
  if (root) return u.protocol === 'https:' && (u.hostname === root || u.hostname.endsWith(`.${root}`)) ? origin : null;
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') ? origin : null;
}

function corsHeaders(req: Request, rootDomain: string | undefined): Record<string, string> {
  const o = allowedOrigin(req.headers.get('origin'), rootDomain);
  return {
    vary: 'Origin',
    ...(o ? {
      'access-control-allow-origin': o,
      'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
      'access-control-allow-methods': 'POST, OPTIONS',
    } : {}),
  };
}

/**
 * The caller's IP for rate limits. The first x-forwarded-for entry is whatever the client sent, so use the
 * platform's own header, else the last hop (appended by the nearest proxy), else x-real-ip.
 */
export function clientIp(req: Request): string | null {
  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const hops = req.headers.get('x-forwarded-for')?.split(',').map((h) => h.trim()).filter(Boolean);
  return hops?.at(-1) || req.headers.get('x-real-ip')?.trim() || null;
}

/** Wraps a handler as a fetch handler: CORS, JSON in/out, POST only, never leaks internals. */
export function serveHandler<D>(handler: (body: unknown, ctx: Ctx, deps: D) => Promise<HandlerResult>, makeDeps: () => D,
  opts: { rootDomain?: string } = { rootDomain: denoEnv('ROOT_DOMAIN') }) {
  return async (req: Request): Promise<Response> => {
    const CORS = corsHeaders(req, opts.rootDomain);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
    if (req.method !== 'POST') return json(405, { error: 'invalid' });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: 'invalid' });
    }
    try {
      const r = await handler(body, { ip: clientIp(req), authorization: req.headers.get('authorization') }, makeDeps());
      return json(r.status, r.body);
    } catch (e) {
      console.error(e);
      await sendToSentry(serverDsn(), e, { function: new URL(req.url).pathname.split('/').pop() ?? '' }, fetch, { platform: 'node' });
      return json(500, { error: 'server' });
    }
  };
}
