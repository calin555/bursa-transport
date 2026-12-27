import { Construction, Truck } from 'lucide-react';
import { cn } from './kit/cn';

const BASE = import.meta.env.BASE_URL;
// cele două piețe CargoBursa: bursa de transport (#/panou) și modulul Agregate (/agregate/), același cont
const MARKETS = [
  ['transport', 'Transporturi', 'Curse, licitații, camioane', Truck, `${BASE}#/panou`],
  ['agregate', 'Agregate & Materiale', 'Agregate, beton, asfalt, utilaje', Construction, `${BASE}agregate/`],
];

export default function MarketSwitch({ active, className }) {
  return (
    <nav aria-label="Alege piața" className={cn('grid grid-cols-2 gap-3', className)} data-testid="market-switch">
      {MARKETS.map(([k, label, sub, Icon, href]) => {
        const on = k === active;
        return (
          <a key={k} href={href} aria-current={on ? 'page' : undefined}
            className={cn('flex min-h-[88px] items-center gap-3 rounded-2xl border p-3 transition-colors max-sm:flex-col max-sm:items-start max-sm:justify-center sm:p-4',
              on ? 'border-brand bg-brand text-white shadow-sm' : 'border-line bg-surface-2 text-fg hover:border-brand/40 hover:bg-brand-soft')}>
            <Icon className={cn('size-7 shrink-0', on ? 'text-white' : 'text-fg-2')} aria-hidden />
            <span className="min-w-0">
              <b className="block font-display text-[16px] font-semibold leading-tight sm:text-[18px]">{label}</b>
              <span className={cn('block text-[12.5px] max-sm:hidden', on ? 'text-white/85' : 'text-muted')}>{sub}</span>
            </span>
          </a>
        );
      })}
    </nav>
  );
}
