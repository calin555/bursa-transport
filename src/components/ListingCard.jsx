import { getCurrentUserId } from '../data/api';
import { countryName, vehicleLabels, placeLabel } from '../data/constants';
import { perKm } from '../data/market';
import { fmtDate, fmtShort, hasVal, orUnspec, openOnClick } from '../utils';
import { isExpired } from '../validation';
import { ArrowRight, Building2, CalendarDays, Gavel, Package, Truck, Weight, Zap } from 'lucide-react';
import { isAuctionLoad, auctionEnded, auctionActionLabel } from '../data/auction-ui';
import { Countdown, Flag, StatusChip, TestBadge, money } from './ui';
import { isGroupage, truckFreePallets } from '../data/groupage';

export function Badges({ l }) {
  const contactOnly = l.kind === 'load' && (l.bidMode === 'contact' || l.source === 'facebook');
  return (
    <>
      {l.kind === 'load' && isGroupage(l) && <span className="badge groupage" title="Ocupă doar o parte din camion">Grupaj{l.pallets ? ` · ${l.pallets} paleți` : l.ldm ? ` · ${l.ldm} m` : ''}</span>}
      {l.kind === 'truck' && truckFreePallets(l) != null && <span className="badge groupage" title="Camionul mai are loc pentru grupaj">Loc grupaj: {l.freePallets ? `${l.freePallets} paleți` : `${l.freeLdm} m`}</span>}
      {l.kind === 'load' && l.shipperAnonymous && <span className="badge shipper-rep" title="Numele expeditorului apare după atribuire; ratingul și cursele atribuite se văd de acum">{(l.shipperRatingCount ?? (l.shipperRatingBand !== '0' ? 1 : 0)) > 0 && (l.shipperRatingExact ?? l.shipperRatingAvg) != null ? `Expeditor ★ ${String(l.shipperRatingExact ?? l.shipperRatingAvg).replace('.', ',')}` : 'Expeditor fără evaluări'}{l.shipperAwardedCount > 0 ? ` · ${l.shipperAwardedCount} curse atribuite` : ''}{l.shipperVerified ? ' · verificat' : ''}</span>}
      {l.demo && <span className="badge demo" title="D = date demonstrative (anunț fictiv)" aria-label="Date demonstrative">D</span>}
      {l.source === 'facebook' && <span className="badge fb">Preluat din Facebook</span>}
      {isAuctionLoad(l) && (auctionEnded(l)
        ? <span className="badge auction ended" title="Licitația nu mai primește oferte"><Gavel className="ico-sm" aria-hidden /> Licitație încheiată</span>
        : <span className="badge auction" title="Licitație inversă: transportatorii trimit oferte, prețul scade"><Gavel className="ico-sm" aria-hidden /> Licitație</span>)}
      {contactOnly && <span className="badge contact" title="Fără licitație: contactezi direct expeditorul">Doar contact</span>}
      {l.kind === 'load' && String(l.bidMode).includes('fix') && l.status === 'activ' && <span className="badge book"><Zap className="ico-sm" aria-hidden /> Rezervă acum</span>}
      {!l.demo && l.source !== 'facebook' && !l.readOnly && l.ownerId && l.ownerId === getCurrentUserId() && <span className="badge mine">Al meu</span>}
      {l.status === 'activ' && isExpired(l) && <span className="badge expired">Expirat</span>}
    </>
  );
}

export const priceText = (l) => (l.price ? `${Number(l.price).toLocaleString('ro-RO')} €` : 'Negociabil');
export const routeParts = (l) =>
  l.kind === 'load'
    ? { from: placeLabel(orUnspec(l.fromCity), l.fromPostalCode), fromC: l.fromCountry, to: l.toCity ? placeLabel(l.toCity, l.toPostalCode) : orUnspec(countryName(l.toCountry)), toC: l.toCountry }
    : { from: placeLabel(orUnspec(l.locCity), l.locPostalCode), fromC: l.locCountry, to: l.destCity ? placeLabel(l.destCity, l.destPostalCode) : (l.destCountry ? countryName(l.destCountry) : 'Oriunde'), toC: l.destCountry };

