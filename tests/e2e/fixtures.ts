import { test as base } from '@playwright/test';

export const STANDIN = 'http://127.0.0.1:54321';
export { expect, type Browser, type Page } from '@playwright/test';

/** Every test starts from the seed: the stand-in clones the e2e template database. */
export const test = base.extend<{ freshDb: void }>({
  freshDb: [
    async ({}, use) => {
      const r = await fetch(`${STANDIN}/standin/reset`, { method: 'POST' });
      if (!r.ok) throw new Error(`db reset failed: ${r.status}`);
      await use();
    },
    { auto: true },
  ],
});

/** Latest e-mail the stand-in "sent" to this address. */
export async function lastMail(to: string): Promise<{ subject: string; link: string } | undefined> {
  const list = (await (await fetch(`${STANDIN}/standin/mail?to=${encodeURIComponent(to)}`)).json()) as { subject: string; link: string }[];
  return list.at(-1);
}

import pg from 'pg';
const DB = { host: process.env.PGHOST ?? '/tmp', port: Number(process.env.PGPORT ?? 54322), user: 'postgres', database: 'gympulse_e2e' };

/** Read the e2e database directly (assertions and test setup only). */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client(DB);
  await c.connect();
  try { return (await c.query(text, params)).rows as T[]; } finally { await c.end(); }
}

/**
 * Run SQL as a signed-in member (role authenticated, their JWT claims) — the member's own RPCs, with RLS.
 * Used for member-side steps whose screens arrive in a later phase.
 */
export async function asMember<T = Record<string, unknown>>(memberNo: string, text: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client(DB);
  await c.connect();
  try {
    await c.query('begin');
    const user_id = ((await c.query('select user_id from public.members where member_no = $1', [memberNo])).rows[0] as { user_id: string } | undefined)?.user_id;
    if (!user_id) throw new Error(`member ${memberNo} has no user`);
    await c.query(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: user_id, role: 'authenticated' })]);
    const rows = (await c.query(text, params)).rows as T[];
    await c.query('commit');
    return rows;
  } catch (e) { await c.query('rollback'); throw e; } finally { await c.end(); }
}
