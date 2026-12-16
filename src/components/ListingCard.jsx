import { getCurrentUserId } from '../data/api';
import { countryName, vehicleLabels, placeLabel } from '../data/constants';
import { perKm } from '../data/market';
import { fmtDate, fmtShort, hasVal, orUnspec, openOnClick } from '../utils';
import { isExpired } from '../validation';
import { ArrowRight, Building2, CalendarDays, Gavel, Package, Truck, Weight, Zap } from 'lucide-react';
import { isAuctionLoad, auctionEnded, auctionActionLabel } from '../data/auction-ui';
import { Countdown, Flag, StatusChip, TestBadge, money } from './ui';
import { Button, badgeVariants, cn } from './kit';
import { isGroupage, truckFreePallets } from '../data/groupage';

const bd = (tone) => badgeVariants({ tone, size: 'md' });

export function Badges({ l }) {
  const contactOnly = l.kind === 'load' && (l.bidMode === 'contact' || l.source === 'facebook');
  return (
    <span className="contents [&_.demo]:inline-flex [&_.demo]:h-5 [&_.demo]:items-center [&_.demo]:rounded [&_.demo]:border [&_.demo]:border-amber-500/40 [&_.demo]:bg-amber-500/10 [&_.demo]:px-1.5 [&_.demo]:font-mono [&_.demo]:text-[10.5px] [&_.demo]:font-semibold [&_.demo]:text-amber-600 dark:[&_.demo]:text-amber-400">
      {l.kind === 'load' && isGroupage(l) && <span className={cn('badge groupage', bd('info'))} title="Ocupă doar o parte din camion">Grupaj{l.pallets ? ` · ${l.pallets} paleți` : l.ldm ? ` · ${l.ldm} m` : ''}</span>}
      {l.kind === 'truck' && truckFreePallets(l) != null && <span className={cn('badge groupage', bd('info'))} title="Camionul mai are loc pentru grupaj">Loc grupaj: {l.freePallets ? `${l.freePallets} paleți` : `${l.freeLdm} m`}</span>}
      {l.kind === 'load' && l.shipperAnonymous && <span className={cn('badge shipper-rep', bd('neutral'))} title="Numele expeditorului apare după atribuire; ratingul și cursele atribuite se văd de acum">{(l.shipperRatingCount ?? (l.shipperRatingBand !== '0' ? 1 : 0)) > 0 && (l.shipperRatingExact ?? l.shipperRatingAvg) != null ? `Expeditor ★ ${String(l.shipperRatingExact ?? l.shipperRatingAvg).replace('.', ',')}` : 'Expeditor fără evaluări'}{l.shipperAwardedCount > 0 ? ` · ${l.shipperAwardedCount} curse atribuite` : ''}{l.shipperVerified ? ' · verificat' : ''}</span>}
      {l.demo && <span className="badge demo" title="D = date demonstrative (anunț fictiv)" aria-label="Date demonstrative">D</span>}
      {l.source === 'facebook' && <span className={cn('badge fb', bd('info'))}>Preluat din Facebook</span>}
      {isAuctionLoad(l) && (auctionEnded(l)
        ? <span className={cn('badge auction ended', bd('outline'))} title="Licitația nu mai primește oferte"><Gavel aria-hidden /> Licitație încheiată</span>
        : <span className={cn('badge auction', bd('brand'))} title="Licitație inversă: transportatorii trimit oferte, prețul scade"><Gavel aria-hidden /> Licitație</span>)}
      {contactOnly && <span className={cn('badge contact', bd('neutral'))} title="Fără licitație: contactezi direct expeditorul">Doar contact</span>}
      {l.kind === 'load' && String(l.bidMode).includes('fix') && l.status === 'activ' && <span className={cn('badge book', bd('ok'))}><Zap aria-hidden /> Rezervă acum</span>}
      {!l.demo && l.source !== 'facebook' && !l.readOnly && l.ownerId && l.ownerId === getCurrentUserId() && <span className={cn('badge mine', bd('navy'))}>Al meu</span>}
      {l.status === 'activ' && isExpired(l) && <span className={cn('badge expired', bd('bad'))}>Expirat</span>}
    </span>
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
  const P = ({ children, muted }) => <div className={cn('price font-mono text-[20px] font-semibold leading-none tracking-[-0.02em] tnum', muted && 'nego text-[15px] font-medium text-muted')}>{children}</div>;
  const Sub = ({ children }) => <div className="sub mt-1 text-[12px] text-muted tnum">{children}</div>;
  const wrap = 'pricebox text-right';
  if (l.status !== 'activ') {
    return <div className={wrap}><P>{money(l.finalPrice)}</P><Sub>{perKm(l.finalPrice, km) ? `${perKm(l.finalPrice, km).toFixed(2)} €/km` : ''}</Sub></div>;
  }
  if (contactOnly) {
    return <div className={wrap}><P muted={!l.price}>{priceText(l)}</P>{l.price && km ? <Sub>{perKm(l.price, km).toFixed(2)} €/km</Sub> : null}</div>;
  }
  const isAuction = String(l.bidMode).includes('licitatie');
  return (
    <div className={wrap}>
      {isAuction && (l.bestBid
        ? <><P>{money(l.bestBid)}</P><Sub>cea mai bună · {l.bidCount} {l.bidCount === 1 ? 'ofertă' : 'oferte'}</Sub></>
        : <><P muted>Fără oferte</P><Sub>fii primul</Sub></>)}
      {l.bookNowPrice && String(l.bidMode).includes('fix') ? <div className="booknow mt-1 inline-flex items-center gap-1 font-mono text-[13px] font-medium text-ok tnum"><Zap className="size-3.5" aria-hidden /> {money(l.bookNowPrice)}{km ? ` · ${perKm(l.bookNowPrice, km).toFixed(2)} €/km` : ''}</div> : null}
      {isAuction && l.bidDeadline && <div className="mt-1.5 flex justify-end"><Countdown iso={l.bidDeadline} compact /></div>}
    </div>
  );
}

/** Buton vizibil pe anunțurile cu licitație: deschide pagina licitației (acolo se licitează sau se intră în cont). */
export function AuctionButton({ l, session, onOpen, small = true }) {
  if (!isAuctionLoad(l)) return null;
  const label = auctionActionLabel(l, session);
  const view = label !== 'Licitează';
  return (
    <Button type="button" variant={view ? 'secondary' : 'primary'} size={small ? 'sm' : 'md'}
      className={'btn auction-btn' + (small ? ' small' : '') + (view ? ' auction-view' : ' primary')} data-testid="auction-btn"
      aria-label={label + ': ' + (l.fromCity || '') + ' – ' + (l.toCity || '')}
      onClick={(e) => { e.stopPropagation(); onOpen?.(l); }} onKeyDown={(e) => e.stopPropagation()}>
      <Gavel aria-hidden /> {label}
    </Button>
  );
}

const metaCls = 'inline-flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:text-faint';

export default function ListingCard({ l, onOpen, actions, company, session }) {
  const r = routeParts(l);
  const isLoad = l.kind === 'load';
  return (
    <article className="listing grid cursor-pointer gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-2 hover:bg-surface-2/60 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5" {...openOnClick(() => onOpen?.(l))}>
      <div className="listing-main min-w-0">
        <div className="route flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[16px] font-semibold tracking-[-0.01em]">
          <span className="city inline-flex min-w-0 items-center gap-1.5"><Flag code={r.fromC} /><span className="truncate">{r.from}</span><small className="font-mono text-[11px] font-normal text-muted">{r.fromC}</small></span>
          <ArrowRight className="arrow size-4 shrink-0 text-faint" aria-label="către" />
          <span className="city inline-flex min-w-0 items-center gap-1.5"><Flag code={r.toC} /><span className="truncate">{r.to}</span><small className="font-mono text-[11px] font-normal text-muted">{r.toC}</small></span>
          {isLoad && l.distanceKm ? <span className="km ml-1 rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] font-medium text-fg-2 tnum">{l.distanceKm} km</span> : null}
        </div>
        <div className="meta mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
          <span className={metaCls}><CalendarDays aria-hidden />{isLoad ? (hasVal(l.loadDate) ? `${fmtShort(l.loadDate)}${l.unloadDate ? ' → ' + fmtShort(l.unloadDate) : ''}` : 'nespecificat') : (hasVal(l.availDate) ? `din ${fmtDate(l.availDate)}` : 'nespecificat')}</span>
          <span className={metaCls}><Truck aria-hidden />{vehicleLabels(l)}</span>
          <span className={cn(metaCls, 'font-mono tnum')}><Weight aria-hidden />{hasVal(isLoad ? l.weight : l.capacity) ? `${isLoad ? l.weight : l.capacity} t` : 'nespecificat'}</span>
          {l.pallets ? <span className={metaCls}><Package aria-hidden />{l.pallets} paleți</span> : null}
          {company && <span className={metaCls}><Building2 aria-hidden />{company.name}{company.isTest ? <TestBadge /> : null}</span>}
        </div>
        <div className="badges mt-3 flex flex-wrap items-center gap-1.5 empty:hidden">{isLoad && <StatusChip l={l} />}<Badges l={l} />{company?.isTest && <TestBadge />}{l.myBid && <span className={cn('badge mybid', bd('brand'))}>Oferta ta: {money(l.myBid.status === 'contraoferta' ? l.myBid.counterPrice : l.myBid.price)}{l.myBid.status === 'contraoferta' ? ' (contraofertă)' : ''}</span>}</div>
      </div>
      <div className="listing-side flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 sm:min-w-[170px] sm:flex-col sm:items-end sm:border-0 sm:pt-0">
        {isLoad ? <LoadPrice l={l} /> : null}
        {isAuctionLoad(l) && !actions && <AuctionButton l={l} session={session} onOpen={onOpen} />}
        {actions ? <div className="row-actions flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>{actions}</div> : !isAuctionLoad(l) && <Button size="sm" className="btn small">Detalii</Button>}
      </div>
    </article>
  );
}
