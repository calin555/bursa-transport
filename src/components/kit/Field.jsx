import { forwardRef } from 'react';
import { cn } from './cn';

export const controlCls = 'h-10 w-full rounded-[10px] border border-line-2 bg-surface px-3 text-[14px] text-fg placeholder:text-faint transition-[border-color,box-shadow] outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:opacity-60 aria-[invalid=true]:border-bad';

export const Input = forwardRef(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(controlCls, className)} {...p} />;
});
export const Select = forwardRef(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cn(controlCls, 'appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-9', "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238b98b2' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]", className)} {...p} />;
});
export const Textarea = forwardRef(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(controlCls, 'h-auto min-h-24 py-2.5 leading-relaxed', className)} {...p} />;
});
export function Label({ className, ...p }) {
  return <label className={cn('mb-1.5 block text-[12.5px] font-medium text-fg-2', className)} {...p} />;
}
// <Field label="Oraș" hint="…" error="…">{input}</Field>
export function Field({ label, hint, error, htmlFor, className, children, required }) {
  return (
    <div className={cn('min-w-0', className)}>
      {label && <Label htmlFor={htmlFor}>{label}{required && <span className="text-brand"> *</span>}</Label>}
      {children}
      {error ? <p className="mt-1 text-[12px] text-bad" role="alert">{error}</p> : hint ? <p className="mt-1 text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}
export function Checkbox({ className, label, ...p }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-start gap-2.5 text-[13.5px] text-fg-2', className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" {...p} />
      <span>{label}</span>
    </label>
  );
}
