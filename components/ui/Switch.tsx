'use client';

import { useId } from 'react';
import { cn } from '@/lib/cn';

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 flex-none items-center disabled:opacity-50"
    >
      <span className={cn('flex h-[30px] w-[50px] rounded-[15px] p-0.5 transition-colors', checked ? 'justify-end bg-[#34C759]' : 'bg-fill')}>
        <i className="h-[26px] w-[26px] rounded-[13px] bg-white shadow-[0_2px_4px_rgba(0,0,0,.2)]" />
      </span>
    </button>
  );
}

/** Label + optional note on the left, switch on the right. */
export function SwitchRow({ label, note, checked, onChange, disabled }: { label: string; note?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-14 items-center gap-3 px-3.5 py-2.5">
      <div className="grow cursor-pointer" id={id} onClick={() => !disabled && onChange(!checked)}>
        <div className="font-bold">{label}</div>
        {note && <div className="text-[13px] text-mut">{note}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}
