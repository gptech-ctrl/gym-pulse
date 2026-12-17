'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', h);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
}

function useFocusFirst(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  return ref;
}

/** Bottom sheet (phones). Respects the bottom safe area. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  useEscape(open, onClose);
  const ref = useFocusFirst(open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-end bg-[rgba(10,11,13,.5)]" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="scroll-area max-h-[90dvh] w-full max-w-[520px] overflow-y-auto rounded-t-[28px] bg-card px-[18px] pt-3 pb-[calc(26px+env(safe-area-inset-bottom))] outline-none"
      >
        <div className="mx-auto mb-2.5 h-[5px] w-10 rounded-[3px] bg-line" />
        {title && <h2 className="bc mb-3 text-[26px]">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

/** Centered modal (desktop). */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode; wide?: boolean }) {
  useEscape(open, onClose);
  const ref = useFocusFirst(open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-[rgba(10,11,13,.5)] px-3.5 py-10" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn('w-full rounded-3xl bg-bg p-5 outline-none', wide ? 'max-w-[880px]' : 'max-w-[640px]')}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="bc text-[28px]">{title}</h2>}
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-card text-xl">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
