// CargoExtra – pagina principală: slogan, cele două butoane mari, căutare rapidă, filtre, trasee și colete, hartă,
// calculator de tarif și simulator de venit.
import { lazy, Suspense, useMemo, useState } from 'react';
import { Calculator, MapPin, Package, Search, ShieldCheck, Truck } from 'lucide-react';
import { EmptyState, money } from '../ui';
import { CityInput, Field, ParcelStatus, ProfileLink, PriceSplit, fmtDate, fmtDT, nav, parcelLabel, placeOf, routeLabel } from './bits';
import { CATEGORIES, categoryLabel, extraVehicleLabel, handoverCombo } from '../../data/extra/constants';
import { estimatePrice, simulateIncome, splitPrice } from '../../data/extra/pricing';
import { haversineKm, projectOnPath, ROAD_FACTOR } from '../../data/extra/geometry';
import { DETOUR_TOLERANCE_KM } from '../../data/extra/matching';
import { extraCommission } from '../../data/api';

const ExtraMap = lazy(() => import('./ExtraMap'));

// direcția: export (din RO), import (spre RO), intern (în aceeași țară), internațional (fără RO)
const direction = (fc, tc) => (fc === tc ? 'intern' : fc === 'RO' ? 'export' : tc === 'RO' ? 'import' : 'international');
const DIRS = [['', 'Toate direcțiile'], ['export', 'Din România'], ['import', 'Spre România'], ['intern', 'Intern'], ['international', 'Internațional']];

// traseul trece pe lângă A și apoi pe lângă B (în ordine)
function routeServes(r, a, b) {
  const pa = a && projectOnPath(r.path, [a.lat, a.lon]);
  const pb = b && projectOnPath(r.path, [b.lat, b.lon]);
  const lim = (+r.maxDetourKm || 0) + DETOUR_TOLERANCE_KM + 25;
  if (a && (!pa || pa.distKm > lim)) return false;
  if (b && (!pb || pb.distKm > lim)) return false;
  return !(pa && pb) || pb.kmAlong > pa.kmAlong;
}
const near = (lat, lon, p, km = 60) => !p || haversineKm([+lat, +lon], [p.lat, p.lon]) <= km;

