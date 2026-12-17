// Local Supabase stand-in: GoTrue-lite + PostgREST-lite + Edge Functions on local Postgres.
// Dev and e2e only. Run: pnpm standin   (env: STANDIN_DB, STANDIN_PORT, STANDIN_SITE_URL, PG*)
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import pg from 'pg';
import { handleAuth, outbox } from './auth.ts';
import { handleFunction } from './functions.ts';
import { verify } from './jwt.ts';
import { ANON_KEY, JWT_SECRET, SERVICE_KEY } from './keys.ts';
import { liveClaims } from './auth.ts';
import { callRpc, pgHttpError, selectTable } from './rest.ts';
import { handleStorage } from './storage.ts';

const PORT = Number(process.env.STANDIN_PORT ?? 54321);
const DB = process.env.STANDIN_DB ?? 'gympulse_dev';
const TEMPLATE = process.env.STANDIN_TEMPLATE; // set → POST /standin/reset clones this database
const SITE = process.env.STANDIN_SITE_URL ?? 'http://localhost:3000';
const BASE = `http://127.0.0.1:${PORT}`;
const conn = { host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 54322), user: process.env.PGUSER ?? 'postgres' };

// A reset drops the database with (force), which kills idle pool clients; pg emits that as a pool 'error',
// which crashes the process unless something listens for it.
const makePool = () => new pg.Pool({ ...conn, database: DB, max: 10, options: '-c app.allow_http_push=on' }).on('error', (e) => console.warn('[standin] idle client dropped:', e.message));
let pool = makePool();
let gate: Promise<void> = Promise.resolve();
const pushed: { id: string; at: number; bytes: number; encoding: string; authorization: string; ttl: string }[] = [];

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'apikey, authorization, x-client-info, content-type, prefer, accept, accept-profile, content-profile, x-supabase-api-version, x-region, x-upsert, cache-control',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
};

function send(res: ServerResponse, status: number, body?: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { ...CORS, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...extra });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString();
}

async function reset() {
  if (!TEMPLATE) throw new Error('STANDIN_TEMPLATE not set');
  await pool.end();
  const admin = new pg.Client({ ...conn, database: 'postgres' });
  await admin.connect();
  try {
    await admin.query(`drop database if exists "${DB}" with (force)`);
    await admin.query(`create database "${DB}" template "${TEMPLATE}"`);
    await admin.query(`alter database "${DB}" set search_path = "$user", public, extensions`);
  } finally {
    await admin.end();
  }
  outbox.length = 0;
  pool = makePool();
}

/** Role and claims for a REST call: the user's live token, else the API key's role. */
async function claimsFor(req: IncomingMessage) {
  const auth = req.headers.authorization ?? null;
  const live = await liveClaims(pool, auth);
  if (live) return live;
  const key = (req.headers.apikey as string | undefined) ?? auth?.replace(/^Bearer\s+/i, '');
  const k = key ? verify(key, JWT_SECRET) : null;
  if (auth && auth.replace(/^Bearer\s+/i, '') !== key) return null; // a user token that is expired or revoked
  return k && !k.sub ? k : null;
}

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', BASE);
  const path = url.pathname;
  if (req.method === 'OPTIONS') return send(res, 204);

  if (path === '/standin/health') return send(res, 200, { ok: true, db: DB });
  if (path === '/standin/keys') return send(res, 200, { anon: ANON_KEY, service: SERVICE_KEY });
  if (path === '/standin/mail') {
    const to = url.searchParams.get('to')?.toLowerCase();
    return send(res, 200, outbox.filter((m) => !to || m.to === to));
  }
  if (path === '/standin/reset' && req.method === 'POST') {
    let done!: () => void;
    const prev = gate;
    gate = new Promise((r) => (done = r));
    await prev;
    try {
      await reset();
      return send(res, 200, { ok: true });
    } finally {
      done();
    }
  }
  await gate;

  // Fake push service for e2e: records what send-push delivers. Endpoints whose id starts with "gone" answer 410.
  if (path.startsWith('/standin/push/')) {
    const id = path.slice('/standin/push/'.length);
    if (req.method === 'GET') return send(res, 200, pushed.filter((p) => p.id === id));
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    pushed.push({ id, at: Date.now(), bytes: Buffer.concat(chunks).length, encoding: String(req.headers['content-encoding'] ?? ''),
                  authorization: String(req.headers.authorization ?? ''), ttl: String(req.headers.ttl ?? '') });
    return send(res, id.startsWith('gone') ? 410 : 201);
  }

  if (path.startsWith('/storage/v1/')) {
    const claims = await claimsFor(req);
    if (!claims) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'jwt expired' });
    const chunks: Buffer[] = [];
    if (req.method !== 'GET') for await (const c of req) chunks.push(c as Buffer);
    const r = await handleStorage(pool, DB, claims, req.method ?? 'GET', path.slice('/storage/v1'.length), Buffer.concat(chunks), String(req.headers['content-type'] ?? ''));
    if (r.bytes) { res.writeHead(r.status, { ...CORS, 'content-type': r.type ?? 'application/octet-stream' }); return res.end(r.bytes); }
    return send(res, r.status, r.body);
  }

  const raw = req.method === 'GET' ? '' : await readBody(req);
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};

  if (path.startsWith('/auth/v1/')) {
    const r = await handleAuth(pool, BASE, req.method ?? 'GET', path.slice('/auth/v1'.length), url.searchParams, body, req.headers.authorization ?? null);
    if (r.redirect) return send(res, r.status, undefined, { location: r.redirect });
    return send(res, r.status, r.body);
  }

  if (path.startsWith('/functions/v1/')) {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    headers.set('x-forwarded-for', req.socket.remoteAddress ?? '127.0.0.1');
    const r = await handleFunction(pool, BASE, SITE, path.slice('/functions/v1/'.length), new Request(`${BASE}${path}`, { method: req.method, headers, body: req.method === 'GET' ? undefined : raw }));
    res.writeHead(r.status, { ...CORS, 'content-type': 'application/json' });
    return res.end(await r.text());
  }

  if (path.startsWith('/rest/v1/')) {
    const claims = await claimsFor(req);
    if (!claims) return send(res, 401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
    const rest = path.slice('/rest/v1/'.length);
    try {
      if (rest.startsWith('rpc/')) {
        const args = req.method === 'GET' ? Object.fromEntries(url.searchParams) : body;
        return send(res, 200, await callRpc(pool, claims, rest.slice(4), args));
      }
      if (req.method !== 'GET') return send(res, 405, { code: 'PGRST105', message: 'Writes go through RPCs in this project', details: null, hint: null });
      const rows = await selectTable(pool, claims, rest, url.search.slice(1));
      if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) {
        if (rows.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null });
        return send(res, 200, rows[0]);
      }
      return send(res, 200, rows);
    } catch (e) {
      const { status, body: b } = pgHttpError(e, claims.role);
      return send(res, status, b);
    }
  }
  send(res, 404, { error: 'not_found' });
}

if (TEMPLATE) await reset(); // start from a fresh clone of the template

createServer((req, res) => {
  route(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'server' });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`supabase stand-in on ${BASE} (db ${DB})`));
