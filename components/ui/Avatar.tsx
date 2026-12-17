import { cn } from '@/lib/cn';
import { gradientFor, initials } from '@/lib/ui-helpers';

export function Avatar({ name, size = 42, className }: { name: string; size?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('grid flex-none place-items-center rounded-full font-extrabold text-white', `g-${gradientFor(name)}`, className)}
      style={{ width: size, height: size, fontSize: Math.round(size / 3) }}
    >
      {initials(name)}
    </div>
  );
}
