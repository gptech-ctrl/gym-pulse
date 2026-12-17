// PostgREST-lite: the subset supabase-js uses here. RPCs (the portal's main path) and plain table reads.
import type { Pool, PoolClient } from 'pg';
import type { Claims } from './jwt.ts';

export type Query = { cols: string[]; filters: [string, string, string][]; order: [string, 'asc' | 'desc'][]; limit?: number };
const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s: string) => {
  if (!IDENT.test(s)) throw Object.assign(new Error(`bad identifier ${s}`), { code: 'PGRST100' });
  return `"${s}"`;
};

export function parseQuery(qs: string): Query {
  const p = new URLSearchParams(qs);
  const q: Query = { cols: ['*'], filters: [], order: [] };
  for (const [k, v] of p) {
    if (k === 'select') {
      if (/[()!]/.test(v)) throw Object.assign(new Error('embedded_unsupported'), { code: 'PGRST501' });
      q.cols = v.split(',').map((c) => c.trim()).filter(Boolean);
    } else if (k === 'order') {
      q.order = v.split(',').map((o) => {
        const [c, d] = o.split('.');
        return [c ?? '', d === 'desc' ? 'desc' : 'asc'] as [string, 'asc' | 'desc'];
      });
    } else if (k === 'limit') q.limit = Number(v);
    else if (k !== 'offset') {
      const i = v.indexOf('.');
      q.filters.push([k, v.slice(0, i), v.slice(i + 1)]);
    }
  }
  return q;
}

export function selectSql(table: string, q: Query): { text: string; values: unknown[] } {
  const values: unknown[] = [];
  const cols = q.cols[0] === '*' ? '*' : q.cols.map(ident).join(', ');
  const where = q.filters.map(([c, op, v]) => {
    if (op === 'in') {
      values.push(v.replace(/^\(|\)$/g, '').split(','));
      return `${ident(c)}::text = any($${values.length})`;
    }
    const sqlOp = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
    if (op === 'is') return `${ident(c)} is ${v === 'null' ? 'null' : v === 'true' ? 'true' : 'false'}`;
    if (!sqlOp) throw Object.assign(new Error(`operator ${op} unsupported`), { code: 'PGRST100' });
    values.push(v);
    return `${ident(c)}::text ${sqlOp} $${values.length}`;
  });
  let text = `select ${cols} from public.${ident(table)}`;
  if (where.length) text += ` where ${where.join(' and ')}`;
  if (q.order.length) text += ` order by ${q.order.map(([c, d]) => `${ident(c)} ${d}`).join(', ')}`;
  if (q.limit) text += ` limit ${Math.floor(q.limit)}`;
  return { text: `select coalesce(json_agg(t), '[]') as r from (${text}) t`, values };
}

export type Arg = { name: string; type: string };

/** SQL for calling fn with named args; set-returning functions come back as a JSON array. */
export function rpcSql(fn: string, args: Arg[], setof: boolean): string {
  const call = `public.${fn}(${args.map((a, i) => `${a.name} => $${i + 1}::${a.type}`).join(', ')})`;
  return setof ? `select coalesce(json_agg(t), '[]') as r from ${call} t` : `select to_json(${call}) as r`;
}

type Fn = { args: Arg[]; setof: boolean; argNames: string[] };
const fnCache = new Map<string, Fn[]>();

async function lookup(pool: Pool, fn: string): Promise<Fn[]> {
  if (!fnCache.has(fn)) {
    const { rows } = await pool.query(
      `select p.proretset as setof, coalesce(p.proargnames, '{}') as names, p.pronargs as n,
              array(select format_type(t, null) from unnest(p.proargtypes) t) as types,
              coalesce(p.proargmodes::text[], '{}') as modes
         from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [fn]);
    fnCache.set(fn, rows.map((r) => {
      const names = (r.names as string[]).filter((_, i) => !r.modes[i] || ['i', 'b', 'v'].includes(r.modes[i])).slice(0, r.n);
      const args = names.map((name, i) => ({ name, type: (r.types as string[])[i] ?? 'text' }));
      return { args, setof: r.setof, argNames: names };
    }));
  }
  return fnCache.get(fn)!;
}

/** Run as the caller, exactly like PostgREST: role from the JWT, claims in request.jwt.claims. */
export async function asCaller<T>(pool: Pool, claims: Claims, work: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [claims.role, JSON.stringify(claims)]);
    const r = await work(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export async function callRpc(pool: Pool, claims: Claims, fn: string, body: Record<string, unknown>): Promise<unknown> {
  if (!IDENT.test(fn)) throw Object.assign(new Error('not found'), { code: 'PGRST202' });
  const given = Object.keys(body);
  const cands = await lookup(pool, fn);
  // Pick the overload whose arguments cover what was sent (defaults fill the rest).
  const f = cands.find((c) => given.every((g) => c.argNames.includes(g)));
  if (!f) throw Object.assign(new Error(`Could not find the function public.${fn}`), { code: 'PGRST202' });
  const used = f.args.filter((a) => given.includes(a.name));
  const values = used.map((a) => {
    const v = body[a.name];
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : Array.isArray(v) && /json/.test(a.type) ? JSON.stringify(v) : v;
  });
  return asCaller(pool, claims, async (c) => (await c.query(rpcSql(fn, used, f.setof), values)).rows[0]?.r ?? null);
}

export async function selectTable(pool: Pool, claims: Claims, table: string, qs: string): Promise<unknown[]> {
  const { text, values } = selectSql(table, parseQuery(qs));
  return asCaller(pool, claims, async (c) => (await c.query(text, values)).rows[0].r as unknown[]);
}

/** PostgREST's error mapping, as supabase-js expects it. */
export function pgHttpError(e: unknown, role: string): { status: number; body: Record<string, unknown> } {
  const err = e as { code?: string; message?: string; detail?: string; hint?: string };
  const code = err.code ?? 'XX000';
  const status = code === '42501' ? (role === 'anon' ? 401 : 403) : code === 'PGRST202' ? 404 : code === 'PGRST501' ? 501 : code.startsWith('PGRST') ? 400 : code === 'P0001' || code.startsWith('22') || code.startsWith('23') || code === '28P01' ? 400 : 500;
  return { status, body: { code, message: err.message ?? 'error', details: err.detail ?? null, hint: err.hint ?? null } };
}
