import { cn } from '@/lib/cn';
import type { Gradient } from '@/lib/ui-helpers';

/** KPI tile. With a gradient it is the coloured stat card from the prototype; without, a plain card. */
export function Stat({ label, value, sub, gradient, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; gradient?: Gradient; className?: string }) {
  return (
    <div className={cn('rounded-[22px] p-4', gradient ? `g-${gradient} text-white` : 'bg-card shadow-card', className)}>
      <div className={cn('text-xs font-bold', gradient ? 'text-white/85' : 'text-mut')}>{label}</div>
      <div className="bc mt-1.5 text-[34px]">{value}</div>
      {sub && <div className={cn('mt-1 text-xs', gradient ? 'text-white/85' : 'text-mut')}>{sub}</div>}
    </div>
  );
}
