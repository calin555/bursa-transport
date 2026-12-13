import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { vehicleLabels, placeLabel } from '../data/constants';
import { fmtDate } from '../utils';
import { DemoBadge, RouteText, money } from './ui';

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
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Exemplu demonstrativ de cursă" onClick={(e) => e.stopPropagation()} data-testid="demo-preview">
        <button ref={closeRef} className="icon-btn close" onClick={onClose} aria-label="Închide"><X className="ico" /></button>
        <div className="modal-head">
          <div className="kind-tag">Exemplu de cursă</div>
          <h2><RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} /></h2>
          <div className="badges"><DemoBadge /></div>
        </div>
        <div className="alert warn-alert" role="note">
          <b>Date demonstrative.</b> Aceasta este un exemplu de cum arată o cursă pe CargoBursa. Nu este o cursă reală și nu există o firmă sau un contact în spatele ei.
        </div>
        <dl className="dlist">
          <div className="drow"><dt>Marfă (exemplu)</dt><dd>{l.notes}</dd></div>
          <div className="drow"><dt>Greutate</dt><dd>{l.weight} t</dd></div>
          <div className="drow"><dt>Vehicul</dt><dd>{vehicleLabels(l)}</dd></div>
          {l.distanceKm ? <div className="drow"><dt>Distanță</dt><dd>{l.distanceKm} km</dd></div> : null}
          <div className="drow"><dt>Încărcare</dt><dd>{fmtDate(l.loadDate)}</dd></div>
          {l.price ? <div className="drow"><dt>Buget orientativ (exemplu)</dt><dd>{money(l.price)}</dd></div> : null}
        </dl>
        <p className="small muted">Creează-ți cont gratuit ca să vezi cursele reale publicate pe CargoBursa și cele preluate din grupurile de transport de pe Facebook, să publici curse sau să licitezi.</p>
        <div className="btns">
          <button className="btn primary" onClick={() => to('signup')} data-testid="demo-signup">Creează cont gratuit</button>
          <button className="btn" onClick={() => to('loads')}>Vezi cursele disponibile</button>
        </div>
      </div>
    </div>
  );
}
