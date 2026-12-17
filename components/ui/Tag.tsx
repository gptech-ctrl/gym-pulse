import { cn } from '@/lib/cn';
import { STATUS_LABEL, statusTone, type MemberStatus, type TagTone } from '@/lib/status';

const TONE: Record<TagTone, string> = {
  green: 'bg-grnt text-grn',
  orange: 'bg-orat text-ora',
  red: 'bg-redt text-red',
  violet: 'bg-viot text-vio',
  sky: 'bg-skyt text-sky',
  grey: 'bg-fill text-mut',
  lime: 'bg-tint text-ink',
};

export function Tag({ tone = 'grey', className, ...rest }: React.HTMLAttributes<HTMLSpanElement> & { tone?: TagTone }) {
  return <span className={cn('inline-block rounded-lg px-2 py-[3px] text-[11px] font-extrabold whitespace-nowrap', TONE[tone], className)} {...rest} />;
}

export function StatusTag({ status }: { status: MemberStatus }) {
  return <Tag tone={statusTone(status)}>{STATUS_LABEL[status]}</Tag>;
}
