import { cn } from './cn';

export function Card({ as: Tag = 'section', className, ...p }) {
  return <Tag className={cn('rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(2_6_23/.05)]', className)} {...p} />;
}
export function CardHeader({ className, title, sub, action, icon: I, children, ...p }) {
  return (
    <div className={cn('flex items-center gap-3 border-b border-line px-5 py-3.5', className)} {...p}>
      {I && <I className="size-4 shrink-0 text-brand" aria-hidden />}
      <div className="min-w-0 flex-1">
        {title && <h2 className="truncate font-display text-[15px] font-semibold leading-tight">{title}</h2>}
        {sub && <p className="mt-0.5 text-[12.5px] text-muted">{sub}</p>}
        {children}
      </div>
      {action}
    </div>
  );
}
export function CardBody({ className, ...p }) {
  return <div className={cn('p-5', className)} {...p} />;
}
// eticheta mică de secțiune (majuscule, spațiere largă)
export function Eyebrow({ className, ...p }) {
  return <div className={cn('font-mono text-[11px] font-medium uppercase tracking-[.14em] text-brand', className)} {...p} />;
}
export function PageHeader({ title, sub, actions, eyebrow, className }) {
  return (
    <div className={cn('mb-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end', className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <Eyebrow className="mb-2">{eyebrow}</Eyebrow>}
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[14px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
