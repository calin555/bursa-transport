import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, Euro, Gavel, HelpCircle, Package, Plus, TrendingUp, Truck, User } from 'lucide-react';
import * as api from '../data/api';
import { biddingOpen } from '../data/api';
import { vehicleLabels, placeLabel } from '../data/constants';
import { isExpired } from '../validation';
import { currentPrice } from './ListingsPage';
import { Countdown, DemoBadge, EmptyState, RouteText, money } from './ui';
import { openOnClick } from '../utils';
import { isGroupage } from '../data/groupage';
import Recommended from './Recommended';
import MarketSwitch from './MarketSwitch';
import { listingRoutes } from '../data/map-routes';
import { Button, Card, CardHeader, EuropeMap, PageHeader, Pill, Stat, StatStrip } from './kit';

const AWARDED = ['atribuit', 'in_tranzit', 'livrat'];

export default function Dashboard({ items, session, go, onOpen, extraOn }) {
  const [myBids, setMyBids] = useState([]);
  useEffect(() => { if (session.canBid) api.listMyBids().then(setMyBids).catch(() => {}); else setMyBids([]); }, [session.canBid, session.companyId, items]);

  const d = useMemo(() => {
    const available = items.filter((l) => !isExpired(l) && (l.kind !== 'load' || l.status === 'activ'));
    const loads = available.filter((l) => l.kind === 'load');
    const trucks = available.filter((l) => l.kind === 'truck');
    const auctions = loads.filter((l) => biddingOpen(l));
    // tariful mediu €/km doar din curse complete (grupajul are alt preț pe km)
    const awarded = items.filter((l) => l.kind === 'load' && AWARDED.includes(l.status) && l.finalPrice > 0 && l.distanceKm > 0 && !isGroupage(l));
    const sumP = awarded.reduce((s, l) => s + Number(l.finalPrice), 0), sumK = awarded.reduce((s, l) => s + Number(l.distanceKm), 0);
    const avgKm = sumK ? sumP / sumK : null;
    const awardedDemo = awarded.filter((l) => l.demo).length;
    const dates = awarded.map((l) => l.createdAt).filter(Boolean);
    const period = dates.length ? [new Date(Math.min(...dates)), new Date(Math.max(...dates))] : null;
    const soon = [...auctions].sort((a, b) => Date.parse(a.bidDeadline) - Date.parse(b.bidDeadline)).slice(0, 6);
    return { available, loads, trucks, auctions, awarded, avgKm, awardedDemo, period, soon, fb: available.filter((l) => l.source === 'facebook').length, demoLoads: loads.filter((l) => l.demo).length, demoTrucks: trucks.filter((l) => l.demo).length, demoAuctions: auctions.filter((l) => l.demo).length };
  }, [items]);

  // Orice firmă poate publica și încărcări, și camioane: indicatorii nu depind de tipul firmei; cei de licitare apar doar pentru cine poate licita.
  const mine = useMemo(() => {
    if (!session.companyId) return null;
    const myLoads = items.filter((l) => l.kind === 'load' && l.shipperId === session.companyId);
    const rows = [
      ['Încărcări active', myLoads.filter((l) => l.status === 'activ').length],
      ['Oferte primite (active)', myLoads.reduce((s, l) => s + (l.status === 'activ' ? l.bidCount || 0 : 0), 0)],
      ['Camioane publicate', items.filter((l) => l.kind === 'truck' && l.carrierId === session.companyId).length],
    ];
    if (session.canBid) {
      const won = items.filter((l) => l.kind === 'load' && l.carrierId === session.companyId);
      rows.push(
        ['Oferte active', myBids.filter((b) => ['activa', 'contraoferta'].includes(b.status)).length],
        ['Contraoferte de răspuns', myBids.filter((b) => b.status === 'contraoferta').length],
        ['Curse câștigate', won.length],
        ['Livrate', won.filter((l) => l.status === 'livrat').length + myLoads.filter((l) => l.status === 'livrat').length],
      );
    } else {
      rows.push(
        ['Atribuite / în tranzit', myLoads.filter((l) => ['atribuit', 'in_tranzit'].includes(l.status)).length],
        ['Livrate', myLoads.filter((l) => l.status === 'livrat').length],
      );
    }
    return rows;
  }, [items, session.canBid, session.companyId, myBids]);

  const name = session.company?.name;
  const fmtD = (x) => x.toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const routes = useMemo(() => listingRoutes(items, 16), [items]);
  const urgentN = d.soon.filter((l) => Date.parse(l.bidDeadline) - api.serverNow() < 3 * 3600e3).length;
  const banner = 'welcome info-alert flex flex-wrap items-center gap-4 rounded-2xl border border-brand/25 bg-brand-soft p-4 sm:p-5';

  return (
    <section className="animate-fade-up max-lg:pb-24">
      <MarketSwitch active="transport" className="mb-5" />
      <PageHeader eyebrow="Centru de comandă" title="Panou operațional"
        sub={`${name ? `${name} · ${session.typeLabel || ''}` : session.loggedIn ? 'Cont fără firmă înregistrată' : 'Vizitator'} · date live din platformă`}
        actions={<>
          {session.companyId && <><Button variant="primary" onClick={() => go('add-load')}><Plus aria-hidden /> Publică marfă</Button><Button variant="primary" onClick={() => go('add-truck')}><Plus aria-hidden /> Publică camion</Button></>}
          {session.canBid && <Button onClick={() => go('loads')}><Gavel aria-hidden /> Licitează</Button>}
          {!session.role && <Button variant="primary" className="welcome-hide-m" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont / Cont nou'}</Button>}
          <Button onClick={() => go('help')}><HelpCircle aria-hidden /> Ajutor</Button>
        </>} />

      <div className="grid gap-4">
        {session.loggedIn && session.companyId && !session.canAct && !session.blocked && (
          <div className={banner} data-testid="explore-first">
            <User className="size-5 shrink-0 text-brand" aria-hidden />
            <div className="min-w-0 flex-1 basis-[220px]">
              <b className="text-[14.5px] font-semibold">{session.commercial === 'pending' ? 'Contul e în verificare.' : 'Contul e creat. Poți explora bursa.'}</b>
              <p className="mt-1 text-[13px] leading-relaxed text-fg-2">Vezi cursele și camioanele libere de acum. Ca să licitezi, să publici sau să contactezi firme, finalizezi verificarea firmei și a reprezentantului (câteva minute, o singură dată).</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => go('loads')}>Vezi cursele</Button>
              <Button variant="primary" onClick={() => go('activation')}>{session.commercial === 'pending' ? 'Vezi stadiul' : 'Verifică firma'}</Button>
            </div>
          </div>
        )}

        {(!session.loggedIn || session.needsCompany) && (
          <div className={banner}>
            <User className="size-5 shrink-0 text-brand" aria-hidden />
            <div className="min-w-0 flex-1 basis-[220px]">
              <b className="text-[14.5px] font-semibold">{!session.loggedIn ? 'Poți vedea bursa fără cont.' : (extraOn ? 'Pentru bursa de transport: înregistrează-ți firma.' : 'Mai ai un pas: înregistrează-ți firma.')}</b>
              <p className="mt-1 text-[13px] leading-relaxed text-fg-2">{!session.loggedIn ? 'Ca să licitezi sau să publici, intră în cont și înregistrează-ți firma (Expeditor sau Transportator).' : 'Alege rolul Expeditor sau Transportator ca să publici sau să licitezi.'}{extraOn && session.loggedIn ? ' Pentru colete pe traseu (CargoExtra) nu ai nevoie de firmă.' : ''}</p>
            </div>
            <Button variant="primary" onClick={() => go(session.loggedIn ? 'account' : 'signup')}>{session.loggedIn ? 'Înregistrează firma' : 'Creează cont gratuit'}</Button>
          </div>
        )}

        <StatStrip>
          <Stat icon={Package} label="Încărcături disponibile" value={d.loads.length} sub={`${d.fb} din Facebook · ${d.demoLoads} demonstrative`} onClick={() => go('loads', 'toate')} />
          <Stat icon={Gavel} label="Licitații active" value={d.auctions.length} tone={urgentN ? 'brand' : 'muted'} sub={`${urgentN} se închid în < 3 h · ${d.demoAuctions} demonstrative`} onClick={() => go('loads', 'licitatii')} />
          <Stat icon={Truck} label="Camioane disponibile" value={d.trucks.length} sub={`${d.demoTrucks} demonstrative`} onClick={() => go('trucks')} />
          <Stat icon={Euro} label="Medie EUR/km (curse atribuite)" value={d.avgKm ? `${d.avgKm.toFixed(2)} €/km` : '—'}
            sub={d.avgKm ? `${d.awarded.length} curse${d.awardedDemo ? `, din care ${d.awardedDemo} demonstrative` : ''} · ${d.period ? `${fmtD(d.period[0])}–${fmtD(d.period[1])}` : ''}` : 'Nicio cursă atribuită încă'} onClick={() => go('loads')} />
        </StatStrip>

        <div className="dash-grid grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="grid min-w-0 gap-4">
            <div className="relative min-h-[300px] overflow-hidden rounded-2xl border border-line bg-[linear-gradient(180deg,var(--surface),var(--bg-2))] sm:min-h-[380px]">
              <EuropeMap routes={routes} box={[-7, 34, 36.5, 58.5]} />
              <div className="absolute left-4 top-4 flex flex-wrap gap-2"><Pill live>Rute din bursă</Pill><Pill className="font-mono">{routes.length} rute</Pill></div>
            </div>

          </div>

          <div className="grid min-w-0 gap-4">
            <Card>
              <CardHeader icon={Clock} title="Licitații live" sub="se închid în curând" action={<button className="link inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-fg hover:underline" onClick={() => go('loads', 'licitatii')}>Toate <ArrowRight className="size-3.5" aria-hidden /></button>} />
              {d.soon.length === 0 ? <EmptyState icon={Gavel} title="Nicio licitație deschisă acum">Licitațiile noi apar aici în timp real.</EmptyState> : (
                <ul className="mini-list divide-y divide-line">
                  {d.soon.map((l) => { const p = currentPrice(l); return (
                    <li key={l.id} className="grid cursor-pointer grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-5 py-3 transition-colors hover:bg-surface-2" {...openOnClick(() => onOpen(l))}>
                      <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                      <b className="text-right font-mono text-[14px] font-semibold tnum">{p.sealed ? 'ascuns' : money(p.v)}</b>
                      <span className="text-[12px] text-muted">{l.distanceKm ? `${l.distanceKm} km · ` : ''}{vehicleLabels(l)} · <span className="tnum">{l.bidCount || 0}</span> oferte {l.demo && <DemoBadge />}</span>
                      <span className="text-right"><Countdown iso={l.bidDeadline} compact /></span>
                    </li>
                  ); })}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader icon={TrendingUp} title="Statisticile mele" />
              {mine ? <div className="stat-rows divide-y divide-line">{mine.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3 px-5 py-2.5 text-[13px]"><span className="text-muted">{k}</span><b className="font-mono text-[15px] font-semibold tnum">{v}</b></div>)}</div>
                : <EmptyState icon={User} title="Fără statistici personale">{session.loggedIn ? 'Înregistrează o firmă ca să vezi ofertele și cursele tale.' : 'Intră în cont ca să vezi ofertele și cursele tale.'}</EmptyState>}
              {mine && <div className="border-t border-line p-3"><Button className="w-full" size="sm" onClick={() => go('mine')}>Vezi cursele mele</Button></div>}
            </Card>
          </div>
        </div>
      </div>
      <Recommended />
    </section>
  );
}
