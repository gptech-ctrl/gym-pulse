import { handleSendReports } from '../_shared/send-reports.ts';
import { reportDeps } from '../_shared/supabase-deps.ts';

// Called hourly by pg_cron with the service key (not from browsers, so no CORS).
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'invalid' }), { status: 405 });
  try {
    const r = await handleSendReports(req.headers.get('authorization'), reportDeps());
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  } catch {
    return new Response(JSON.stringify({ error: 'server' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
});
