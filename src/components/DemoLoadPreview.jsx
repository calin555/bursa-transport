import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { vehicleLabels, placeLabel } from '../data/constants';
import { fmtDate } from '../utils';
import { DemoBadge, RouteText, money } from './ui';
import { Button } from './kit';

// Previzualizarea unei curse demonstrative (doar pentru vizitatori): spune clar că e un exemplu, fără firmă sau contact real,
// și invită la crearea unui cont gratuit.
export default function DemoLoadPreview({ l, go, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const prev = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      if (prev && document.contains(prev)) prev.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  if (!l) return null;
  const to = (p) => { onClose(); go(p); };
  const rows = [
    ['Marfă (exemplu)', l.notes],
    ['Greutate', `${l.weight} t`],
    ['Vehicul', vehicleLabels(l)],
    l.distanceKm ? ['Distanță', `${l.distanceKm} km`] : null,
    ['Încărcare', fmtDate(l.loadDate)],
    l.price ? ['Buget orientativ (exemplu)', money(l.price)] : null,
  ].filter(Boolean);
  return (
    <div className="overlay fixed inset-0 z-50 grid place-items-center bg-midnight/60 p-4 backdrop-blur-sm max-sm:items-end max-sm:p-0" onClick={onClose} role="presentation">
      <div className="modal relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-pop animate-fade-up scroll-thin max-sm:rounded-b-none max-sm:pb-8" role="dialog" aria-modal="true" aria-label="Exemplu demonstrativ de cursă" onClick={(e) => e.stopPropagation()} data-testid="demo-preview">
        <div aria-hidden className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-2 sm:hidden" />
        <button ref={closeRef} className="icon-btn close absolute right-3 top-3 grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg" onClick={onClose} aria-label="Închide"><X className="size-5" /></button>
        <div className="modal-head pr-10">
          <div className="kind-tag font-mono text-[11px] font-medium uppercase tracking-[.14em] text-brand">Exemplu de cursă</div>
          <h2 className="mt-2 font-display text-[20px] font-semibold leading-snug tracking-[-0.02em]"><RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} /></h2>
          <div className="badges mt-2.5"><DemoBadge /></div>
        </div>
        <div className="alert warn-alert mt-4 rounded-xl border border-warn/25 bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-fg-2" role="note">
          <b className="text-warn">Date demonstrative.</b> Aceasta este un exemplu de cum arată o cursă pe CargoBursa. Nu este o cursă reală și nu există o firmă sau un contact în spatele ei.
        </div>
        <dl className="dlist mt-4 divide-y divide-line rounded-xl border border-line">
          {rows.map(([k, v]) => <div key={k} className="drow flex justify-between gap-4 px-4 py-2.5 text-[13.5px]"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
        </dl>
        <p className="mt-4 text-[13px] leading-relaxed text-muted">Creează-ți cont gratuit ca să vezi cursele reale publicate pe CargoBursa și cele preluate din grupurile de transport de pe Facebook, să publici curse sau să licitezi.</p>
        <div className="btns mt-5 grid gap-2 sm:grid-cols-2">
          <Button variant="primary" size="lg" onClick={() => to('signup')} data-testid="demo-signup">Creează cont gratuit</Button>
          <Button size="lg" onClick={() => to('loads')}>Vezi cursele disponibile</Button>
        </div>
      </div>
    </div>
  );
}
