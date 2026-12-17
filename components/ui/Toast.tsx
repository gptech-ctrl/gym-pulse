'use client';

import { createContext, useCallback, useContext, useState } from 'react';

type ToastItem = { id: number; text: React.ReactNode; action?: { label: string; onClick: () => void } };
const Ctx = createContext<(t: Omit<ToastItem, 'id'>, ms?: number) => number>(() => 0);

export function useToast() {
  return useContext(Ctx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((t: Omit<ToastItem, 'id'>, ms = 3500) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { ...t, id }]);
    if (ms > 0) setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), ms);
    return id;
  }, []);
  const dismiss = (id: number) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed top-[max(18px,env(safe-area-inset-top))] left-1/2 z-50 flex w-[min(440px,92vw)] -translate-x-1/2 flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} role="status" className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-[#16181D] px-4 py-3 text-sm text-white shadow-[0_10px_30px_rgba(0,0,0,.3)] [&_b]:text-volt">
            <div className="grow">{t.text}</div>
            {t.action && (
              <button type="button" className="min-h-11 rounded-xl bg-volt px-3 text-[13px] font-extrabold text-[#101114]" onClick={t.action.onClick}>
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="-mr-2 grid h-11 w-11 flex-none place-items-center rounded-xl text-lg text-white/70" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
