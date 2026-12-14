import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Clock, Euro, Gavel, HelpCircle, Inbox, Package, Plus, Sparkles, TrendingUp, Truck, User, Share2 } from 'lucide-react';
import * as api from '../data/api';
import { biddingOpen, canBookNow } from '../data/api';
import { vehicleLabels, vehicleTypesOf, placeLabel } from '../data/constants';
import { isExpired } from '../validation';
import { currentPrice } from './ListingsPage';
import { Countdown, DemoBadge, EmptyState, RouteText, money, timeAgo } from './ui';
import { openOnClick } from '../utils';
import { isGroupage } from '../data/groupage';

const AWARDED = ['atribuit', 'in_tranzit', 'livrat'];

function Kpi({ icon: I, label, value, unit, sub, onClick }) {
  return (
    <button className="kpi" onClick={onClick}>
      <span className="kpi-label"><I className="ico-sm" aria-hidden />{label}</span>
      <span className="kpi-value">{value}{unit && <small>{unit}</small>}</span>
      <span className="kpi-sub">{sub}</span>
    </button>
  );
}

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
    // recomandări: transportator cu camioane → potrivire tip vehicul + țara de încărcare a camionului;
    // altfel: licitații deschise cu cele mai puține oferte (șanse mai mari), apoi după termen
    const myTrucks = items.filter((l) => l.kind === 'truck' && session.companyId && l.carrierId === session.companyId);
    let recBasis = 'licitații deschise cu cele mai puține oferte';
    let rec;
    if (session.canBid && myTrucks.length) {
      const vt = new Set(myTrucks.flatMap((t) => vehicleTypesOf(t))), cs = new Set(myTrucks.map((t) => t.locCountry));
      const vMatch = (l) => vehicleTypesOf(l).some((x) => vt.has(x));
      rec = loads.filter((l) => (biddingOpen(l) || canBookNow(l)) && (vMatch(l) || cs.has(l.fromCountry)))
        .sort((a, b) => (vMatch(b) + cs.has(b.fromCountry)) - (vMatch(a) + cs.has(a.fromCountry)));
      recBasis = 'potrivite cu tipul și locația camioanelor tale';
    } else {
      rec = [...auctions].sort((a, b) => (a.bidCount || 0) - (b.bidCount || 0) || Date.parse(a.bidDeadline) - Date.parse(b.bidDeadline));
    }
    const recent = [...items].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
    return { available, loads, trucks, auctions, awarded, avgKm, awardedDemo, period, soon, rec: rec.slice(0, 5), recBasis, recent, fb: available.filter((l) => l.source === 'facebook').length, demoLoads: loads.filter((l) => l.demo).length, demoTrucks: trucks.filter((l) => l.demo).length, demoAuctions: auctions.filter((l) => l.demo).length };
  }, [items, session.canBid, session.companyId]);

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

  return (
    <section className="fade-in">
      <div className="page-head">
        <div>
          <h1>Panou operațional</h1>
          <p className="muted small">{name ? `${name} · ${session.typeLabel || ''}` : session.loggedIn ? 'Cont fără firmă înregistrată' : 'Vizitator'} · date live din platformă</p>
        </div>
        <div className="head-btns">
          {session.companyId && <><button className="btn primary" onClick={() => go('add-load')}><Plus className="ico-sm" aria-hidden /> Publică marfă</button><button className="btn primary" onClick={() => go('add-truck')}><Plus className="ico-sm" aria-hidden /> Publică camion</button></>}
          {session.canBid && <button className="btn" onClick={() => go('loads')}><Gavel className="ico-sm" aria-hidden /> Licitează</button>}
          {!session.role && <button className="btn primary welcome-hide-m" onClick={() => go('account')}>{session.loggedIn ? 'Înregistrează firma' : 'Intră în cont / Cont nou'}</button>}
          <button className="btn" onClick={() => go('help')}><HelpCircle className="ico-sm" aria-hidden /> Ajutor</button>
        </div>
      </div>

      {session.loggedIn && session.companyId && !session.canAct && !session.blocked && (
        <div className="card welcome info-alert" data-testid="explore-first">
          <User className="ico" aria-hidden />
          <div className="grow">
            <b>{session.commercial === 'pending' ? 'Contul e în verificare.' : 'Contul e creat. Poți explora bursa.'}</b>
            <p>Vezi cursele și camioanele libere de acum. Ca să licitezi, să publici sau să contactezi firme, finalizezi verificarea firmei și a reprezentantului (câteva minute, o singură dată).</p>
          </div>
          <div className="head-btns">
            <button className="btn" onClick={() => go('loads')}>Vezi cursele</button>
            <button className="btn primary" onClick={() => go('activation')}>{session.commercial === 'pending' ? 'Vezi stadiul' : 'Verifică firma'}</button>
          </div>
        </div>
      )}

      {(!session.loggedIn || session.needsCompany) && (
        <div className="card welcome info-alert" style={{ background: 'var(--primary-soft)' }}>
          <User className="ico" aria-hidden />
          <div className="grow">
            <b>{!session.loggedIn ? 'Poți vedea bursa fără cont.' : (extraOn ? 'Pentru bursa de transport: înregistrează-ți firma.' : 'Mai ai un pas: înregistrează-ți firma.')}</b>
            <p>{!session.loggedIn ? 'Ca să licitezi sau să publici, intră în cont și înregistrează-ți firma (Expeditor sau Transportator).' : 'Alege rolul Expeditor sau Transportator ca să publici sau să licitezi.'}{extraOn && session.loggedIn ? ' Pentru colete pe traseu (CargoExtra) nu ai nevoie de firmă.' : ''}</p>
          </div>
          <button className="btn primary" onClick={() => go(session.loggedIn ? 'account' : 'signup')}>{session.loggedIn ? 'Înregistrează firma' : 'Creează cont gratuit'}</button>
        </div>
      )}

      <div className="kpis">
        <Kpi icon={Package} label="Încărcături disponibile" value={d.loads.length} sub={`${d.fb} din Facebook · ${d.demoLoads} demonstrative`} onClick={() => go('loads')} />
        <Kpi icon={Gavel} label="Licitații active" value={d.auctions.length} sub={`${d.soon.filter((l) => Date.parse(l.bidDeadline) - api.serverNow() < 3 * 3600e3).length} se închid în < 3 h · ${d.demoAuctions} demonstrative`} onClick={() => go('loads')} />
        <Kpi icon={Truck} label="Camioane disponibile" value={d.trucks.length} sub={`${d.demoTrucks} demonstrative`} onClick={() => go('trucks')} />
        <Kpi icon={Euro} label="Medie EUR/km (curse atribuite)" value={d.avgKm ? d.avgKm.toFixed(2) : '—'} unit={d.avgKm ? '€/km' : ''}
          sub={d.avgKm ? `${d.awarded.length} curse${d.awardedDemo ? `, din care ${d.awardedDemo} demonstrative` : ''} · ${d.period ? `${fmtD(d.period[0])}–${fmtD(d.period[1])}` : ''}` : 'Nicio cursă atribuită încă'} onClick={() => go('loads')} />
      </div>

      <div className="dash-grid">
        <div>
          <div className="card">
            <div className="card-head"><Clock className="ico" aria-hidden /><h2>Licitații care expiră curând</h2><span className="right"><button className="link small" onClick={() => go('loads')}>Toate <ArrowRight className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /></button></span></div>
            {d.soon.length === 0 ? <EmptyState icon={Gavel} title="Nicio licitație deschisă acum">Licitațiile noi apar aici în timp real.</EmptyState> : (
              <ul className="mini-list">
                {d.soon.map((l) => { const p = currentPrice(l); return (
                  <li key={l.id} {...openOnClick(() => onOpen(l))}>
                    <div className="grow" style={{ display: 'grid', gap: 2 }}>
                      <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                      <span className="muted small">{l.distanceKm ? `${l.distanceKm} km · ` : ''}{vehicleLabels(l)} · {l.bidCount || 0} oferte {l.demo && <DemoBadge />}</span>
                    </div>
                    <div className="meta-r"><b>{p.sealed ? 'ascuns' : money(p.v)}</b><Countdown iso={l.bidDeadline} compact /></div>
                  </li>
                ); })}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="card-head"><Sparkles className="ico" aria-hidden /><h2>Încărcături recomandate</h2><span className="sub">{d.recBasis}</span></div>
            {d.rec.length === 0 ? <EmptyState icon={Sparkles} title="Nicio recomandare acum">{session.canBid ? 'Publică un camion liber ca să primești potriviri după tip și locație.' : 'Nu există licitații deschise.'}</EmptyState> : (
              <ul className="mini-list">
                {d.rec.map((l) => { const p = currentPrice(l); return (
                  <li key={l.id} {...openOnClick(() => onOpen(l))}>
                    <div className="grow" style={{ display: 'grid', gap: 2 }}>
                      <RouteText from={placeLabel(l.fromCity, l.fromPostalCode)} fromC={l.fromCountry} to={placeLabel(l.toCity, l.toPostalCode)} toC={l.toCountry} />
                      <span className="muted small">{l.weight ? `${l.weight} t · ` : ''}{vehicleLabels(l)} · încărcare {l.loadDate ? l.loadDate.split('-').reverse().slice(0, 2).join('.') : '—'} {l.demo && <DemoBadge />}</span>
                    </div>
                    <div className="meta-r"><b>{p.sealed ? 'ascuns' : money(p.v)}</b><span className="muted">{p.v && l.distanceKm ? `${(p.v / l.distanceKm).toFixed(2)} €/km` : p.label}</span></div>
                  </li>
                ); })}
              </ul>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <div className="card-head"><TrendingUp className="ico" aria-hidden /><h2>Statisticile mele</h2></div>
            {mine ? <div className="stat-rows">{mine.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
              : <EmptyState icon={User} title="Fără statistici personale">{session.loggedIn ? 'Înregistrează o firmă ca să vezi ofertele și cursele tale.' : 'Intră în cont ca să vezi ofertele și cursele tale.'}</EmptyState>}
            {mine && <button className="btn small wide" style={{ marginTop: 10 }} onClick={() => go('mine')}>Vezi cursele mele</button>}
          </div>

          <div className="card">
            <div className="card-head"><Activity className="ico" aria-hidden /><h2>Activitate recentă</h2><span className="sub">anunțuri noi</span></div>
            {d.recent.length === 0 ? <EmptyState icon={Inbox} title="Nicio activitate" /> : (
              <ul className="activity">
                {d.recent.map((l) => (
                  <li key={l.id} {...openOnClick(() => onOpen(l))} style={{ cursor: 'pointer' }}>
                    <span className="dot">{l.source === 'facebook' ? <Share2 className="ico-sm" aria-hidden /> : l.kind === 'load' ? <Package className="ico-sm" aria-hidden /> : <Truck className="ico-sm" aria-hidden />}</span>
                    <div className="grow">
                      <div>{l.kind === 'load' ? 'Încărcare' : 'Camion liber'} {l.kind === 'load' ? `${placeLabel(l.fromCity, l.fromPostalCode) || '?'} → ${placeLabel(l.toCity, l.toPostalCode) || l.toCountry || '?'}` : `${placeLabel(l.locCity, l.locPostalCode) || '?'} → ${placeLabel(l.destCity, l.destPostalCode) || 'oriunde'}`}</div>
                      <div className="muted small">{timeAgo(l.createdAt)}{l.source === 'facebook' ? ' · Facebook' : ''}{l.demo ? ' · demonstrativ' : ''}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
