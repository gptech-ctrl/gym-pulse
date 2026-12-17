import { forwardRef, useId } from 'react';
import { cn } from '@/lib/cn';

export const fieldClass =
  'w-full min-h-[46px] rounded-[14px] border-2 border-line bg-card px-3 text-base outline-none focus:border-vio aria-[invalid=true]:border-red';

function Wrap({ label, hint, error, id, children }: { label?: string; hint?: string; error?: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-[5px]">
      {label && (
        <label htmlFor={id} className="text-[13px] font-semibold text-mut">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <div id={`${id}-err`} className="text-[13px] font-semibold text-red">{error}</div>
      ) : hint ? (
        <div className="text-xs text-mut">{hint}</div>
      ) : null}
    </div>
  );
}

type Extra = { label?: string; hint?: string; error?: string };

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & Extra>(function Input(
  { label, hint, error, className, id, ...rest }, ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap label={label} hint={hint} error={error} id={fid}>
      <input ref={ref} id={fid} aria-invalid={!!error} aria-describedby={error ? `${fid}-err` : undefined} className={cn(fieldClass, className)} {...rest} />
    </Wrap>
  );
});

export const DateInput = forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & Extra>(function DateInput(props, ref) {
  return <Input ref={ref} type="date" {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & Extra>(function Textarea(
  { label, hint, error, className, id, ...rest }, ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Wrap label={label} hint={hint} error={error} id={fid}>
      <textarea ref={ref} id={fid} aria-invalid={!!error} className={cn(fieldClass, 'min-h-[76px] resize-y py-2.5', className)} {...rest} />
    </Wrap>
  );
});

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & Extra & { options: { value: string; label: string }[] }>(
  function Select({ label, hint, error, className, id, options, ...rest }, ref) {
    const auto = useId();
    const fid = id ?? auto;
    return (
      <Wrap label={label} hint={hint} error={error} id={fid}>
        <select ref={ref} id={fid} aria-invalid={!!error} className={cn(fieldClass, className)} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </Wrap>
    );
  },
);
