// Usage: NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SECRET_KEY=… pnpm gym:status <slug> pending|active|paused
import { buildStatusRequest } from './gym-status-lib.ts';

const [slug = '', status = ''] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (the service key) first.');
  process.exit(1);
}
try {
  const r = buildStatusRequest(url, key, slug, status);
  const res = await fetch(r.url, r.init);
  const text = await res.text();
  if (!res.ok) { console.error(`Failed (${res.status}): ${text}`); process.exit(1); }
  const out = JSON.parse(text) as { slug: string; status: string };
  console.log(`${out.slug} is now ${out.status}.`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
