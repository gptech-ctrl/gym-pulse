/**
 * Content Security Policy for every page. Scripts run only when they carry this request's nonce (Next adds it to
 * its own scripts; 'strict-dynamic' lets those load the app's chunks), so injected markup cannot run script.
 * Styles allow inline (React style props); the app reaches only its own origin, its Supabase project and Sentry.
 */
export function buildCsp(o: { nonce: string; supabaseUrl?: string; sentryDsn?: string; https: boolean; dev: boolean }): string {
  const origin = (u?: string) => {
    try {
      return u ? new URL(u).origin : undefined;
    } catch {
      return undefined;
    }
  };
  const sb = origin(o.supabaseUrl);
  const sbSocket = sb?.replace(/^http/, 'ws');
  const sentry = origin(o.sentryDsn);
  const list = (...xs: (string | undefined | false)[]) => xs.filter(Boolean).join(' ');
  return [
    `default-src 'self'`,
    `script-src ${list(`'self'`, `'nonce-${o.nonce}'`, `'strict-dynamic'`, o.dev && `'unsafe-eval'`)}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src ${list(`'self'`, 'data:', 'blob:', sb)}`,
    `font-src 'self' data:`,
    `connect-src ${list(`'self'`, sb, sbSocket, sentry)}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(o.https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/**
 * For a static host (GitHub Pages), sent as a <meta> tag: no server means no per-request nonce, so the page's own
 * inline boot scripts are allowed with 'unsafe-inline'; scripts from other sites still are not. frame-ancestors
 * can't be set from a meta tag (browsers ignore it there), so it is left out.
 */
export function buildStaticCsp(o: { supabaseUrl?: string; sentryDsn?: string }): string {
  return buildCsp({ nonce: 'x', supabaseUrl: o.supabaseUrl, sentryDsn: o.sentryDsn, https: true, dev: false })
    .split('; ')
    .filter((d) => !d.startsWith('frame-ancestors'))
    .map((d) => (d.startsWith('script-src') ? "script-src 'self' 'unsafe-inline'" : d))
    .join('; ');
}
