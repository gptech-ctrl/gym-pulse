const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** First day of the month `n` months from `iso` (a YYYY-MM-01 date). */
export function shiftMonth(iso: string, n: number): string {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
}

export function monthName(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''} ${iso.slice(0, 4)}`;
}

/** Days of one month (in order) laid out in Monday-first weeks; blanks are null. */
export function monthGrid<T extends { day: string }>(days: T[]): (T | null)[][] {
  if (!days.length) return [];
  const first = new Date(`${days[0]!.day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const cells: (T | null)[] = [...Array<null>((first + 6) % 7).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export type MuscleLevel = 'none' | 'some' | 'lot';
/** Sets in the last 7 days → body-map shade. */
export const muscleLevel = (sets: number): MuscleLevel => (sets >= 6 ? 'lot' : sets > 0 ? 'some' : 'none');
