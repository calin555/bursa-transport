// CargoExtra – detaliul unui traseu. Șoferul: coletele compatibile (scor, abatere, profit), combinația optimă, oferte.
// Clientul: informații despre traseu și cererea de transport pentru unul din coletele lui.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Star, Truck } from 'lucide-react';
import * as api from '../../data/api';
import { EmptyState, money } from '../ui';
import { ProfileLink, ScoreChip, fmtDT, nav, parcelLabel, routeLabel } from './bits';
import { categoryLabel, extraVehicleLabel, handoverCombo, routeStatusLabel, weeklyOccurrences } from '../../data/extra/constants';
import { bestCombination, evaluateMatch, matchParcels, routeSummaryText } from '../../data/extra/matching';
import { reservationsOf } from '../../data/extra/rows';

const ExtraMap = lazy(() => import('./ExtraMap'));

export default function ExtraRoute({ id, routes, parcels, act, session, cfg, say, reload }) {
  const own = (act?.routes || []).find((r) => r.id === id);
  const pub = routes.find((r) => r.id === id);
  const route = own ? { ...pub, ...own } : pub;
  const mine = !!own;
  const [rating, setRating] = useState(null);
  useEffect(() => { if (route?.driverUser) api.extraUserRating(route.driverUser).then(setRating).catch(() => {}); }, [route?.driverUser]);
  if (!route) return <div className="card narrow"><EmptyState icon={Truck} title="Traseul nu mai este disponibil" action={<button className="btn" onClick={() => nav('')}>Înapoi la CargoExtra</button>} /></div>;

  return (
    <>
      <section className="card">
        <div className="card-head"><h2>{routeLabel(route)}</h2><span className="right">{mine && <span className="chip">{routeStatusLabel(route.status)}</span>}</span></div>
        <div className="stat-rows">
          <div><span>Plecare</span><b>{fmtDT(route.departAt)}</b></div>
          <div><span>Sosire estimată</span><b>{fmtDT(route.arriveAt)}</b></div>
          <div><span>Vehicul</span><b>{extraVehicleLabel(route.vehicleType)}{route.spaceNote ? ` · ${route.spaceNote}` : ''}</b></div>
          <div><span>Capacitate</span><b>{Math.round(route.maxWeightKg)} kg · {Math.round(route.maxVolumeL)} l{route.freeWeightKg != null ? ` (liber: ${Math.round(route.freeWeightKg)} kg)` : ''}</b></div>
          <div><span>Dimensiuni max.</span><b>{route.maxLengthCm}×{route.maxWidthCm}×{route.maxHeightCm} cm</b></div>
          <div><span>Abatere max.</span><b>{route.maxDetourKm} km</b></div>
          <div><span>Predare</span><b>{[route.pickupAtAddress && 'preia de la adresă', route.deliveryAtAddress && 'livrează la adresă', route.meetAtParking && 'întâlnire în parcări/benzinării'].filter(Boolean).join(', ') || 'nespecificat'}</b></div>
          <div><span>Tarif minim</span><b>{+route.minPriceEur > 0 ? money(route.minPriceEur) : 'negociabil'}</b></div>
          <div><span>Șofer</span><b>{session.loggedIn && route.driverUser && route.driverName ? <ProfileLink userId={route.driverUser} name={route.driverName} /> : (route.driverName || 'nespecificat')}{route.driverVerified ? ' · verificat' : ''}{(rating?.count || route.ratingCount) ? <> · <Star className="ico-sm" aria-hidden /> {Number(rating?.avg ?? route.ratingAvg).toFixed(1)} ({rating?.count ?? route.ratingCount})</> : ''}</b></div>
          <div><span>Distanță</span><b>~{Math.round(route.routeKm || 0)} km{route.routeSource !== 'osrm' ? ' (estimat)' : ''}</b></div>
        </div>
        <p className="hint">Categorii acceptate: {(route.acceptedCategories || []).map(categoryLabel).join(', ') || 'nespecificat'}. Poziția exactă a șoferului nu este publică.</p>
        {mine && <OwnerControls route={route} say={say} reload={reload} />}
      </section>
      {mine ? <DriverMatches route={route} parcels={parcels} act={act} cfg={cfg} say={say} reload={reload} session={session} />
        : <ClientRequest route={route} act={act} cfg={cfg} say={say} reload={reload} session={session} />}
    </>
  );
}

