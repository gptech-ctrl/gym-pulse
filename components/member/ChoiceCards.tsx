'use client';

import { cn } from '@/lib/cn';

/** Big single-choice cards (onboarding goal/level). A radiogroup, so screen readers announce the choice. */
export function ChoiceCards<T extends string>({ label, value, onChange, options }: {
  label: string; value: T | null; onChange: (v: T) => void; options: readonly { value: T; note: string }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-4 space-y-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn('flex w-full items-center gap-3 rounded-2xl border-2 bg-card p-3 text-left shadow-[var(--shadow)]', on ? 'border-vio' : 'border-transparent')}>
            <span className="grow"><b className="block">{o.value}</b><span className="text-sm text-mut">{o.note}</span></span>
            <span aria-hidden className={cn('grid h-6 w-6 place-items-center rounded-full border-2', on ? 'border-vio bg-vio text-white' : 'border-line')}>{on ? '✓' : ''}</span>
          </button>
        );
      })}
    </div>
  );
}
