import { donutSegments } from '@/lib/ui-helpers';

export function Bars({ data, height = 120, label }: { data: { label: string; value: number; highlight?: boolean; muted?: boolean }[]; height?: number; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure aria-label={label} className="m-0">
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d) => (
          <div key={d.label} className={d.muted ? 'flex h-full flex-1 flex-col justify-end rounded-md bg-[repeating-linear-gradient(45deg,var(--fill)_0_3px,transparent_3px_6px)]' : 'flex h-full flex-1 flex-col justify-end'}
            title={`${d.label}: ${d.muted ? 'closed' : d.value}`} data-closed={d.muted || undefined}>
            {!d.muted && <div className={d.highlight ? 'rounded-md bg-vio' : 'rounded-md bg-fill'} style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 4 : 0 }} />}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex-1 truncate text-center text-[10px] text-mut">{d.label}</div>
        ))}
      </div>
    </figure>
  );
}

const DONUT_COLORS = ['#7C5CFF', '#D4FF3A', '#FF8A5B', '#4DA8FF', '#FF5C9A', '#6FBF2A'];

export function Donut({ data, size = 140, centre, label, format = String }: { data: { label: string; value: number }[]; size?: number; centre?: React.ReactNode; label: string; format?: (v: number) => string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const segs = donutSegments(data.map((d) => d.value), c);
  return (
    <figure aria-label={label} className="m-0 flex items-center gap-4">
      <div className="relative flex-none" style={{ width: size, height: size }}>
        <svg viewBox="0 0 120 120" width={size} height={size} className="-rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--fill)" strokeWidth="14" />
          {segs.map((s, i) => (
            <circle key={data[i]!.label} cx="60" cy="60" r={r} fill="none" stroke={DONUT_COLORS[i % DONUT_COLORS.length]} strokeWidth="14" strokeDasharray={`${s.length} ${c - s.length}`} strokeDashoffset={s.offset} />
          ))}
        </svg>
        {centre && <div className="absolute inset-0 grid place-items-center text-center">{centre}</div>}
      </div>
      <ul className="m-0 list-none space-y-1.5 p-0 text-[13px]">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2">
            <i className="h-2.5 w-2.5 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
            <span className="grow">{d.label}</span>
            <b>{format(d.value)}</b>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** A small trend line. `points` oldest first; one point draws a dot. */
export function Line({ points, label, height = 100, color = '#7C5CFF', first, last }: { points: number[]; label: string; height?: number; color?: string; first?: string; last?: string }) {
  if (!points.length) return null;
  const max = Math.max(...points), min = Math.min(...points);
  const span = max - min || 1;
  const xy = points.map((v, i) => [points.length === 1 ? 300 : (i / (points.length - 1)) * 300, 10 + ((max - v) / span) * (height - 20)] as const);
  const end = xy[xy.length - 1]!;
  return (
    <figure aria-label={label} className="m-0">
      <svg viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" className="mt-2 block w-full" style={{ height }} aria-hidden="true">
        {xy.length > 1 && <polyline points={xy.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        <circle cx={end[0]} cy={end[1]} r="4" fill={color} />
      </svg>
      {(first || last) && <figcaption className="flex justify-between text-xs text-mut"><span>{first}</span><span>{last}</span></figcaption>}
    </figure>
  );
}