export default function ExtraHome({ routes, parcels, cfg, session, initialTab = 'routes' }) {
  const [tab, setTab] = useState(initialTab);
  const [q, setQ] = useState({ from: '', to: '', date: '', country: '', dir: '', maxKg: '', maxPrice: '' });
  const set = (k) => (v) => setQ((s) => ({ ...s, [k]: typeof v === 'object' && v?.target ? v.target.value : v }));
  const a = placeOf(q.from), b = placeOf(q.to);

  const fr = useMemo(() => routes.filter((r) => routeServes(r, a, b)
    && (!q.date || String(r.departAt).slice(0, 10) >= q.date)
    && (!q.country || [r.fromCountry, r.toCountry, ...(r.waypoints || []).map((w) => w.country)].includes(q.country))
    && (!q.dir || direction(r.fromCountry, r.toCountry) === q.dir)
    && (!q.maxKg || +r.freeWeightKg >= +q.maxKg)
    && (!q.maxPrice || +r.minPriceEur <= +q.maxPrice)), [routes, a, b, q]);
  const fp = useMemo(() => parcels.filter((p) => near(p.fromLat, p.fromLon, a) && near(p.toLat, p.toLon, b)
    && (!q.date || String(p.deliverBy) >= q.date)
    && (!q.country || [p.fromCountry, p.toCountry].includes(q.country))
    && (!q.dir || direction(p.fromCountry, p.toCountry) === q.dir)
    && (!q.maxKg || +p.weightKg <= +q.maxKg)
    && (!q.maxPrice || +p.budgetEur <= +q.maxPrice)), [parcels, a, b, q]);
  const countries = [...new Set([...routes.flatMap((r) => [r.fromCountry, r.toCountry]), ...parcels.flatMap((p) => [p.fromCountry, p.toCountry])].filter(Boolean))].sort();

  const mapRoutes = useMemo(() => (tab === 'routes' ? fr.slice(0, 60).map((r) => ({ id: r.id, path: r.path, label: routeLabel(r), estimated: r.routeSource !== 'osrm' })) : []), [fr, tab]);
  const mapParcels = useMemo(() => (tab === 'parcels' ? fp.slice(0, 150).map((p) => ({ id: p.id, from: [+p.fromLat, +p.fromLon], to: [+p.toLat, +p.toLon], label: parcelLabel(p) })) : []), [fp, tab]);

  return (
    <>
      <section className="card cx-hero">
        <p className="cx-brand"><Package className="ico" aria-hidden /> CargoExtra · colete pe traseu</p>
        <h1>Oricum mergi într-acolo. Câștigă în plus.</h1>
        <p className="muted">Trimite colete cu șoferii care merg deja în direcția ta – în România și în Europa.</p>
        <div className="cx-big-btns">
          <button className="btn primary lg cx-big" onClick={() => nav('colet-nou')}><Package className="ico" aria-hidden /> Vreau să trimit un colet</button>
          <button className="btn lg cx-big" onClick={() => nav('traseu-nou')}><Truck className="ico" aria-hidden /> Sunt șofer și am spațiu disponibil</button>
        </div>
      </section>

      <section className="card" aria-labelledby="cx-search">
        <h2 id="cx-search" className="row"><Search className="ico" aria-hidden /> Căutare rapidă</h2>
        <div className="form-grid three">
          <Field label="Plecare"><CityInput value={q.from} onChange={set('from')} placeholder="ex. Cluj-Napoca" /></Field>
          <Field label="Destinație"><CityInput value={q.to} onChange={set('to')} placeholder="ex. Munchen" /></Field>
          <Field label="De la data"><input type="date" value={q.date} onChange={set('date')} /></Field>
          <Field label="Țară"><select value={q.country} onChange={set('country')}><option value="">Toate</option>{countries.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Direcție"><select value={q.dir} onChange={set('dir')}>{DIRS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="two-col">
            <Field label={tab === 'routes' ? 'Spațiu liber min. (kg)' : 'Greutate max. (kg)'}><input type="number" min="0" inputMode="decimal" value={q.maxKg} onChange={set('maxKg')} /></Field>
            <Field label={tab === 'routes' ? 'Tarif minim ≤ (€)' : 'Buget ≤ (€)'}><input type="number" min="0" inputMode="decimal" value={q.maxPrice} onChange={set('maxPrice')} /></Field>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'routes'} className={tab === 'routes' ? 'on' : ''} onClick={() => setTab('routes')}>Trasee disponibile ({fr.length})</button>
            <button role="tab" aria-selected={tab === 'parcels'} className={tab === 'parcels' ? 'on' : ''} onClick={() => setTab('parcels')}>Colete disponibile ({fp.length})</button>
          </div>
        </div>
        {(tab === 'routes' ? fr : fp).length > 0 && <Suspense fallback={<div className="map" />}><ExtraMap routes={mapRoutes} parcels={mapParcels} onSelect={(k, id) => nav((k === 'route' ? 'traseu/' : 'colet/') + id)} /></Suspense>}
        {tab === 'routes' && (fr.length ? <ul className="cx-list">{fr.map((r) => <RouteItem key={r.id} r={r} canLink={session.loggedIn} />)}</ul>
          : <EmptyState icon={Truck} title="Niciun traseu publicat pentru această căutare">Șoferii își publică traseele cu spațiul liber disponibil. Publică un colet și vei fi anunțat când apare un șofer pe ruta ta.</EmptyState>)}
        {tab === 'parcels' && (fp.length ? <ul className="cx-list">{fp.map((p) => <ParcelItem key={p.id} p={p} />)}</ul>
          : <EmptyState icon={Package} title="Niciun colet publicat pentru această căutare">Publică-ți traseul: te anunțăm când apare un colet compatibil.</EmptyState>)}
      </section>

      <div className="two-col cx-tools">
        <PriceCalculator cfg={cfg} isCompany={!!session.companyId} />
        <IncomeSimulator cfg={cfg} />
      </div>

      <section className="card">
        <h2 className="row"><ShieldCheck className="ico" aria-hidden /> Cum funcționează, în siguranță</h2>
        <ol className="cx-steps">
          <li><b>Publici</b> coletul (conținut declarat exact) sau traseul (spațiu, greutate, abatere maximă).</li>
          <li><b>Sistemul potrivește</b> coletele cu traseele – inclusiv pe porțiuni (ex. Oradea–München pe traseul Cluj–München).</li>
          <li><b>Negociați</b> prețul (ofertă, contraofertă), apoi se generează comanda de transport.</li>
          <li><b>Predare cu PIN</b>: la preluare clientul dă PIN-ul de preluare; la livrare destinatarul dă PIN-ul de livrare.</li>
          <li><b>Evaluați</b>-vă reciproc doar după livrare.</li>
        </ol>
        <p className="hint">Interzise: droguri, arme și muniție, explozivi și artificii, mărfuri periculoase (carburanți, gaze, acizi), bunuri furate, numerar, conținut necunoscut. Șoferul poate refuza la preluare orice colet suspect sau neconform. Nu folosi aplicația în timp ce conduci.</p>
      </section>
    </>
  );
}

