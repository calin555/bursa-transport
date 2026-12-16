import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// combină clase Tailwind fără conflicte (ultima câștigă): cn('px-2', cond && 'px-4')
export const cn = (...a) => twMerge(clsx(a));
