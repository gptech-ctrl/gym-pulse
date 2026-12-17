import { cn } from '@/lib/cn';

export function Card({ className, pad = true, ...rest }: React.HTMLAttributes<HTMLDivElement> & { pad?: boolean }) {
  return <div className={cn('rounded-[22px] bg-card shadow-card', pad && 'p-4', className)} {...rest} />;
}

/** Small uppercase section label above a card ("TODAY", "MEMBERSHIP"). */
export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mx-1 mt-[18px] mb-2 text-xs font-extrabold tracking-[.03em] text-mut uppercase', className)}>{children}</div>;
}
