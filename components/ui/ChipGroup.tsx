'use client';

import { cn } from '@/lib/cn';

type Opt<T extends string> = { value: T; label: React.ReactNode };
type Common<T extends string> = { options: Opt<T>[]; ariaLabel: string; className?: string };
type Single<T extends string> = Common<T> & { multi?: false; value: T | null; onChange: (v: T) => void };
type Multi<T extends string> = Common<T> & { multi: true; value: T[]; onChange: (v: T[]) => void };

export function chipClass(on: boolean) {
  return cn(
    'min-h-11 rounded-2xl border-2 px-[13px] text-sm font-semibold whitespace-nowrap',
    on ? 'border-pri bg-pri text-onpri' : 'border-line',
  );
}

export function ChipGroup<T extends string>(props: Single<T> | Multi<T>) {
  const isOn = (v: T) => (props.multi ? props.value.includes(v) : props.value === v);
  const toggle = (v: T) => {
    if (props.multi) props.onChange(isOn(v) ? props.value.filter((x) => x !== v) : [...props.value, v]);
    else props.onChange(v);
  };
  return (
    <div role={props.multi ? 'group' : 'radiogroup'} aria-label={props.ariaLabel} className={cn('flex flex-wrap gap-2', props.className)}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role={props.multi ? 'checkbox' : 'radio'}
          aria-checked={isOn(o.value)}
          onClick={() => toggle(o.value)}
          className={chipClass(isOn(o.value))}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
