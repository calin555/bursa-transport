import { useMemo } from 'react';
import { ArrowRight, BadgeCheck, Building2, Gavel, Globe2, Mail, Package, Share2, ShieldCheck, Truck } from 'lucide-react';
import { isExpired } from '../validation';
import { vehicleLabel } from '../data/constants';
import { CONTACT_EMAIL, OPERATOR, mailtoHref, shown } from '../data/site-info';
import { biddingOpen } from '../data/api';
import { Logo, RouteText, timeAgo } from './ui';
import { openOnClick } from '../utils';

// Prima pagină pentru vizitatorii neautentificați (/). Doar date reale: anunțurile demonstrative nu apar,
// iar numerele se afișează doar când sunt > 0 (fără „0 licitații” mari pe ecran).
export function realLoads(items) {
  return (items || [])
    .filter((l) => l.kind === 'load' && !l.demo && l.status === 'activ' && !isExpired(l) && (l.fromCity || l.fromCountry) && (l.toCity || l.toCountry))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export default function Landing({ items, go, onOpen }) {
  const loads = useMemo(() => realLoads(items), [items]);
  const preview = loads.slice(0, 6);
  const auctions = loads.filter((l) => biddingOpen(l)).length;
  const fmtDate = (d) => (d ? d.split('-').reverse().slice(0, 2).join('.') : '');

  return (
    <section className="landing fade-in" data-testid="landing">
      <div className="lp-hero card">
        <Logo variant="wordmark" height={56} className="lp-logo" />
        <h1>Bursa de transport marfă cu licitație inversă</h1>
        <p className="lp-sub">Expeditorii publică gratuit cursele, transportatorii licitează în timp real, iar tu alegi oferta cea mai bună. România și Uniunea Europeană.</p>
        <div className="lp-ctas">
          <button className="btn primary lg" onClick={() => go('signup')} data-testid="lp-signup">Creează cont gratuit</button>
          <button className="btn lg" onClick={() => go('loads')} data-testid="lp-browse">Vezi cursele disponibile <ArrowRight className="ico-sm" aria-hidden /></button>
        </div>
        <p className="small muted lp-login">Ai deja cont? <button className="link small" onClick={() => go('account')}>Intră în cont</button></p>
      </div>

      <div className="lp-two">
        <div className="card lp-aud">
          <div className="card-head"><Package className="ico" aria-hidden /><h2>Pentru expeditori</h2></div>
          <ul className="lp-list">
            <li>Publici cursa gratuit, în două minute.</li>
            <li>Transportatorii licitează invers: prețul doar scade.</li>
            <li>Alegi oferta potrivită: preț, termen și reputația firmei.</li>
          </ul>
          <button className="btn primary wide" onClick={() => go('signup')}>Publică o cursă gratuit</button>
        </div>
        <div className="card lp-aud">
          <div className="card-head"><Truck className="ico" aria-hidden /><h2>Pentru transportatori</h2></div>
          <ul className="lp-list">
            <li>Vezi curse reale, cu rută, greutate și dată de încărcare.</li>
            <li>Licitezi direct, fără intermediari.</li>
            <li>Fără comisioane la lansare.</li>
          </ul>
          <button className="btn wide" onClick={() => go('loads')}>Vezi cursele disponibile</button>
        </div>
      </div>

      <div className="card" data-testid="lp-preview">
        <div className="card-head">
          <Gavel className="ico" aria-hidden /><h2>Curse disponibile acum</h2>
          {loads.length > 0 && <span className="sub">{loads.length} {loads.length === 1 ? 'cursă' : 'curse'}{auctions > 0 ? ` · ${auctions} cu licitație deschisă` : ''}</span>}
          {loads.length > 0 && <span className="right"><button className="link small" onClick={() => go('loads')}>Toate <ArrowRight className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /></button></span>}
        </div>
        {preview.length === 0 ? (
          <div className="lp-empty" data-testid="lp-empty">
            <p>Bursa abia s-a lansat. Fii primul expeditor care publică o cursă și primește oferte de la transportatori.</p>
            <button className="btn primary" onClick={() => go('signup')}>Publică prima cursă gratuit</button>
          </div>
        ) : (
          <ul className="mini-list">
            {preview.map((l) => (
              <li key={l.id} {...openOnClick(() => onOpen(l))}>
                <div className="grow" style={{ display: 'grid', gap: 2 }}>
                  <RouteText from={l.fromCity} fromC={l.fromCountry} to={l.toCity} toC={l.toCountry} />
                  <span className="muted small">
                    {[l.weight ? `${l.weight} t` : '', l.vehicleType ? vehicleLabel(l.vehicleType) : '', l.loadDate ? `încărcare ${fmtDate(l.loadDate)}` : ''].filter(Boolean).join(' · ') || 'detalii în anunț'}
                    {l.source === 'facebook' && <> · <Share2 className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> din grupuri Facebook</>}
                  </span>
                </div>
                <div className="meta-r"><span className="muted small">{timeAgo(l.createdAt)}</span></div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="lp-trust card" data-testid="lp-trust">
        <div><Building2 className="ico-sm" aria-hidden /><span>Operată de <b>{shown(OPERATOR.name)}</b> · CUI {shown(OPERATOR.cui)} · {shown(OPERATOR.address)}</span></div>
        <div><Mail className="ico-sm" aria-hidden /><span>Contact: <a href={mailtoHref(CONTACT_EMAIL, 'CargoBursa') || undefined}>{CONTACT_EMAIL}</a></span></div>
        <div><ShieldCheck className="ico-sm" aria-hidden /><span>Firmele sunt verificate (ANAF/VIES și reprezentantul) înainte să poată licita sau publica.</span></div>
        <div><Globe2 className="ico-sm" aria-hidden /><span>Transport rutier în România și în Uniunea Europeană · prețuri în EUR</span></div>
        <div><BadgeCheck className="ico-sm" aria-hidden /><span>Cont gratuit. Poți vedea cursele fără cont.</span></div>
      </div>
    </section>
  );
}