function OwnerControls({ route, say, reload }) {
  const [busy, setBusy] = useState(false);
  const act = (fn, ok) => async () => { setBusy(true); try { await fn(); say(ok, 'ok'); await reload(); } catch (e) { say(e.message, 'err'); } setBusy(false); };
  const next = weeklyOccurrences(route.departAt, route.arriveAt, 1)[0];
  return (
    <div className="row wrap cx-actions">
      {route.status === 'activ' && <button className="btn small" disabled={busy} onClick={act(() => api.extraUpdateRouteStatus(route.id, 'plin'), 'Traseul e marcat plin')}>Marchează plin</button>}
      {route.status === 'plin' && <button className="btn small" disabled={busy} onClick={act(() => api.extraUpdateRouteStatus(route.id, 'activ'), 'Traseul e din nou activ')}>Am din nou spațiu</button>}
      {['activ', 'plin'].includes(route.status) && <button className="btn small" disabled={busy} onClick={act(() => api.extraUpdateRouteStatus(route.id, 'finalizat'), 'Cursă finalizată')}>Cursă finalizată</button>}
      {['activ', 'plin'].includes(route.status) && <button className="btn small danger" disabled={busy} onClick={act(() => api.extraUpdateRouteStatus(route.id, 'anulat'), 'Traseu anulat')}>Anulează traseul</button>}
      <button className="btn small" disabled={busy} onClick={act(() => api.extraSetRouteFavorite(route.id, !route.favorite), route.favorite ? 'Scos de la favorite' : 'Salvat la favorite')}>{route.favorite ? '★ Favorit' : '☆ Salvează ca favorit'}</button>
      {next && <button className="btn small" disabled={busy} onClick={act(async () => { const r = await api.extraRepublishRoute(route.id, next.departAt, next.arriveAt); nav('traseu/' + r.id); }, 'Traseu republicat pentru săptămâna viitoare')}>Republică peste o săptămână ({fmtDT(next.departAt)})</button>}
    </div>
  );
}

function DriverMatches({ route, parcels, act, cfg, say, reload, session }) {
  const reservations = useMemo(() => reservationsOf(act?.orders, route.id), [act, route.id]);
  const myOffers = useMemo(() => new Map((act?.offers || []).filter((o) => ['activa', 'contraoferta'].includes(o.status)).map((o) => [o.parcelId, o])), [act]);
  const r = useMemo(() => ({ ...route, reservations }), [route, reservations]);
  const opts = { commission: api.extraCommission(cfg), isCompany: !!session.companyId, tariffs: cfg?.tariffs || undefined };
  const all = useMemo(() => matchParcels(r, parcels.filter((p) => p.senderUser !== session.uid), opts), [r, parcels, session.uid]); // eslint-disable-line
  const ok = all.filter((x) => x.m.compatible);
  const combo = useMemo(() => bestCombination(r, ok), [r, ok]);
  const inCombo = new Set(combo.picked.map((x) => x.parcel.id));
  const [showBad, setShowBad] = useState(false);
  const mapParcels = useMemo(() => all.slice(0, 120).map(({ parcel: p, m }) => ({ id: p.id, from: [+p.fromLat, +p.fromLon], to: [+p.toLat, +p.toLon], label: parcelLabel(p), compatible: m.compatible })), [all]);
  const mapRoutes = useMemo(() => [{ id: route.id, path: route.path, label: routeLabel(route), highlight: true, estimated: route.routeSource !== 'osrm' }], [route]);

  return (
    <section className="card">
      <h2>Colete compatibile pe traseu</h2>
      <div className="alert info-alert">{routeSummaryText(`${route.fromCity}–${route.toCity}`, combo)}{combo.picked.length > 0 && ` Net estimat după comision și costuri: ${money(combo.profit)}.`}</div>
      <Suspense fallback={<div className="map" />}><ExtraMap routes={mapRoutes} parcels={mapParcels} onSelect={(k, id) => k === 'parcel' && nav('colet/' + id)} /></Suspense>
      <p className="hint">Verde = compatibil, gri = incompatibil. Calculele sunt estimări (abatere dus-întors, 60 km/h, 15 min/oprire); serverul reverifică ordinea, abaterea și capacitatea pe fiecare segment la acceptare.</p>
      {ok.length === 0 ? <EmptyState icon={Truck} title="Momentan nu sunt colete compatibile">Te anunțăm când apare un colet nou pe traseul tău.</EmptyState> : (
        <ul className="cx-list">
          {ok.map(({ parcel: p, m }) => <MatchRow key={p.id} p={p} m={m} route={route} offer={myOffers.get(p.id)} best={inCombo.has(p.id)} say={say} reload={reload} />)}
        </ul>
      )}
      {all.length > ok.length && <button className="btn small ghost" onClick={() => setShowBad((v) => !v)}>{showBad ? 'Ascunde' : 'Arată'} coletele incompatibile ({all.length - ok.length})</button>}
      {showBad && <ul className="cx-list muted">{all.filter((x) => !x.m.compatible).slice(0, 30).map(({ parcel: p, m }) => <li key={p.id} className="cx-item static"><span className="cx-item-main"><b>{parcelLabel(p)}</b><span className="small">{m.reasons.join(' ')}</span></span></li>)}</ul>}
    </section>
  );
}

