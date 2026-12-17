import { todayInTz } from '@/lib/dates';

/**
 * Checklist ticks, sent now or kept on the phone until the connection is back (spec §10.8).
 * A photo tick carries its image (a data URL) in the queued item; sending uploads the photo first and only then ticks,
 * so a tick never reaches the gym without its photo. Both steps are repeat-safe: the upload overwrites the same path,
 * and the server keeps one row per task and day.
 */
type Result = { ok: true; data: unknown } | { ok: false; error: string };
type Args = Record<string, unknown>;

export const tickKey = (taskId: string, day: string) => `tick:${taskId}:${day}`;
export const photoPath = (gymId: string, day: string, taskId: string, clientId: string) => `${gymId}/${day}/${taskId}-${clientId}.jpg`;

export function tickSender(deps: {
  upload: (path: string, dataUrl: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  rpc: (fn: string, args: Args) => Promise<Result>;
}) {
  return async (fn: string, args: Args): Promise<Result> => {
    const { photo, ...rest } = args as { photo?: string } & Args;
    if (photo) {
      const path = (rest.p as { photo_path?: string } | undefined)?.photo_path;
      if (!path) return { ok: false, error: 'photo_required' };
      const up = await deps.upload(path, photo);
      if (!up.ok) return up;
    }
    return deps.rpc(fn, rest);
  };
}

type Tickable = { done: boolean; done_by: string | null; done_at: string | null; mine: boolean; photo: boolean };

/**
 * The checklist to show and the day to tick. An answer cached on an earlier day (opened offline the next morning)
 * still lets the trainer tick, but for today, and doesn't show the earlier day's ticks as done.
 */
export function liveChecklist<T extends Tickable>(h: { today: string; tz: string; tasks: T[] }, now: Date = new Date()): { day: string; tasks: T[]; stale: boolean } {
  const day = todayInTz(h.tz, now);
  if (day <= h.today) return { day: h.today, tasks: h.tasks, stale: false };
  return { day, stale: true, tasks: h.tasks.map((t) => ({ ...t, done: false, done_by: null, done_at: null, mine: false, photo: false })) };
}
