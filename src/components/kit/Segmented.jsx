import { cn } from './cn';

// comutator segmentat (tab-uri): options = [[value, label, Icon?, count?]]
export function Segmented({ value, onChange, options, className, size = 'md', 'aria-label': al }) {
  return (
    <div role="tablist" aria-label={al} className={cn('inline-flex rounded-xl border border-line bg-surface-2 p-1', className)}>
      {options.map(([v, label, I, count]) => {
        const on = v === value;
        return (
          <button key={v} type="button" role="tab" aria-selected={on} onClick={() => onChange(v)}
            className={cn('inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] font-semibold transition-colors [&_svg]:size-4',
              size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-8 px-3.5 text-[13px]',
              on ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(2_6_23/.18)] dark:bg-surface-3' : 'text-muted hover:text-fg')}>
            {I && <I aria-hidden />}{label}{count != null && <span className={cn('rounded-full px-1.5 text-[11px] tnum', on ? 'bg-brand-soft text-brand-fg' : 'bg-surface-3 text-muted')}>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
