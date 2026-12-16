import { ExternalLink, Lock, MessageCircle, Phone, User, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { countryName, vehicleLabels, placeLabel } from '../data/constants';
import { fmtDate, telHref, waHref, hasVal, orUnspec } from '../utils';
import { Badges, priceText } from './ListingCard';
import { Stars, VerifyBadges } from './ui';
import { Button } from './kit';

const Row = ({ k, v }) => (v === '' || v == null ? null : <div className="drow grid gap-0.5 px-4 py-2.5 sm:grid-cols-[170px_1fr] sm:gap-4"><dt className="text-[12.5px] text-muted">{k}</dt><dd className="min-w-0 break-words text-[14px] font-medium">{v}</dd></div>);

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
    <div className="overlay fixed inset-0 z-50 grid place-items-center bg-midnight/60 p-4 backdrop-blur-sm max-sm:items-end max-sm:p-0" onClick={onClose} role="presentation">
      <div className="modal scroll-thin relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-pop animate-fade-up max-sm:rounded-b-none max-sm:pb-8" role="dialog" aria-modal="true" aria-label="Detalii anunț" onClick={(e) => e.stopPropagation()}>
        <div aria-hidden className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-2 sm:hidden" />
        <button ref={closeRef} className="icon-btn close absolute right-3 top-3 grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg" onClick={onClose} aria-label="Închide"><X className="size-5" /></button>
        <div className="modal-head pr-10">
          <div className="kind-tag font-mono text-[11px] font-medium uppercase tracking-[.14em] text-brand">{isLoad ? 'Încărcare' : 'Camion liber'}</div>
          <h2 className="mt-2 font-display text-[22px] font-semibold leading-snug tracking-[-0.02em]">
            {isLoad ? `${placeLabel(l.fromCity, l.fromPostalCode)} → ${l.toCity ? placeLabel(l.toCity, l.toPostalCode) : countryName(l.toCountry)}` : `${placeLabel(l.locCity, l.locPostalCode)} → ${l.destCity ? placeLabel(l.destCity, l.destPostalCode) : 'oriunde'}`}
          </h2>
          <div className="badges mt-2.5 flex flex-wrap items-center gap-1.5 empty:hidden"><Badges l={l} /></div>
        </div>
        <dl className="details mt-5 divide-y divide-line rounded-xl border border-line">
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
          <div className="contact-locked mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-warn/25 bg-warn-soft px-4 py-3 text-[13px] text-fg-2" data-testid="contact-locked"><Lock className="size-4 text-warn" aria-hidden /> <span className="min-w-0 flex-1">Datele de contact sunt vizibile după activarea contului comercial.</span>
            <Button as="a" variant="primary" size="sm" className="btn small primary" href="#/activare" onClick={onClose}>Activează contul</Button></div>
        ) : (
        <div className="contact mt-4 grid gap-3 rounded-xl border border-line bg-surface-2/50 p-4">
          <div className="contact-name flex flex-wrap items-center gap-2 text-[14px] font-semibold"><User className="size-4 text-muted" aria-hidden /> {orUnspec(l.contactName)}{hasVal(l.phone) ? <span className="phone-text font-mono text-[13.5px] font-medium text-fg-2 tnum">{l.phone}</span> : null}</div>
          <div className="contact-btns grid gap-2 sm:grid-cols-2 [&>a]:w-full">
            {hasVal(l.phone) ? (
              <>
                <Button as="a" variant="primary" size="lg" className="btn primary" href={telHref(l.phone)}><Phone aria-hidden /> Sună</Button>
                <Button as="a" variant="success" size="lg" className="btn wa" href={waHref(l.phone, waText)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> WhatsApp</Button>
              </>
            ) : l.sourceUrl ? (
              <Button as="a" variant="primary" size="lg" className="btn primary fb-contact sm:col-span-2" href={l.sourceUrl} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> Contact prin Facebook</Button>
            ) : (
              <span className="text-[13px] text-muted">Fără telefon — nespecificat</span>
            )}
          </div>
        </div>
        )}

        {company && (
          <div className="company-mini inline mt-4 grid gap-1.5 rounded-xl border border-line p-4">
            <div className="kind-tag font-mono text-[11px] font-medium uppercase tracking-[.14em] text-muted">Transportator</div>
            <button className="link big text-left font-display text-[16px] font-semibold text-brand-fg hover:underline" onClick={() => onCompany(company.id)}>{company.name}</button>
            <div><Stars value={company.ratingAvg} count={company.ratingCount} small /></div>
            <VerifyBadges c={company} />
          </div>
        )}

        {l.source === 'facebook' && (
          <div className="fb-source mt-4 grid gap-2 rounded-xl border border-info/25 bg-info-soft/60 p-4 text-[13px] text-fg-2 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:font-semibold [&_a]:text-info [&_a:hover]:underline [&_summary]:cursor-pointer [&_summary]:font-medium [&_details_p]:mt-2 [&_details_p]:whitespace-pre-wrap [&_details_p]:text-muted">
            <div><strong>Sursă:</strong> {l.sourceGroup ? `grupul „${l.sourceGroup}”` : 'Facebook'}{l.sourceAuthor ? ` · ${l.sourceAuthor}` : ''}</div>
            {l.sourceUrl && <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer">Vezi postarea originală <ExternalLink className="size-3.5" aria-hidden /></a>}
            {(l.sourceText || l.notes) && <details><summary>Text original</summary><p>{l.sourceText || l.notes}</p></details>}
            <p className="hint text-[12px] text-muted">Anunț preluat din Facebook; detaliile au fost extrase automat – verifică-le în postarea originală.</p>
          </div>
        )}
        {l.demo && <p className="hint text-[12px] text-muted">Acesta este un anunț demo, cu date fictive.</p>}
      </div>
    </div>
  );
}
