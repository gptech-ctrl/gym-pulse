// Minimal Sentry client (envelope API) for the web apps and the Edge Functions. No SDK: it would wrap the Next
// build and add weight to every page. Only errors are sent, with phone numbers and codes removed.

export function parseDsn(dsn: string | undefined | null): { endpoint: string; key: string } | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+|\/+$/g, '');
    if (!u.username || !project) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username };
  } catch {
    return null;
  }
}

/** Phone numbers (10+ digits, spaces/dashes allowed) and 6-digit codes become [number]. */
export function scrub(text: string): string {
  return text.replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, '[email]').replace(/\+?\d[\d\s-]{8,}\d/g, '[number]').replace(/\b\d{6}\b/g, '[number]');
}

export function buildEnvelope(event: Record<string, unknown> & { event_id: string }, dsn: string): string {
  return [JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n');
}

const hex = () => crypto.randomUUID().replace(/-/g, '');

export async function sendToSentry(
  dsn: string | undefined | null,
  err: unknown,
  tags: Record<string, string>,
  fetchFn: typeof fetch = fetch,
  extra: { release?: string; environment?: string; platform?: string } = {},
): Promise<void> {
  const d = parseDsn(dsn);
  if (!d) return;
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Unknown error');
  const event = {
    event_id: hex(),
    timestamp: Date.now() / 1000,
    platform: extra.platform ?? 'javascript',
    level: 'error',
    release: extra.release,
    environment: extra.environment,
    tags,
    exception: { values: [{ type: e.name || 'Error', value: scrub(e.message) }] },
    extra: e.stack ? { stack: scrub(e.stack).slice(0, 4000) } : undefined,
  };
  try {
    await fetchFn(`${d.endpoint}?sentry_key=${d.key}&sentry_version=7`, {
      method: 'POST', body: buildEnvelope(event, dsn!), keepalive: true, headers: { 'content-type': 'application/x-sentry-envelope' },
    });
  } catch {
    // reporting must never break the app
  }
}
