import { ExternalLink, Lock, MessageCircle, Phone, User, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { countryName, vehicleLabels, placeLabel } from '../data/constants';
import { fmtDate, telHref, waHref, hasVal, orUnspec } from '../utils';
import { Badges, priceText } from './ListingCard';
import { Stars, VerifyBadges } from './ui';

const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="drow"><dt>{k}</dt><dd>{v}</dd></div>);

export default function DetailModal({ l, onClose, company, onCompany }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  // focusul intră în modal la deschidere și revine pe elementul de unde s-a deschis la închidere
  useEffect(() => {
    const prev = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => { if (prev && document.contains(prev)) prev.focus?.({ preventScroll: true }); };
  }, []);
  if (!l) return null;
  const isLoad = l.kind === 'load';
  const place = (city, c, postal) => { const name = postal ? placeLabel(orUnspec(city), postal) : orUnspec(city); return c ? (postal ? `${name}, ${countryName(c)}` : `${name} (${countryName(c)})`) : name; };
  const waText = isLoad
    ? `Bună ziua, mă interesează încărcarea ${l.fromCity} → ${l.toCity || countryName(l.toCountry)} (CargoBursa).`
    : `Bună ziua, mă interesează camionul liber din ${l.locCity} (CargoBursa).`;

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Detalii anunț" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="icon-btn close" onClick={onClose} aria-label="Închide"><X className="ico" /></button>
        <div className="modal-head">
          <div className="kind-tag">{isLoad ? 'Încărcare' : 'Camion liber'}</div>
          <h2>
            {isLoad ? `${placeLabel(l.fromCity, l.fromPostalCode)} → ${l.toCity ? placeLabel(l.toCity, l.toPostalCode) : countryName(l.toCountry)}` : `${placeLabel(l.locCity, l.locPostalCode)} → ${l.destCity ? placeLabel(l.destCity, l.destPostalCode) : 'oriunde'}`}
          </h2>
          <div className="badges"><Badges l={l} /></div>
        </div>
        <dl className="details">
          {isLoad ? (
            <>
              <Row k="Încărcare" v={`${place(l.fromCity, l.fromCountry, l.fromPostalCode)} · ${fmtDate(l.loadDate)}`} />
              <Row k="Descărcare" v={`${place(l.toCity, l.toCountry, l.toPostalCode)}${l.unloadDate ? ' · ' + fmtDate(l.unloadDate) : ''}`} />
              <Row k="Greutate" v={hasVal(l.weight) ? `${l.weight} t` : 'nespecificat'} />
              <Row k="Paleți" v={l.pallets} />
              <Row k="Volum" v={l.volume ? `${l.volume} m³` : ''} />
              <Row k="Vehicul necesar" v={vehicleLabels(l)} />
              <Row k="Preț" v={priceText(l)} />
            </>
          ) : (
            <>
              <Row k="Locația curentă" v={place(l.locCity, l.locCountry, l.locPostalCode)} />
              <Row k="Destinație dorită" v={l.destCity ? place(l.destCity, l.destCountry, l.destPostalCode) : 'Oriunde'} />
              <Row k="Disponibil din" v={fmtDate(l.availDate)} />
              <Row k="Vehicul" v={vehicleLabels(l)} />
              <Row k="Capacitate" v={hasVal(l.capacity) ? `${l.capacity} t` : 'nespecificat'} />
              <Row k="Paleți" v={l.pallets} />
              <Row k="Loc pentru grupaj" v={l.freePallets || l.freeLdm ? [l.freePallets ? `${l.freePallets} paleți` : '', l.freeLdm ? `${l.freeLdm} m de podea` : ''].filter(Boolean).join(' · ') : ''} />
              <Row k="Volum" v={l.volume ? `${l.volume} m³` : ''} />
            </>
          )}
          <Row k="Observații" v={l.source === 'facebook' && l.sourceText ? '' : l.notes} />
        </dl>

        {l.contactHidden ? (
          <div className="contact-locked" data-testid="contact-locked"><Lock className="ico-sm" aria-hidden /> <span>Datele de contact sunt vizibile după activarea contului comercial.</span>
            <a className="btn small primary" href="#/activare" onClick={onClose}>Activează contul</a></div>
        ) : (
        <div className="contact">
          <div className="contact-name"><User className="ico-sm" aria-hidden /> {orUnspec(l.contactName)}{hasVal(l.phone) ? <span className="phone-text">{l.phone}</span> : null}</div>
          <div className="contact-btns">
            {hasVal(l.phone) ? (
              <>
                <a className="btn primary" href={telHref(l.phone)}><Phone className="ico-sm" aria-hidden /> Sună</a>
                <a className="btn wa" href={waHref(l.phone, waText)} target="_blank" rel="noopener noreferrer"><MessageCircle className="ico-sm" aria-hidden /> WhatsApp</a>
              </>
            ) : l.sourceUrl ? (
              <a className="btn primary fb-contact" href={l.sourceUrl} target="_blank" rel="noopener noreferrer"><MessageCircle className="ico-sm" aria-hidden /> Contact prin Facebook</a>
            ) : (
              <span className="muted">Fără telefon — nespecificat</span>
            )}
          </div>
        </div>
        )}

        {company && (
          <div className="company-mini inline">
            <div className="kind-tag">Transportator</div>
            <button className="link big" onClick={() => onCompany(company.id)}>{company.name}</button>
            <div><Stars value={company.ratingAvg} count={company.ratingCount} small /></div>
            <VerifyBadges c={company} />
          </div>
        )}

        {l.source === 'facebook' && (
          <div className="fb-source">
            <div><strong>Sursă:</strong> {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}{l.sourceAuthor ? ` · ${l.sourceAuthor}` : ''}</div>
            {l.sourceUrl && <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi postarea originală <ExternalLink className="ico-sm" aria-hidden /></a>}
            {(l.sourceText || l.notes) && <details><summary>Text original</summary><p>{l.sourceText || l.notes}</p></details>}
            <p className="hint">Anunț preluat din Facebook; detaliile au fost extrase automat – verifică-le în postarea originală.</p>
          </div>
        )}
        {l.demo && <p className="hint">Acesta este un anunț demo, cu date fictive.</p>}
      </div>
    </div>
  );
}
