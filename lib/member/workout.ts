export type SetLike = { reps: number | null; weight_kg: number | null; done: boolean };
export type LastSet = { set_no: number; reps: number | null; weight_kg: number | null };

/** Total kg lifted: reps × weight over done sets. */
export function volume(sets: SetLike[]): number {
  return sets.reduce((t, s) => t + (s.done ? (s.reps ?? 0) * (s.weight_kg ?? 0) : 0), 0);
}

/** ± 2.5 kg, never below 0. */
export function bump(kg: number | null, dir: 1 | -1): number {
  return Math.max(0, Math.round(((kg ?? 0) + dir * 2.5) * 10) / 10);
}

/** "60×10, 65×8" from the last time an exercise was logged. */
export function lastLabel(sets: LastSet[] | undefined): string {
  return (sets ?? []).map((s) => `${s.weight_kg ?? 0}×${s.reps ?? '–'}`).join(', ');
}

/** Stable id for one set row: replaying a save never makes a second row (save_sets is idempotent on it). */
export function newClientId(): string {
  return crypto.randomUUID();
}
