// Elementele de interfață ale rolurilor: pictograme, selectorul din antet, bara de secțiuni a panoului.
// Rolurile se disting prin culoare ȘI prin text și pictogramă (nu doar prin culoare).
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ClipboardList, Factory, FileText, Gauge, History, Inbox, MapPin, Package, PackagePlus, Plus, Receipt, Route, Shovel, ShoppingCart, Tags, Tractor, Truck, Warehouse } from 'lucide-react';
import { cn } from '../../components/kit';
import { ROLE_KEYS, ROLES } from '../roles';

export const ROLE_ICON = { BUYER: ShoppingCart, SUPPLIER: Factory, CARRIER: Truck, EQUIPMENT: Tractor };
// pictograma fiecărei secțiuni (meniul inferior și bara panoului)
export const ITEM_ICON = {
  panou: Gauge, solicita: PackagePlus, cereri: ClipboardList, oferte: Inbox, comenzi: Receipt, apropiere: MapPin,
  catalog: Package, preturi: Tags, puncte: Warehouse, vanzari: Receipt, curse: Route, flota: Truck, active: Truck, istoric: History, trimise: FileText, lucrari: Shovel, utilaje: Tractor,
};

export function RoleIcon({ role, className }) {
  const I = ROLE_ICON[role];
  return I ? <I className={className} aria-hidden /> : null;
}

// eticheta rolului: pictogramă + text, în culoarea rolului
export function RoleTag({ role, className }) {
  return <span className={cn('role-' + role, 'inline-flex items-center gap-1.5 rounded-md border border-brand/30 bg-brand-soft px-2 py-0.5 text-[12px] font-semibold text-brand-fg', className)}><RoleIcon role={role} className="size-3.5" />{ROLES[role].label}</span>;
}

// selectorul rolului activ din antet: schimbă rolul fără delogare; rolurile nedeținute apar ca „Adaugă rolul”
export function RoleSwitcher({ held, active, onPick }) {
  const [open, setOpen] = useState(false); const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const cur = active || null;
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="role-switcher"
        className={cn(cur && 'role-' + cur, 'flex h-10 items-center gap-1.5 rounded-[10px] border px-2.5 text-[13.5px] font-semibold transition-colors',
          cur ? 'border-brand/35 bg-brand-soft text-brand-fg hover:border-brand/60' : 'border-line-2 bg-surface text-fg hover:bg-surface-2')}>
        {cur ? <RoleIcon role={cur} className="size-4" /> : <Plus className="size-4" aria-hidden />}
        <span className="max-[380px]:sr-only">{cur ? ROLES[cur].label : 'Alege rolul'}</span><span className="sr-only">, schimbă rolul</span>
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-72 max-sm:fixed max-sm:inset-x-3 max-sm:top-[68px] max-sm:w-auto max-sm:max-h-[calc(100dvh-160px)] max-sm:overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop" role="menu" aria-label="Rolul activ">
          <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold uppercase tracking-[.08em] text-muted">Lucrezi ca</p>
          {ROLE_KEYS.map((k) => {
            const has = held.includes(k);
            return (
              <button key={k} type="button" role="menuitemradio" aria-checked={k === cur} onClick={() => { setOpen(false); onPick(k, has); }}
                className={cn('role-' + k, 'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-surface-2', k === cur && 'bg-brand-soft')}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand text-white"><RoleIcon role={k} className="size-[18px]" /></span>
                <span className="min-w-0 flex-1"><b className="block text-[14px] font-semibold text-fg">{ROLES[k].label}</b><span className="block text-[12px] text-muted">{has ? 'Deschide panoul' : 'Adaugă rolul'}</span></span>
                {k === cur ? <Check className="size-4 text-brand-fg" aria-hidden /> : !has && <Plus className="size-4 text-muted" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// bara de secțiuni a panoului (derulabilă orizontal pe mobil)
export function RoleBar({ role, current }) {
  const r = ROLES[role];
  return (
    <nav aria-label={`Panou ${r.label.toLowerCase()}`} className={cn('role-' + role, '-mx-4 mb-5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0')} data-testid="role-bar">
      <a href={'#/' + r.path} aria-current={current === 'panou' ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold', current === 'panou' ? 'border-brand bg-brand text-white' : 'border-brand/30 bg-brand-soft text-brand-fg')}><RoleIcon role={role} className="size-4" />Panou {r.label.toLowerCase()}</a>
      {r.items.map(([k, label, to]) => {
        const I = ITEM_ICON[k], on = current === k;
        return <a key={k} href={'#/' + to} aria-current={on ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium', on ? 'border-brand bg-brand text-white' : 'border-line-2 bg-surface text-fg-2 hover:border-brand/40 hover:text-fg')}>{I && <I className="size-3.5" aria-hidden />}{label}</a>;
      })}
    </nav>
  );
}