function LoadPrice({ l }) {
  const km = l.distanceKm;
  const contactOnly = l.bidMode === 'contact' || l.source === 'facebook';
  if (l.status !== 'activ') {
    return <div className="pricebox"><div className="price">{money(l.finalPrice)}</div><div className="sub">{perKm(l.finalPrice, km) ? `${perKm(l.finalPrice, km).toFixed(2)} €/km` : ''}</div></div>;
  }
  if (contactOnly) {
    return <div className="pricebox"><div className={`price${l.price ? '' : ' nego'}`}>{priceText(l)}</div>{l.price && km ? <div className="sub">{perKm(l.price, km).toFixed(2)} €/km</div> : null}</div>;
  }
  const isAuction = String(l.bidMode).includes('licitatie');
  return (
    <div className="pricebox">
      {isAuction && (l.bestBid
        ? <><div className="price">{money(l.bestBid)}</div><div className="sub">cea mai bună · {l.bidCount} {l.bidCount === 1 ? 'ofertă' : 'oferte'}</div></>
        : <><div className="price nego">Fără oferte</div><div className="sub">fii primul</div></>)}
      {l.bookNowPrice && String(l.bidMode).includes('fix') ? <div className="booknow"><Zap className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> {money(l.bookNowPrice)}{km ? ` · ${perKm(l.bookNowPrice, km).toFixed(2)} €/km` : ''}</div> : null}
      {isAuction && l.bidDeadline && <Countdown iso={l.bidDeadline} compact />}
    </div>
  );
}

/** Buton vizibil pe anunțurile cu licitație: deschide pagina licitației (acolo se licitează sau se intră în cont). */
export function AuctionButton({ l, session, onOpen, small = true }) {
  if (!isAuctionLoad(l)) return null;
  const label = auctionActionLabel(l, session);
  const view = label !== 'Licitează';
  return (
    <button type="button" className={'btn auction-btn' + (small ? ' small' : '') + (view ? ' auction-view' : ' primary')} data-testid="auction-btn"
      aria-label={label + ': ' + (l.fromCity || '') + ' – ' + (l.toCity || '')}
      onClick={(e) => { e.stopPropagation(); onOpen?.(l); }} onKeyDown={(e) => e.stopPropagation()}>
      <Gavel className="ico-sm" aria-hidden /> {label}
    </button>
  );
}

export default function ListingCard({ l, onOpen, actions, company, session }) {
  const r = routeParts(l);
  const isLoad = l.kind === 'load';
  return (
    <article className="listing" {...openOnClick(() => onOpen?.(l))}>
      <div className="listing-main">
        <div className="route">
          <span className="city"><Flag code={r.fromC} />{r.from}<small>{r.fromC}</small></span>
          <ArrowRight className="ico-sm arrow" aria-label="către" />
          <span className="city"><Flag code={r.toC} />{r.to}<small>{r.toC}</small></span>
          {isLoad && l.distanceKm ? <span className="km">{l.distanceKm} km</span> : null}
        </div>
        <div className="meta">
          <span><CalendarDays className="ico-sm" aria-hidden />{isLoad ? (hasVal(l.loadDate) ? `${fmtShort(l.loadDate)}${l.unloadDate ? ' → ' + fmtShort(l.unloadDate) : ''}` : 'nespecificat') : (hasVal(l.availDate) ? `din ${fmtDate(l.availDate)}` : 'nespecificat')}</span>
          <span><Truck className="ico-sm" aria-hidden />{vehicleLabels(l)}</span>
          <span><Weight className="ico-sm" aria-hidden />{hasVal(isLoad ? l.weight : l.capacity) ? `${isLoad ? l.weight : l.capacity} t` : 'nespecificat'}</span>
          {l.pallets ? <span><Package className="ico-sm" aria-hidden />{l.pallets} paleți</span> : null}
          {company && <span><Building2 className="ico-sm" aria-hidden />{company.name}{company.isTest ? <TestBadge /> : null}</span>}
        </div>
        <div className="badges">{isLoad && <StatusChip l={l} />}<Badges l={l} />{company?.isTest && <TestBadge />}{l.myBid && <span className="badge mybid">Oferta ta: {money(l.myBid.status === 'contraoferta' ? l.myBid.counterPrice : l.myBid.price)}{l.myBid.status === 'contraoferta' ? ' (contraofertă)' : ''}</span>}</div>
      </div>
      <div className="listing-side">
        {isLoad ? <LoadPrice l={l} /> : null}
        {isAuctionLoad(l) && !actions && <AuctionButton l={l} session={session} onOpen={onOpen} />}
        {actions ? <div className="row-actions" onClick={(e) => e.stopPropagation()}>{actions}</div> : !isAuctionLoad(l) && <button className="btn small">Detalii</button>}
      </div>
    </article>
  );
}
