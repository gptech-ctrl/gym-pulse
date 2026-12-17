// send-push: called by pg_cron (service role) every 15 s. Claims due pushes, sends them, reports the outcome.
import type { Ctx, HandlerResult } from './deps.ts';
import { encryptPayload, vapidAuthorization, type VapidKeys } from './webpush.ts';

export interface PushDeps {
  rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T>;
  isServiceCaller(authorization: string | null): boolean;
  vapid: VapidKeys;
  fetch: typeof fetch;
  /** Local stand-in only: its fake push service is plain http on 127.0.0.1. */
  allowHttp?: boolean;
}

interface Due { id: number; endpoint: string; p256dh: string; auth: string; title: string; body: string | null; link: string | null; tag: string | null; unread: number }

const te = new TextEncoder();
const SEND_TIMEOUT_MS = 10_000;
const ROUNDS = 5; // at most 5 × 100 per call; the rest waits for the next run (every 15 s)

export async function handleSendPush(_body: unknown, ctx: Ctx, deps: PushDeps): Promise<HandlerResult> {
  if (!deps.isServiceCaller(ctx.authorization)) return { status: 403, body: { error: 'forbidden' } };
  if (!deps.vapid.publicKey || !deps.vapid.privateKey) {
    console.error('send-push: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set');
    return { status: 500, body: { error: 'not_configured' } };
  }
  const total = { sent: 0, gone: 0, retry: 0 };
  for (let round = 0; round < ROUNDS; round++) {
    const due = await deps.rpc<Due[]>('push_claim', { p_limit: 100 });
    if (!due?.length) break;
    const sent: number[] = [], gone: number[] = [], retry: number[] = [];
    await Promise.all(due.map(async (d) => {
      if (!d.endpoint.startsWith('https://') && !deps.allowHttp) { gone.push(d.id); return; }
      try {
        const payload = te.encode(JSON.stringify({ title: d.title, body: d.body, link: d.link, tag: d.tag, unread: d.unread }));
        const { body, headers } = await encryptPayload(d, payload);
        const res = await deps.fetch(d.endpoint, {
          method: 'POST', body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          headers: { ...headers, Authorization: await vapidAuthorization(d.endpoint, deps.vapid), TTL: '86400', Urgency: 'normal' },
        });
        await res.body?.cancel().catch(() => {});
        if (res.ok) sent.push(d.id);
        else if (res.status === 404 || res.status === 410) gone.push(d.id);
        else retry.push(d.id);
      } catch {
        retry.push(d.id);
      }
    }));
    const order = (a: number[]) => a.sort((x, y) => x - y);
    // Report each round at once: if the function is stopped later, delivered pushes are not sent again.
    await deps.rpc('push_result', { p_sent: order(sent), p_gone: order(gone), p_retry: order(retry) });
    total.sent += sent.length; total.gone += gone.length; total.retry += retry.length;
  }
  return { status: 200, body: { ok: true, ...total } };
}
