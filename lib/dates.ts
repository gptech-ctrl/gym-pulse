import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';

export const DEFAULT_TZ = 'Asia/Kolkata';

/** "Wed 9 Dec" in the gym's timezone. */
export function formatDay(d: Date, tz: string = DEFAULT_TZ): string {
  return format(new TZDate(d, tz), 'EEE d MMM');
}

/** Today's calendar date (YYYY-MM-DD) in the gym's timezone. */
export function todayInTz(tz: string = DEFAULT_TZ, now: Date = new Date()): string {
  return format(new TZDate(now, tz), 'yyyy-MM-dd');
}

/** A gym calendar date (YYYY-MM-DD) as "Wed 9 Dec" ("d MMM yyyy" with year: true). No timezone shift: it is already a date. */
export function dayLabel(iso: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return format(dt, `${opts.weekday === false ? '' : 'EEE '}d MMM${opts.year ? ' yyyy' : ''}`);
}

/** A day the server called "today" has passed in the gym's timezone (a cached page opened on a later day). */
export function isStaleDay(serverToday: string, tz: string = DEFAULT_TZ, now: Date = new Date()): boolean {
  return todayInTz(tz, now) > serverToday;
}

/** "6:00 am" for an instant, in the gym's timezone. */
export function timeLabel(iso: string, tz: string = DEFAULT_TZ): string {
  return format(new TZDate(new Date(iso), tz), 'h:mm aaa');
}

/** The gym calendar date (YYYY-MM-DD) of an instant. */
export function dayOf(iso: string, tz: string = DEFAULT_TZ): string {
  return format(new TZDate(new Date(iso), tz), 'yyyy-MM-dd');
}

/** "Tue 16 Dec, 6:00 am" for an instant, in the gym's timezone. */
export function whenLabel(iso: string, tz: string = DEFAULT_TZ): string {
  return `${formatDay(new Date(iso), tz)}, ${timeLabel(iso, tz)}`;
}

/** A gym date and wall-clock time ("17:00") as a UTC ISO instant. */
export function gymInstant(day: string, hhmm: string, tz: string = DEFAULT_TZ): string {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  const [h = 0, mi = 0] = hhmm.split(':').map(Number);
  return new Date(new TZDate(y, m - 1, d, h, mi, 0, tz).getTime()).toISOString();
}