function MatchRow({ p, m, route, offer, best, say, reload }) {
  const [price, setPrice] = useState(String(Math.max(Math.round(m.revenue), Math.round(+route.minPriceEur || 0))));
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await api.extraMakeOffer(p.id, route.id, +price, null); say('Oferta a fost trimisă', 'ok'); await reload(); } catch (e) { say(e.message, 'err'); }
    setBusy(false);
  };
  return (
    <li className="cx-item static">
      <span className="cx-item-main">
        <b><button className="link" onClick={() => nav('colet/' + p.id)}>{parcelLabel(p)}</button> <ScoreChip score={m.score} />{best && <span className="badge mine">în combinația optimă</span>}</b>
        <span className="muted small">{categoryLabel(p.category)} · {+p.weightKg} kg · {handoverCombo(m.pickupMode, m.deliveryMode)}{p.fragile ? ' · fragil' : ''}</span>
        <span className="small">Abatere ~{m.detourKm} km (+{m.extraMinutes} min) · preluare ~{fmtDT(m.pickupEta)} · livrare ~{fmtDT(m.dropEta)}</span>
        <span className="small">Venit {money(m.revenue)} · comision {money(m.commission)} · cost suplimentar {money(m.extraCost)} · <b>profit {money(m.profit)}</b></span>
      </span>
      <span className="cx-item-side">
        {offer ? <span className="chip">Ofertă trimisă: {money(offer.counterPriceEur || offer.priceEur)}</span> : (
          <span className="row"><input type="number" min="1" className="cx-price-in" aria-label="Prețul ofertei (€)" value={price} onChange={(e) => setPrice(e.target.value)} />
            <button className="btn small primary" disabled={busy || !(+price > 0)} onClick={send}>Trimite ofertă</button></span>
        )}
      </span>
    </li>
  );
}

function ClientRequest({ route, act, cfg, say, reload, session }) {
  const mineOpen = (act?.parcels || []).filter((p) => ['publicat', 'oferta_primita'].includes(p.status));
  const [pid, setPid] = useState(mineOpen[0]?.id || '');
  const parcel = mineOpen.find((p) => p.id === pid);
  const m = parcel ? evaluateMatch(route, parcel, { commission: api.extraCommission(cfg), tariffs: cfg?.tariffs || undefined }) : null;
  const [price, setPrice] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (parcel) setPrice(String(Math.max(+parcel.budgetEur || 0, +route.minPriceEur || 0))); }, [pid]); // eslint-disable-line
  if (!session.loggedIn) return <section className="card"><EmptyState icon={Truck} title="Intră în cont ca să soliciți transport pe acest traseu." /></section>;
  if (route.driverUser === session.uid) return null;
  const send = async () => {
    setBusy(true);
    try { await api.extraRequestTransport(route.id, pid, +price, msg.trim() || null); say('Cererea a fost trimisă șoferului', 'ok'); await reload(); nav('colet/' + pid); } catch (e) { say(e.message, 'err'); }
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>Solicită transport pe acest traseu</h2>
      {!mineOpen.length ? <EmptyState icon={Truck} title="Nu ai colete publicate" action={<button className="btn primary" onClick={() => nav('colet-nou')}>Publică un colet</button>} /> : (
        <div className="stack">
          <label className="field"><span className="field-label">Coletul tău</span>
            <select value={pid} onChange={(e) => setPid(e.target.value)}>{mineOpen.map((p) => <option key={p.id} value={p.id}>{p.code} · {parcelLabel(p)} · {+p.weightKg} kg</option>)}</select></label>
          {m && (m.compatible
            ? <div className="alert info-alert">Compatibil (scor {m.score}/100): abatere estimată {m.detourKm} km, preluare ~{fmtDT(m.pickupEta)}, livrare ~{fmtDT(m.dropEta)}.</div>
            : <div className="alert error-alert">Probabil incompatibil: {m.reasons.join(' ')} Poți trimite totuși cererea; șoferul decide.</div>)}
          <div className="row"><input type="number" min="1" className="cx-price-in" aria-label="Prețul propus (€)" value={price} onChange={(e) => setPrice(e.target.value)} />
            <input className="grow" maxLength={500} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Mesaj opțional pentru șofer (fără date personale)" aria-label="Mesaj pentru șofer" />
            <button className="btn primary" disabled={busy || !pid || !(+price > 0)} onClick={send}>Solicită transport</button></div>
          {+route.minPriceEur > 0 && <p className="hint">Tariful minim al șoferului: {money(route.minPriceEur)}.</p>}
        </div>
      )}
    </section>
  );
}
