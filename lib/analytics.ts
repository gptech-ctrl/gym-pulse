/** Minimal event hook; wired to a real analytics sink in Phase 8. */
export function track(event: string, props: Record<string, unknown> = {}): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __gpEvents?: unknown[] }).__gpEvents ??= [];
  (window as unknown as { __gpEvents: unknown[] }).__gpEvents.push({ event, ...props, at: Date.now() });
}
