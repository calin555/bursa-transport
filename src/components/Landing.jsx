import { useMemo } from 'react';
import { ArrowRight, BadgeCheck, Building2, Gavel, Globe2, Mail, Package, Share2, ShieldCheck, Truck } from 'lucide-react';
import { realLoads } from '../data/landing';
import { isAuctionLoad } from '../data/auction-ui';
import { vehicleLabels, placeLabel } from '../data/constants';
import { CONTACT_EMAIL, OPERATOR, mailtoHref, shown } from '../data/site-info';
import { biddingOpen } from '../data/api';
import { listingRoutes } from '../data/map-routes';
import { Countdown, DemoBadge, RouteText, money, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { Badge, Button, Card, Eyebrow, EuropeMap, Pill, Reveal, cn } from './kit';
import Recommended from './Recommended';

// Prima pagină pentru vizitatorii neautentificați (/). Doar date reale (vezi realLoads în data/landing.js);
// numerele se afișează doar când sunt > 0 (fără „0 licitații” mari pe ecran). Exemplele demonstrative sunt marcate „D”.
export default function Landing({ items, go, onOpen }) {
  const loads = useMemo(() => realLoads(items), [items]);
  // cursele reale întâi, apoi exemplele demonstrative (doar pentru vizitatori; vezi withVisitorDemo în App)
  const demos = useMemo(() => (items || []).filter((l) => l.kind === 'load' && l.visitorDemo), [items]);
  const preview = [...loads, ...demos].slice(0, 8);
  const auctions = loads.filter((l) => biddingOpen(l)).length;
  const trucks = (items || []).filter((l) => l.kind === 'truck' && !l.demo && !l.visitorDemo).length;
  const fmtDate = (d) => (d ? d.split('-').reverse().slice(0, 2).join('.') : '');
  const ticker = [...loads, ...demos].filter((l) => l.fromCity && l.toCity).slice(0, 3);
  // rutele de pe hartă: cursele afișate (reale și exemple), cu coordonate cunoscute
  const routes = useMemo(() => listingRoutes(items, 16), [items]);
  const stats = [
    [loads.length, loads.length === 1 ? 'Cursă publicată' : 'Curse publicate', 'încărcături reale în bursă'],
    [auctions, auctions === 1 ? 'Licitație deschisă' : 'Licitații deschise', 'cu cronometru, preț descrescător'],
    [trucks, trucks === 1 ? 'Camion liber' : 'Camioane libere', 'disponibile pe rute RO / UE'],
  ].filter(([n]) => n > 0);

  return (
    <div className="landing" data-testid="landing">
      {/* ---------- HERO ---------- */}
      <section className="lp-hero relative overflow-hidden">
        <div className="pointer-events-none absolute -right-48 -top-56 size-[900px] rounded-full bg-[radial-gradient(closest-side,rgb(249_115_22/.18),transparent)]" aria-hidden />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-10 px-5 pb-12 pt-10 sm:px-8 lg:grid-cols-[1fr_1.08fr] lg:pb-16 lg:pt-16">
          <div>
            <Reveal><Pill live data-testid="lp-offer" className="lp-offer">Ofertă de lansare · 12 luni gratuit pentru primii înscriși</Pill></Reveal>
            <Reveal delay={0.05}>
              <h1 className="mt-6 font-display text-[44px] font-semibold leading-[.98] tracking-[-0.045em] sm:text-[64px] xl:text-[76px]">
                Marfa ta găsește camionul <span className="text-orange">în minute</span>, nu în zile.
              </h1>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="lp-sub mt-6 max-w-[540px] text-[17px] leading-relaxed text-fg-2">Bursa de transport marfă cu licitație inversă. Expeditorii publică gratuit cursele, transportatorii licitează în timp real, iar tu alegi oferta cea mai bună. România și Uniunea Europeană.</p>
            </Reveal>
            <Reveal delay={0.15} className="mt-8 flex flex-wrap gap-3">
              <Button variant="primary" size="lg" onClick={() => go('signup')} data-testid="lp-signup">Creează cont gratuit<ArrowRight /></Button>
              <Button size="lg" onClick={() => go('loads')} data-testid="lp-browse"><Truck />Vezi cursele disponibile</Button>
            </Reveal>
            <Reveal delay={0.2}>
              <p className="lp-offer-sub mt-6 max-w-[540px] text-[13.5px] leading-relaxed text-muted" data-testid="lp-offer-sub"><b className="font-semibold text-fg-2">12 luni gratuit pentru primii înscriși:</b> expeditori și transportatori publică mărfuri și camioane libere și licitează fără abonament timp de 12 luni. Fără card bancar.</p>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4" aria-hidden />Firme verificate ANAF / VIES</span>
                <span className="inline-flex items-center gap-1.5"><Gavel className="size-4" aria-hidden />Licitații cu cronometru</span>
                <span className="lp-login">Ai deja cont? <button className="font-semibold text-brand-fg hover:underline" onClick={() => go('account')}>Intră în cont</button></span>
              </div>
            </Reveal>
          </div>

          <Reveal delay={0.1} y={24}>
            <div className="relative overflow-hidden rounded-[22px] border border-line bg-[linear-gradient(180deg,var(--surface),var(--bg-2))]">
              {/* pe telefon harta se aliniază la dreapta (România și Europa Centrală), iar lista de curse stă sub ea */}
              <div className="relative h-[320px] sm:h-[520px]">
                <EuropeMap routes={routes} box={[-7, 34, 36.5, 58.5]} align="xMaxYMid" />
                <div className="absolute left-4 top-4 flex gap-2"><Pill live>Rute din bursă</Pill><Pill className="font-mono max-sm:hidden">EUR · km</Pill></div>
              </div>
              {ticker.length > 0 && (
                <div className="m-3 mt-0 rounded-2xl border border-line-2 bg-surface/85 p-1.5 backdrop-blur-xl sm:absolute sm:bottom-3 sm:right-3 sm:m-0 sm:w-[320px]">
                  {ticker.map((l, i) => (
                    <button key={l.id} {...openOnClick(() => onOpen(l))} className={cn('grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2', i > 0 && 'border-t border-line')}>
                      <b className="truncate text-[13px] font-semibold">{l.fromCity || 'nespecificat'} → {l.toCity || 'nespecificat'}{l.demo && <> <DemoBadge /></>}</b>
                      <span className="text-right font-mono text-[13px] tnum">{l.bestBid ? money(l.bestBid) : '—'}</span>
                      <small className="truncate text-[11.5px] text-muted">{[l.vehicleType ? vehicleLabels(l) : '', l.weight ? `${l.weight} t` : '', l.distanceKm ? `${l.distanceKm} km` : ''].filter(Boolean).join(' · ') || 'detalii în anunț'}</small>
                      <span className="text-right">{l.bidDeadline ? <Countdown iso={l.bidDeadline} compact /> : <span className="text-[11.5px] text-muted">{l.demo ? 'exemplu' : timeAgo(l.createdAt)}</span>}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1400px] gap-16 px-5 pb-16 sm:px-8">
        {/* ---------- cifre reale (doar cele > 0) ---------- */}
        {stats.length > 0 && (
          <Reveal className={cn('grid divide-line overflow-hidden rounded-2xl border border-line bg-surface max-sm:divide-y sm:divide-x', { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' }[stats.length])}>
            {stats.map(([n, l, d]) => (
              <div key={l} className="px-6 py-5"><div className="font-mono text-[34px] leading-none tracking-[-0.03em] tnum">{n}</div><div className="mt-2 text-[13.5px] text-fg-2">{l}</div><div className="mt-1 text-[12px] text-ok">{d}</div></div>
            ))}
          </Reveal>
        )}

        {/* ---------- cum funcționează (editorial, asimetric) ---------- */}
        <section className="grid items-end gap-10 lg:grid-cols-[1fr_1.35fr]">
          <Reveal>
            <Eyebrow>01 — Cum funcționează</Eyebrow>
            <h2 className="mt-3 font-display text-[34px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[46px]">Trei pași. Un preț corect. Zero apeluri pierdute.</h2>
          </Reveal>
          <div className="grid border-t border-line-2 sm:grid-cols-3">
            {[['Publici', 'Cursa, în două minute', 'Rută, greutate, tip de camion. Identitatea ta rămâne ascunsă până la atribuire.'],
              ['Licitezi', 'Oferte în timp real', 'Transportatorii verificați licitează invers: prețul doar scade. Vezi €/km și reputația.'],
              ['Atribui', 'Contact după acceptare', 'Datele de contact apar după ce accepți oferta. Mesagerie integrată.']].map(([k, t, d], i) => (
              <Reveal key={k} delay={i * 0.08} className="pr-5 pt-5">
                <Eyebrow>{k}</Eyebrow><b className="mt-2.5 block font-display text-[17px] font-semibold">{t}</b><p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{d}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------- audiențe ---------- */}
        <section className="lp-two grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <Reveal className="lp-aud relative overflow-hidden rounded-[22px] bg-midnight p-7 text-white sm:p-9">
            <div className="pointer-events-none absolute -bottom-32 -right-24 size-96 rounded-full bg-[radial-gradient(closest-side,rgb(249_115_22/.28),transparent)]" aria-hidden />
            <Package className="size-6 text-orange" aria-hidden />
            <h2 className="mt-4 font-display text-[28px] font-semibold tracking-[-0.03em] text-white">Pentru expeditori</h2>
            <ul className="lp-list mt-4 grid gap-2.5 text-[14.5px] text-white/75">
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />Publici cursa gratuit, în două minute – 12 luni gratuit pentru primii înscriși.</li>
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />Transportatorii licitează invers: prețul doar scade.</li>
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />Alegi oferta potrivită: preț, termen și reputația firmei.</li>
            </ul>
            <Button variant="primary" size="lg" className="relative mt-7" onClick={() => go('signup')}>Publică o cursă gratuit<ArrowRight /></Button>
          </Reveal>
          <Reveal delay={0.08} className="lp-aud rounded-[22px] border border-line bg-surface p-7 sm:p-9">
            <Truck className="size-6 text-emerald" aria-hidden />
            <h2 className="mt-4 font-display text-[28px] font-semibold tracking-[-0.03em]">Pentru transportatori</h2>
            <ul className="lp-list mt-4 grid gap-2.5 text-[14.5px] text-fg-2">
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />Vezi curse reale, cu rută, greutate și dată de încărcare.</li>
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />Licitezi direct, fără intermediari.</li>
              <li className="flex gap-2.5"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />12 luni gratuit pentru primii înscriși, fără comision.</li>
            </ul>
            <Button size="lg" className="mt-7" onClick={() => go('loads')}>Vezi cursele disponibile<ArrowRight /></Button>
          </Reveal>
        </section>

        {/* ---------- curse acum ---------- */}
        <Reveal>
          <Card data-testid="lp-preview" className="overflow-hidden">
            <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div className="flex-1">
                <Eyebrow>02 — Bursa, live</Eyebrow>
                <h2 className="mt-1.5 font-display text-[22px] font-semibold">Curse disponibile acum</h2>
                {loads.length > 0 && <p className="mt-0.5 text-[13px] text-muted">{loads.length} {loads.length === 1 ? 'cursă' : 'curse'}{auctions > 0 ? ` · ${auctions} cu licitație deschisă` : ''}</p>}
              </div>
              {loads.length > 0 && <Button variant="ghost" size="sm" onClick={() => go('loads')}>Toate<ArrowRight /></Button>}
            </div>
            {demos.length > 0 && (
              <p className="lp-demo-note flex items-center gap-2 border-b border-line bg-surface-2 px-5 py-2.5 text-[12.5px] text-muted sm:px-6" data-testid="lp-demo-note"><DemoBadge /> Cursele marcate astfel sunt exemple, ca să vezi cum arată o cursă pe CargoBursa. Cursele reale apar primele.</p>
            )}
            {preview.length === 0 ? (
              <div className="lp-empty flex flex-col items-start gap-4 p-6" data-testid="lp-empty">
                <p className="text-fg-2">Bursa abia s-a lansat. Fii primul expeditor care publică o cursă și primește oferte de la transportatori.</p>
                <Button variant="primary" onClick={() => go('signup')}>Publică prima cursă gratuit</Button>
              </div>
            ) : (
              <ul className="mini-list divide-y divide-line">
                {preview.map((l) => (
                  <li key={l.id} {...openOnClick(() => onOpen(l))} className="flex cursor-pointer items-center gap-4 px-5 py-3.5 transition-colors hover:bg-surface-2 sm:px-6">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
                        {[l.weight ? `${l.weight} t` : '', l.vehicleType ? vehicleLabels(l) : '', l.loadDate ? `încărcare ${fmtDate(l.loadDate)}` : ''].filter(Boolean).join(' · ') || 'detalii în anunț'}
                        {l.source === 'facebook' && <span className="inline-flex items-center gap-1"><Share2 className="size-3.5" aria-hidden /> din grupuri Facebook</span>}
                        {isAuctionLoad(l) && <Badge tone="brand" size="sm" className="badge auction"><Gavel aria-hidden /> Licitație</Badge>} {l.demo && <DemoBadge />}
                      </span>
                    </div>
                    <span className="shrink-0 text-[12px] text-muted">{l.demo ? 'exemplu' : timeAgo(l.createdAt)}</span>
                    <ArrowRight className="size-4 shrink-0 text-faint max-sm:hidden" aria-hidden />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Reveal>

        <Reveal className="lp-trust grid gap-x-8 gap-y-3 rounded-2xl border border-line bg-surface-2 p-6 text-[13px] text-fg-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="lp-trust">
          {[[Building2, <>Operată de <b className="font-semibold">{shown(OPERATOR.name)}</b> · CUI {shown(OPERATOR.cui)} · {shown(OPERATOR.address)}</>],
            [Mail, <>Contact: <a className="font-medium text-brand-fg hover:underline" href={mailtoHref(CONTACT_EMAIL, 'CargoBursa') || undefined}>{CONTACT_EMAIL}</a></>],
            [ShieldCheck, 'Firmele sunt verificate (ANAF/VIES și reprezentantul) înainte să poată licita sau publica.'],
            [Globe2, 'Transport rutier în România și în Uniunea Europeană · prețuri în EUR'],
            [BadgeCheck, '12 luni gratuit pentru primii înscriși, fără card bancar. Poți vedea cursele fără cont.']].map(([I, t], i) => (
            <div key={i} className="flex gap-2.5"><I className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden /><span>{t}</span></div>
          ))}
        </Reveal>

        <Reveal><Recommended /></Reveal>

        {/* ---------- CTA final ---------- */}
        <Reveal className="relative overflow-hidden rounded-[22px] bg-navy px-7 py-12 text-center text-white sm:px-12">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_120%,rgb(249_115_22/.35),transparent)]" aria-hidden />
          <h2 className="relative mx-auto max-w-2xl font-display text-[30px] font-semibold leading-tight tracking-[-0.03em] text-white sm:text-[40px]">Începe gratuit. Prima cursă e la două minute distanță.</h2>
          <div className="relative mt-7 flex flex-wrap justify-center gap-3">
            <Button variant="primary" size="lg" onClick={() => go('signup')}>Creează cont gratuit<ArrowRight /></Button>
            <Button size="lg" className="border-white/20 bg-white/5 text-white hover:bg-white/10" onClick={() => go('loads')}>Vezi cursele</Button>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
