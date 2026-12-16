import { forwardRef } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from './cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border font-semibold transition-[background,border-color,box-shadow,color,transform] duration-150 select-none active:translate-y-px disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'border-brand bg-brand text-white shadow-brand hover:bg-brand-hover hover:border-brand-hover',
        secondary: 'border-line-2 bg-surface text-fg hover:bg-surface-2 hover:border-faint/60',
        ghost: 'border-transparent bg-transparent text-fg-2 hover:bg-surface-2 hover:text-fg',
        dark: 'border-midnight bg-midnight text-white hover:bg-navy dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15',
        success: 'border-emerald bg-emerald text-white hover:brightness-110',
        danger: 'border-bad/40 bg-bad-soft text-bad hover:bg-bad hover:text-white',
        link: 'h-auto border-transparent bg-transparent p-0 text-brand-fg underline-offset-4 shadow-none hover:underline active:translate-y-0',
      },
      size: {
        sm: 'h-8 px-3 text-[13px]',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-5 text-[15px] rounded-xl',
        icon: 'size-10 p-0',
        'icon-sm': 'size-8 p-0',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

// <Button variant="primary" size="lg">…</Button>; `as="a"` pentru linkuri
export const Button = forwardRef(function Button({ as: Tag = 'button', variant, size, className, type, ...p }, ref) {
  return <Tag ref={ref} type={Tag === 'button' ? type || 'button' : type} className={cn(buttonVariants({ variant, size }), className)} {...p} />;
});