function RouteItem({ r, canLink }) {
  return (
    <li><button className="cx-item" onClick={() => nav('traseu/' + r.id)}>
      <span className="cx-item-main"><b>{routeLabel(r)}</b>
        <span className="muted small">{fmtDT(r.departAt)} → {fmtDT(r.arriveAt)} · {extraVehicleLabel(r.vehicleType)} · abatere max. {r.maxDetourKm} km{r.recurrence === 'weekly' ? ' · săptămânal' : ''}</span></span>
      <span className="cx-item-side"><b>{r.freeWeightKg != null ? `${Math.round(r.freeWeightKg)} kg liberi` : `${Math.round(r.maxWeightKg)} kg`}</b>
        <span className="muted small">{+r.minPriceEur > 0 ? `de la ${money(r.minPriceEur)}` : 'tarif negociabil'}{r.driverName && !(canLink && r.driverUser) ? ` · ${r.driverName}` : ''}{r.driverVerified ? ' ✓' : ''}</span></span>
    </button>
    {canLink && r.driverUser && r.driverName && <span className="small cx-by">Șofer: <ProfileLink userId={r.driverUser} name={r.driverName} /></span>}</li>
  );
}
function ParcelItem({ p }) {
  return (
    <li><button className="cx-item" onClick={() => nav('colet/' + p.id)}>
      <span className="cx-item-main"><b>{parcelLabel(p)}</b>
        <span className="muted small">{categoryLabel(p.category)} · {+p.weightKg} kg · {p.lengthCm}×{p.widthCm}×{p.heightCm} cm{p.fragile ? ' · fragil' : ''} · {handoverCombo(p.pickupMode, p.deliveryMode)}</span></span>
      <span className="cx-item-side"><b>{money(p.budgetEur)}</b><span className="muted small">{fmtDate(p.availableFrom)} – {fmtDate(p.deliverBy)} <ParcelStatus s={p.status} /></span></span>
    </button></li>
  );
}

