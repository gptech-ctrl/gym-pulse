import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** Uptime check: the web server answers and can reach the database (a public RPC round trip). */
export async function GET() {
  let db = false;
  if (env.configured) {
    try {
      const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/get_gym_public`, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5000),
        headers: { apikey: env.supabaseKey!, authorization: `Bearer ${env.supabaseKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_slug: 'health-check' }),
      });
      db = res.ok;
    } catch {
      db = false;
    }
  }
  return Response.json({ ok: db, db }, { status: db ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
