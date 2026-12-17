import { muscleLevel, type MuscleLevel } from '@/lib/member/progress';

const FILL: Record<MuscleLevel, string> = { lot: '#7C5CFF', some: '#C7B9FF', none: 'var(--fill)' };

// Simple block figure (100×200). Each shape names the muscle it stands for.
const FRONT: [string, string][] = [
  ['shoulders', 'M30 34h40l4 10H26z'],
  ['chest', 'M33 45h34v20H33z'],
  ['biceps', 'M20 44h10l-2 40h-9zM70 44h10l1 40h-9z'],
  ['core', 'M36 67h28v36H36z'],
  ['quads', 'M34 106h14l-2 48H35zM52 106h14l-1 48H54z'],
  ['calves', 'M36 156h10l-1 36h-8zM54 156h10l-1 36h-8z'],
];
const BACK: [string, string][] = [
  ['shoulders', 'M30 34h40l4 10H26z'],
  ['back', 'M33 45h34v45H33z'],
  ['triceps', 'M20 44h10l-2 40h-9zM70 44h10l1 40h-9z'],
  ['glutes', 'M34 92h32v14H34z'],
  ['hamstrings', 'M34 108h14l-2 46H35zM52 108h14l-1 46H54z'],
  ['calves', 'M36 156h10l-1 36h-8zM54 156h10l-1 36h-8z'],
];

export function BodyMap({ sets, back = false }: { sets: Record<string, number>; back?: boolean }) {
  return (
    <svg role="img" aria-label={back ? 'Back of body' : 'Front of body'} viewBox="0 0 100 200" width="120" height="240">
      <circle cx="50" cy="16" r="11" fill="var(--fill)" />
      {(back ? BACK : FRONT).map(([m, d]) => {
        const n = sets[m] ?? 0, lvl = muscleLevel(n);
        return <path key={m} d={d} data-muscle={m} data-level={lvl} style={{ fill: FILL[lvl] }}><title>{`${m}: ${n} sets`}</title></path>;
      })}
    </svg>
  );
}

export const MUSCLES = ['quads', 'glutes', 'hamstrings', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'core', 'calves'] as const;
