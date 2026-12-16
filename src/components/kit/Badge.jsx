import { cva } from 'class-variance-authority';
import { cn } from './cn';

export const badgeVariants = cva('inline-flex items-center gap-1 whitespace-nowrap rounded-md border font-medium [&_svg]:size-3.5', {
  variants: {
    tone: {
      neutral: 'border-line-2 bg-surface-2 text-fg-2',
      brand: 'border-brand/30 bg-brand-soft text-brand-fg',
      ok: 'border-ok/25 bg-ok-soft text-ok',
      warn: 'border-warn/25 bg-warn-soft text-warn',
      bad: 'border-bad/25 bg-bad-soft text-bad',
      info: 'border-info/25 bg-info-soft text-info',
      navy: 'border-navy bg-navy text-white',
      outline: 'border-line-2 bg-transparent text-fg-2',
    },
    size: { sm: 'h-5 px-1.5 text-[11px]', md: 'h-6 px-2 text-[12px]' },
  },
  defaultVariants: { tone: 'neutral', size: 'md' },
});
export function Badge({ tone, size, className, ...p }) {
  return <span className={cn(badgeVariants({ tone, size }), className)} {...p} />;
}
// pastila rotunjită (stare live, filtre active)
export function Pill({ className, live, children, ...p }) {
  return (
    <span className={cn('inline-flex h-7 items-center gap-2 rounded-full border border-line-2 bg-surface/70 px-3 text-[12.5px] font-medium text-fg-2 backdrop-blur', className)} {...p}>
      {live && <span className="live-dot" aria-hidden />}{children}
    </span>
  );
}
