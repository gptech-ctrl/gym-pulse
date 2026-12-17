/**
 * Reads shared between callers: identical reads already on the way share one request, and an answer is reused
 * for 30 s so moving between pages doesn't ask again. Any successful write (or sign-out) forgets everything,
 * since a write can change any read. Retry and reload ask for a fresh answer.
 */
export const READ_FRESH_MS = 30_000;

type Entry = { at: number; done: boolean; p: Promise<unknown> };
const reads = new Map<string, Entry>();

export function forgetReads() {
  reads.clear();
}

export function sharedRead<R extends { ok: boolean }>(key: string, send: () => Promise<R>, fresh = false): Promise<R> {
  const hit = reads.get(key);
  if (hit && (!hit.done || (!fresh && Date.now() - hit.at < READ_FRESH_MS))) return hit.p as Promise<R>;
  const entry: Entry = { at: Date.now(), done: false, p: Promise.resolve() };
  entry.p = send().then((r) => {
    if (reads.get(key) !== entry) return r;
    if (r.ok) { entry.done = true; entry.at = Date.now(); } else reads.delete(key);
    return r;
  }, (e: unknown) => { if (reads.get(key) === entry) reads.delete(key); throw e; });
  reads.set(key, entry);
  return entry.p as Promise<R>;
}
