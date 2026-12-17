/** Report periods (SUPER-ADMIN-AND-REPORTS §4.1). `today` is the gym-local date (todayInTz(gym.timezone)); weeks start Monday. */
export type PeriodKind = 'today' | 'this_week' | 'this_month' | 'last_month' | 'this_year' | 'custom';
export type Range = { from: string; to: string };

const parse = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const monday = (d: string) => addDays(d, -((parse(d).getUTCDay() + 6) % 7));

export function periodRange(kind: PeriodKind, today: string, custom?: Partial<Range>): Range {
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  switch (kind) {
    case 'today': return { from: today, to: today };
    case 'this_week': return { from: monday(today), to: today };
    case 'this_month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'last_month': {
      const first = new Date(Date.UTC(y, m - 2, 1));
      return { from: iso(first), to: iso(new Date(Date.UTC(y, m - 1, 0))) };
    }
    case 'this_year': return { from: `${y}-01-01`, to: today };
    case 'custom': {
      const a = custom?.from || today, b = custom?.to || custom?.from || today;
      return a <= b ? { from: a, to: b } : { from: b, to: a };
    }
  }
}

export function weekStart(kind: 'this' | 'last' | 'two_ago', today: string): string {
  return addDays(monday(today), kind === 'this' ? 0 : kind === 'last' ? -7 : -14);
}

export const monthOf = (d: string) => `${d.slice(0, 7)}-01`;