export function PriceCalculator({ cfg, isCompany }) {
  const [f, setF] = useState({ category: 'colete_personale', weightKg: '5', lengthCm: '40', widthCm: '30', heightCm: '30', from: '', to: '', km: '', fragile: false, declaredValueEur: '', urgent: false, pickupMode: 'parcare', deliveryMode: 'parcare' });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const setCity = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const a = placeOf(f.from), b = placeOf(f.to);
  const km = +f.km || (a && b ? Math.round(haversineKm([a.lat, a.lon], [b.lat, b.lon]) * ROAD_FACTOR) : null);
  const today = new Date().toISOString().slice(0, 10);
  const est = estimatePrice({ ...f, availableFrom: today, deliverBy: f.urgent ? today : '2999-01-01' }, { km, tariffs: cfg?.tariffs || undefined });
  const split = splitPrice(est.recommended, extraCommission(cfg), { isCompany });
  return (
    <section className="card calc" aria-labelledby="cx-calc">
      <h2 id="cx-calc" className="row"><Calculator className="ico" aria-hidden /> Calculator de tarif orientativ</h2>
      <div className="form-grid">
        <Field label="Tip obiect"><select value={f.category} onChange={set('category')}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Greutate (kg)"><input type="number" min="0" step="0.1" inputMode="decimal" value={f.weightKg} onChange={set('weightKg')} /></Field>
        <Field label="L × l × h (cm)"><div className="row"><input aria-label="Lungime" type="number" min="1" value={f.lengthCm} onChange={set('lengthCm')} /><input aria-label="Lățime" type="number" min="1" value={f.widthCm} onChange={set('widthCm')} /><input aria-label="Înălțime" type="number" min="1" value={f.heightCm} onChange={set('heightCm')} /></div></Field>
        <Field label="Valoare declarată (€)"><input type="number" min="0" value={f.declaredValueEur} onChange={set('declaredValueEur')} /></Field>
        <Field label="De la"><CityInput value={f.from} onChange={setCity('from')} /></Field>
        <Field label="Până la"><CityInput value={f.to} onChange={setCity('to')} /></Field>
        <Field label="Preluare"><select value={f.pickupMode} onChange={set('pickupMode')}><option value="parcare">Parcare / punct de întâlnire</option><option value="adresa">La adresă</option></select></Field>
        <Field label="Livrare"><select value={f.deliveryMode} onChange={set('deliveryMode')}><option value="parcare">Parcare / punct de întâlnire</option><option value="adresa">La adresă</option></select></Field>
        <label className="row small"><input type="checkbox" checked={f.fragile} onChange={set('fragile')} /> Fragil</label>
        <label className="row small"><input type="checkbox" checked={f.urgent} onChange={set('urgent')} /> Urgent (≤ 3 zile)</label>
      </div>
      <div className="cx-result">
        <div><span className="muted small">Tarif orientativ{km ? ` · ~${km} km` : ''}</span><b className="cx-price">{money(est.min)} – {money(est.max)}</b><span className="muted small">recomandat {money(est.recommended)}</span></div>
        <PriceSplit split={split} label="La prețul recomandat" />
      </div>
      {est.factors.length > 0 && <p className="hint">Include: {est.factors.map(([l, v]) => `${l} ${v}`).join(' · ')}. Prețul final se negociază liber.</p>}
    </section>
  );
}

export function IncomeSimulator({ cfg }) {
  const [s, setS] = useState({ parcels: 5, avgPrice: 25, tripsPerMonth: 4 });
  const set = (k) => (e) => setS((x) => ({ ...x, [k]: Math.max(0, Number(e.target.value) || 0) }));
  const r = simulateIncome({ ...s, commissionPct: cfg?.commissionPct ?? 10 });
  return (
    <section className="card calc" aria-labelledby="cx-sim">
      <h2 id="cx-sim" className="row"><MapPin className="ico" aria-hidden /> Simulator de venit suplimentar</h2>
      <div className="form-grid three">
        <Field label="Colete / cursă"><input type="number" min="0" value={s.parcels} onChange={set('parcels')} /></Field>
        <Field label="Preț mediu (€)"><input type="number" min="0" value={s.avgPrice} onChange={set('avgPrice')} /></Field>
        <Field label="Curse / lună"><input type="number" min="0" value={s.tripsPerMonth} onChange={set('tripsPerMonth')} /></Field>
      </div>
      <div className="cx-result">
        <div><span className="muted small">{s.parcels} colete × {money(s.avgPrice)} × {s.tripsPerMonth} curse</span><b className="cx-price">{money(r.gross)} / lună brut</b>
          <span className="muted small">după comisionul platformei ({cfg?.commissionPct ?? 10}%): {money(r.afterCommission)}</span></div>
      </div>
      <p className="hint">Estimare brută, înainte de comisioane, taxe și cheltuieli. Nu este o garanție de venit.</p>
    </section>
  );
}
