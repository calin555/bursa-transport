import { countryName, vehicleLabel } from '../data/constants';
import { fmtDate, fmtShort, hasVal, orUnspec } from '../utils';
import { isExpired } from '../validation';

export function Badges({ l }) {
  return (
    <>
      {l.demo && <span className="badge demo" title="Date demo – anunț fictiv">DEMO</span>}
      {l.source === 'facebook' && <span className="badge fb">Preluat din Facebook</span>}
      {l.ownerId !== 'demo' && l.source !== 'facebook' && !l.readOnly && <span className="badge mine">Al meu</span>}
      {isExpired(l) && <span className="badge expired">Expirat</span>}
    </>
  );
}

export const priceText = (l) => (l.price ? `${Number(l.price).toLocaleString('ro-RO')} €` : 'Negociabil');
export const routeParts = (l) =>
  l.kind === 'load'
    ? { from: orUnspec(l.fromCity), fromC: l.fromCountry, to: orUnspec(l.toCity || countryName(l.toCountry)), toC: l.toCountry }
    : { from: orUnspec(l.locCity), fromC: l.locCountry, to: l.destCity || (l.destCountry ? countryName(l.destCountry) : 'Oriunde'), toC: l.destCountry };

export default function ListingCard({ l, onOpen, actions }) {
  const r = routeParts(l);
  const isLoad = l.kind === 'load';
  return (
    <article className="listing" onClick={() => onOpen?.(l)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen?.(l)}>
      <div className="listing-main">
        <div className="route">
          <span className="city">{r.from}<small>{r.fromC}</small></span>
          <span className="arrow" aria-hidden>→</span>
          <span className="city">{r.to}<small>{r.toC}</small></span>
        </div>
        <div className="meta">
          <span>📅 {isLoad ? (hasVal(l.loadDate) ? `${fmtShort(l.loadDate)}${l.unloadDate ? ' → ' + fmtShort(l.unloadDate) : ''}` : 'nespecificat') : (hasVal(l.availDate) ? `din ${fmtDate(l.availDate)}` : 'nespecificat')}</span>
          <span>🚚 {vehicleLabel(l.vehicleType)}</span>
          <span>⚖️ {hasVal(isLoad ? l.weight : l.capacity) ? `${isLoad ? l.weight : l.capacity} t` : 'nespecificat'}</span>
          {l.pallets ? <span>📦 {l.pallets} paleți</span> : null}
        </div>
        <div className="badges"><Badges l={l} /></div>
      </div>
      <div className="listing-side">
        {isLoad && <div className={`price${l.price ? '' : ' nego'}`}>{priceText(l)}</div>}
        {actions ? (
          <div className="row-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>
        ) : (
          <button className="btn small">Detalii</button>
        )}
      </div>
    </article>
  );
}
