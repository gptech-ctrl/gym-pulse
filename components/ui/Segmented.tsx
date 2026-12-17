'use client';

import { cn } from '@/lib/cn';

type Opt<T extends string> = { value: T; label: React.ReactNode };

export function Segmented<T extends string>({
  options, value, onChange, ariaLabel, className,
}: { options: Opt<T>[]; value: T; onChange: (v: T) => void; ariaLabel: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('flex rounded-xl bg-fill p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-11 flex-1 rounded-[9px] px-2.5 text-[13px] font-bold whitespace-nowrap',
            o.value === value && 'bg-card shadow-[0_1px_3px_rgba(0,0,0,.12)]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
