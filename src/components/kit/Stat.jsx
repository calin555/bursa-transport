import { cn } from './cn';

// indicator cheie (KPI): eticheta mică, valoare mono, detaliu colorat
export function Stat({ label, value, sub, tone = 'muted', icon: I, onClick, className, children }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cn('kpi group min-w-0 px-5 py-4 text-left', onClick && 'transition-colors hover:bg-surface-2', className)}>
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[.08em] text-muted">{I && <I className="size-3.5" aria-hidden />}{label}</div>
      <div className="mt-1.5 font-mono text-[24px] leading-none tracking-[-0.02em] text-fg tnum">{value}</div>
      {sub && <div className={cn('mt-1.5 truncate text-[12px]', { ok: 'text-ok', bad: 'text-bad', warn: 'text-warn', brand: 'text-brand-fg', muted: 'text-muted' }[tone])}>{sub}</div>}
      {children}
    </Tag>
  );
}
export function StatStrip({ className, children }) {
  return <div className={cn('grid grid-cols-2 divide-line overflow-hidden rounded-2xl border border-line bg-surface sm:grid-cols-4 [&>*]:border-line max-sm:[&>*:nth-child(odd)]:border-r max-sm:[&>*:nth-child(n+3)]:border-t sm:divide-x', className)}>{children}</div>;
}
