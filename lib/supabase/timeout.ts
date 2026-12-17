/** How long a request may take before the app gives up and says the connection is too slow. */
export function timeoutFor(url: string): number {
  return url.includes('/storage/v1/') ? 60_000 : 20_000;
}

/**
 * fetch with a time limit, so a stalled request ends in a "too slow, try again" message instead of a spinner
 * that never stops. The caller's own abort signal still works.
 */
export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, base: typeof fetch = fetch): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException('The operation timed out.', 'TimeoutError')), timeoutFor(url));
  const outer = init.signal;
  const forward = () => ctl.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) forward();
    else outer.addEventListener('abort', forward, { once: true });
  }
  // The caller's abort keeps working while the body is read, so its listener stays (it goes with the signal).
  return base(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
}
