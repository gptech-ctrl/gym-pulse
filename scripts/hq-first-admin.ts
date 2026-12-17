export {};
// Makes the first GymPulse HQ super admin on a live project, once (SUPER-ADMIN-AND-REPORTS §2.7):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=<secret key> CONSOLE_URL=https://<site>/hq \
//     node scripts/hq-first-admin.ts "Your Name" you@example.com
// Auth emails an invite; the link opens /hq/reset/ to choose a password, then the console requires two-step sign-in.
// The secret key is read from the environment only — never pass it as an argument or save it in a file.
const [adminName, email] = process.argv.slice(2);
const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY;
const consoleUrl = (process.env.CONSOLE_URL ?? '').replace(/\/$/, '');
if (!adminName || !email || !url || !key || !consoleUrl) {
  console.error('Usage: SUPABASE_URL=… SUPABASE_SECRET_KEY=… CONSOLE_URL=https://<site>/hq node scripts/hq-first-admin.ts "Name" email');
  process.exit(2);
}
const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };

const inv = await fetch(`${url}/auth/v1/invite`, {
  method: 'POST', headers, body: JSON.stringify({ email, redirect_to: `${consoleUrl}/reset/` }),
});
const user = (await inv.json().catch(() => ({}))) as { id?: string; msg?: string; error_code?: string };
if (!inv.ok || !user.id) {
  console.error(`Invite failed (${inv.status}): ${user.msg ?? user.error_code ?? 'unknown error'}`);
  process.exit(1);
}
const r = await fetch(`${url}/rest/v1/rpc/hq_first_admin`, {
  method: 'POST', headers, body: JSON.stringify({ p_user: user.id, p_name: adminName, p_email: email }),
});
if (!r.ok) {
  const body = (await r.json().catch(() => ({}))) as { message?: string };
  console.error(`Could not make the super admin: ${body.message ?? r.status}${body.message === 'hq_admin_exists' ? ' (invite more admins from the console)' : ''}`);
  await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers }).catch(() => undefined);
  process.exit(1);
}
console.log(`Invite sent to ${email}. Open the link, choose a password, then set up two-step sign-in at ${consoleUrl}/`);
