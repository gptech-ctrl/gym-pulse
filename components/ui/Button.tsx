import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'soft' | 'line' | 'volt' | 'red' | 'whatsapp' | 'ghost';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-pri text-onpri',
  soft: 'bg-tint text-ink',
  line: 'border-2 border-line',
  volt: 'bg-volt text-[#101114]',
  red: 'bg-redt text-red',
  whatsapp: 'bg-[#25D366] text-white',
  ghost: 'text-ink',
};

export function buttonClass(variant: ButtonVariant = 'primary', size?: 'sm', block?: boolean) {
  return cn(
    'inline-flex items-center justify-center gap-2 font-extrabold whitespace-nowrap no-underline transition-opacity disabled:opacity-45 disabled:cursor-not-allowed',
    size === 'sm' ? 'min-h-11 rounded-xl px-3 text-[13px]' : 'min-h-[46px] rounded-2xl px-4',
    VARIANT[variant],
    block && 'w-full',
  );
}

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm'; block?: boolean };

export function Button({ variant = 'primary', size, block, className, type = 'button', ...rest }: Props) {
  return <button type={type} className={cn(buttonClass(variant, size, block), className)} {...rest} />;
}
