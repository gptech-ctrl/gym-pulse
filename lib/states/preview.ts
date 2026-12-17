/**
 * Dev-only screen-state preview: add ?state=<name> to any page URL (kept for the tab while you click around;
 * ?state=off clears it). Compiled out of production builds unless NEXT_PUBLIC_DEV_PAGES=1 (test builds only).
 * It changes what the data layer answers, so every page shows its real handling of the state.
 */
export const PREVIEW_STATES = [
  'empty', 'loading', 'error', 'offline', 'slow', 'no-results', 'permission-denied', 'session-expired', 'validation', 'success',
] as const;
export type PreviewState = (typeof PREVIEW_STATES)[number];

export const previewEnabled = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEV_PAGES === '1';

const KEY = 'gp-preview-state';

export function parsePreviewState(s: string | null | undefined): PreviewState | null {
  const v = (s ?? '').trim().toLowerCase();
  if (v === 'slow-network') return 'slow';
  return (PREVIEW_STATES as readonly string[]).includes(v) ? (v as PreviewState) : null;
}

/** The active preview state, or null (always null in production). */
export function previewState(): PreviewState | null {
  if (!previewEnabled || typeof window === 'undefined') return null;
  const q = new URLSearchParams(location.search).get('state');
  if (q === 'off') {
    sessionStorage.removeItem(KEY);
    return null;
  }
  const fromUrl = parsePreviewState(q);
  if (fromUrl) {
    sessionStorage.setItem(KEY, fromUrl);
    return fromUrl;
  }
  return parsePreviewState(sessionStorage.getItem(KEY));
}

type Result = { ok: true; data: unknown } | { ok: false; error: string };
const SEARCH_FNS = /search|find|lookup|get_gym_public|free_slots/;
let expiredOnce = false;

/** A read is a search if its name says so or it carries a typed query (p_q, p_query, p_search...). */
const isSearch = (fn: string, args: Record<string, unknown>) =>
  SEARCH_FNS.test(fn) || Object.entries(args).some(([k, v]) => /^p_(q|query|search|term|text)$/.test(k) && typeof v === 'string' && v.trim() !== '');

/**
 * What the data layer answers in a preview. `read` calls load pages; other calls are actions, which are never sent
 * to the server in a preview (success pretends they worked; validation refuses them as invalid).
 * Returns null to go to the server as normal.
 */
export async function previewAnswer(state: PreviewState, fn: string, read: boolean, real: () => Promise<Result>, args: Record<string, unknown> = {}): Promise<Result | null> {
  switch (state) {
    case 'loading':
      return new Promise<Result>(() => {});
    case 'slow':
      await new Promise((r) => setTimeout(r, 8000));
      return read ? null : { ok: true, data: null };
    case 'error':
      return { ok: false, error: 'server' };
    case 'offline':
      return { ok: false, error: 'offline' };
    case 'permission-denied':
      return { ok: false, error: 'forbidden' };
    case 'session-expired':
      if (expiredOnce) return null;
      expiredOnce = true;
      return { ok: false, error: 'signed_out' };
    case 'empty':
    case 'no-results': {
      if (!read) return { ok: true, data: null };
      if (state === 'no-results' && !isSearch(fn, args)) return null;
      const r = await real();
      if (!r.ok) return r;
      return { ok: true, data: Array.isArray(r.data) ? [] : r.data && typeof r.data === 'object' ? emptied(r.data as Record<string, unknown>) : null };
    }
    case 'validation':
      return read ? null : { ok: false, error: 'invalid' };
    case 'success':
      return read ? null : { ok: true, data: null };
  }
}

/** Keeps the shape the page expects (ids, dates, settings) but empties every list in it. */
function emptied(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = Array.isArray(v) ? [] : v;
  return out;
}

/** Test hook. */
export const resetPreview = () => { expiredOnce = false; };
