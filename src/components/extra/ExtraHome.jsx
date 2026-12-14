// CargoExtra – pagina principală: slogan, cele două butoane mari, căutare rapidă, filtre, trasee și colete, hartă,
// calculator de tarif și simulator de venit.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, LocateFixed, MapPin, Package, Search, ShieldCheck, Truck, X } from 'lucide-react';
import { EmptyState, Skeleton, money } from '../ui';
import { CatBadge, CityInput, Field, ParcelStatus, ProfileLink, PriceSplit, fmtDate, fmtDT, nav, parcelLabel, placeOf, routeLabel } from './bits';
import { CATEGORIES, categoryLabel, extraVehicleLabel, handoverCombo } from '../../data/extra/constants';
import { estimatePrice, simulateIncome, splitPrice } from '../../data/extra/pricing';
import { haversineKm, projectOnPath, ROAD_FACTOR } from '../../data/extra/geometry';
import { DETOUR_TOLERANCE_KM } from '../../data/extra/matching';
import { extraCommission } from '../../data/api';

const ExtraBigMap = lazy(() => import('./ExtraBigMap'));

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

// țările acoperite de traseele și coletele publice
const countriesOf = (routes, parcels) => new Set([
  ...routes.flatMap((r) => [r.fromCountry, r.toCountry, ...(r.waypoints || []).map((w) => w.country)]),
  ...parcels.flatMap((p) => [p.fromCountry, p.toCountry]),
].filter(Boolean));
const PARCEL_CLUSTER_LIMIT = 150; // peste atâtea colete se afișează doar cele din zona vizibilă a hărții
const inBounds = (b, lat, lon) => !b || (+lat >= b.s && +lat <= b.n && +lon >= b.w && +lon <= b.e);
const GEO_ERR = {
  1: 'Nu avem acces la locația ta. Permite locația în browser sau caută o localitate în căutarea rapidă.',
  2: 'Locația nu este disponibilă acum. Încearcă din nou sau caută o localitate.',
  3: 'Nu am putut afla locația la timp. Încearcă din nou.',
};

export default function ExtraHome({ routes, parcels, cfg, session, act, loaded = true, initialTab = 'routes' }) {
  const [filter, setFilter] = useState(initialTab === 'parcels' ? 'parcels' : 'all');
  const [q, setQ] = useState({ from: '', to: '', date: '', country: '', dir: '', maxKg: '', maxPrice: '' });
  const [sel, setSel] = useState(null); // { kind, id }
  const [bounds, setBounds] = useState(null);
  const [geo, setGeo] = useState({ msg: '', pos: null, focus: null, busy: false });
  const set = (k) => (v) => setQ((s) => ({ ...s, [k]: typeof v === 'object' && v?.target ? v.target.value : v }));
  const a = placeOf(q.from), b = placeOf(q.to);
  const showRoutes = filter !== 'parcels', showParcels = filter !== 'routes';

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
  const coverage = useMemo(() => countriesOf(routes, parcels).size, [routes, parcels]);

  // lângă mine: sortare după distanță (poziția rămâne doar în memorie)
  const byDist = (lat, lon) => (geo.pos ? haversineKm(geo.pos, [+lat, +lon]) : 0);
  const clustered = fp.length > PARCEL_CLUSTER_LIMIT;
  const mapParcels = useMemo(() => {
    if (!showParcels) return [];
    const list = clustered ? fp.filter((p) => inBounds(bounds, p.fromLat, p.fromLon)) : fp;
    return list.slice(0, 300);
  }, [fp, showParcels, clustered, bounds]);
  const mapRoutes = useMemo(() => (showRoutes ? fr.slice(0, 100) : []), [fr, showRoutes]);
  const fitPoints = useMemo(() => [
    ...(showRoutes ? fr : []).flatMap((r) => (r.path?.length > 1 ? [r.path[0], r.path.at(-1)] : [])),
    ...(showParcels ? fp : []).map((p) => [+p.fromLat, +p.fromLon]),
  ].filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), [fr, fp, showRoutes, showParcels]);
  const fitKey = `${filter}:${routes.length + parcels.length > 0}`;

  const cards = useMemo(() => {
    const rc = mapRoutes.map((r) => ({ kind: 'route', id: r.id, item: r, d: byDist(r.path?.[0]?.[0], r.path?.[0]?.[1]) }));
    const pc = mapParcels.map((p) => ({ kind: 'parcel', id: p.id, item: p, d: byDist(p.fromLat, p.fromLon) }));
    const all = [...rc, ...pc];
    if (geo.pos) all.sort((x, y) => x.d - y.d);
    return all.slice(0, 40);
  }, [mapRoutes, mapParcels, geo.pos]); // eslint-disable-line
  const selItem = sel && (sel.kind === 'route' ? routes : parcels).find((x) => x.id === sel.id);
  const cardRefs = useRef({});
  const strip = useRef(null);
  useEffect(() => {
    const c = cardRefs.current[sel?.id], box = strip.current;
    if (c && box) box.scrollTo({ left: c.offsetLeft - (box.clientWidth - c.clientWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [sel]);
  const select = useCallback((kind, id) => setSel({ kind, id }), []);

  const locate = () => {
    if (!navigator.geolocation) { setGeo((g) => ({ ...g, msg: 'Browserul tău nu oferă localizare. Caută o localitate în căutarea rapidă.' })); return; }
    setGeo((g) => ({ ...g, busy: true, msg: 'Se caută locația ta…' }));
    navigator.geolocation.getCurrentPosition(
      (pos) => setGeo({ busy: false, msg: 'Poziția ta rămâne doar pe ecranul tău: nu o salvăm și nu o trimitem nicăieri.', pos: [pos.coords.latitude, pos.coords.longitude], focus: { lat: pos.coords.latitude, lon: pos.coords.longitude, ts: Date.now() } }),
      (err) => setGeo((g) => ({ ...g, busy: false, msg: GEO_ERR[err.code] || GEO_ERR[2] })),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };
  const chips = [['all', 'Toate', null], ['parcels', 'Colete', fp.length], ['routes', 'Șoferi', fr.length]];

  return (
    <>
      <section className="card cx-hero">
        <p className="cx-brand"><Package className="ico" aria-hidden /> CargoExtra · colete pe traseu</p>
        <h1>Oricum mergi într-acolo. Câștigă în plus.</h1>
        <p>Trimite colete cu șoferii care merg deja în direcția ta – în România și în Europa.</p>
        <div className="cx-big-btns">
          <button className="btn lg cx-big send" onClick={() => nav('colet-nou')}><Package className="ico" aria-hidden /> Vreau să trimit un colet</button>
          <button className="btn lg cx-big drive" onClick={() => nav('traseu-nou')}><Truck className="ico" aria-hidden /> Sunt șofer și am spațiu</button>
        </div>
        <dl className="cx-counters" aria-label="CargoExtra în cifre">
          <div><dt>Colete deschise</dt><dd>{parcels.length}</dd></div>
          <div><dt>Trasee active</dt><dd>{routes.length}</dd></div>
          <div><dt>Țări acoperite</dt><dd>{coverage}</dd></div>
        </dl>
      </section>

      <section className="cx-bigmap-wrap" aria-label="Harta coletelor și a șoferilor">
        <div className="cx-bigmap">
          <Suspense fallback={<div className="cx-bigmap-canvas sk" />}>
            <ExtraBigMap routes={mapRoutes} parcels={mapParcels} selected={sel} onSelect={select} onBounds={setBounds} focus={geo.focus} userPos={geo.pos} fitPoints={fitPoints} fitKey={fitKey} />
          </Suspense>
          <div className="cx-mapchips" role="group" aria-label="Ce afișăm pe hartă">
            {chips.map(([k, l, n]) => <button key={k} type="button" className={`cx-mapchip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}{n != null ? ` (${n})` : ''}</button>)}
            <button type="button" className="cx-mapchip locate" onClick={locate} disabled={geo.busy}><LocateFixed className="ico-sm" aria-hidden /> Lângă mine</button>
          </div>
          {geo.msg && <p className="cx-mapmsg" role="status">{geo.msg}</p>}
          {showParcels && clustered && <span className="cx-mapbadge">{mapParcels.length} din {fp.length} colete în zona vizibilă – apropie harta pentru mai multe</span>}
          {selItem && <MapSheet kind={sel.kind} item={selItem} session={session} canOffer={(act?.routes || []).some((r) => r.status === 'activ')} onClose={() => setSel(null)} />}
        </div>
        {!loaded ? <Skeleton rows={2} /> : cards.length > 0 ? (
          <div className="cx-cards" ref={strip} role="list" aria-label="Rezultate de pe hartă">
            {cards.map(({ kind, id, item }) => (
              <button key={kind + id} type="button" role="listitem" ref={(el) => { if (el) cardRefs.current[id] = el; }} className={`cx-mcard${sel?.id === id ? ' on' : ''}`} onClick={() => select(kind, id)} aria-pressed={sel?.id === id}>
                {kind === 'parcel' ? <CatBadge category={item.category} size={36} /> : <span className="cx-cat cx-cat-route" aria-hidden><Truck /></span>}
                <span className="cx-mcard-main"><b>{kind === 'parcel' ? parcelLabel(item) : `${item.fromCity || 'nespecificat'} → ${item.toCity || 'nespecificat'}`}</b>
                  <span className="muted small">{kind === 'parcel' ? `${categoryLabel(item.category)} · ${+item.weightKg} kg` : `${item.freeWeightKg != null ? `${Math.round(item.freeWeightKg)} kg liberi` : `${Math.round(item.maxWeightKg)} kg`} · ${fmtDate(item.departAt)}`}</span>
                  <span className="small"><b>{kind === 'parcel' ? money(item.budgetEur) : +item.minPriceEur > 0 ? `de la ${money(item.minPriceEur)}` : 'tarif negociabil'}</b></span></span>
              </button>
            ))}
          </div>
        ) : <p className="muted small cx-cards-empty">Nimic de afișat pe hartă pentru filtrele alese.</p>}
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
            <Field label={showParcels && !showRoutes ? 'Greutate max. (kg)' : 'Spațiu liber min. (kg)'}><input type="number" min="0" inputMode="decimal" value={q.maxKg} onChange={set('maxKg')} /></Field>
            <Field label={showParcels && !showRoutes ? 'Buget ≤ (€)' : 'Tarif minim ≤ (€)'}><input type="number" min="0" inputMode="decimal" value={q.maxPrice} onChange={set('maxPrice')} /></Field>
          </div>
        </div>
      </section>

      {showRoutes && (
        <section className="card">
          <h2 className="row"><Truck className="ico" aria-hidden /> Trasee disponibile ({fr.length})</h2>
          {!loaded ? <Skeleton rows={3} /> : fr.length ? <ul className="cx-list cx-in">{fr.map((r) => <RouteItem key={r.id} r={r} canLink={session.loggedIn} />)}</ul>
            : <EmptyState icon={Truck} title="Fii primul șofer pe această rută" action={<button className="btn primary" onClick={() => nav('traseu-nou')}>Publică traseul tău</button>}>Șoferii își publică traseele cu spațiul liber disponibil. Publică un colet și vei fi anunțat când apare un șofer pe ruta ta.</EmptyState>}
        </section>
      )}
      {showParcels && (
        <section className="card">
          <h2 className="row"><Package className="ico" aria-hidden /> Colete disponibile ({fp.length})</h2>
          {!loaded ? <Skeleton rows={3} /> : fp.length ? <ul className="cx-list cx-in">{fp.slice(0, 100).map((p) => <ParcelItem key={p.id} p={p} />)}</ul>
            : <EmptyState icon={Package} title="Niciun colet pe această direcție încă" action={<button className="btn primary" onClick={() => nav('colet-nou')}>Trimite un colet</button>}>Publică-ți traseul: te anunțăm când apare un colet compatibil.</EmptyState>}
          {fp.length > 100 && <p className="hint">Se afișează primele 100 de colete; restrânge căutarea ca să vezi restul.</p>}
        </section>
      )}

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

// card „bottom sheet” peste hartă: rezumatul elementului ales
function MapSheet({ kind, item: it, session, canOffer, onClose }) {
  const isParcel = kind === 'parcel';
  return (
    <div className="cx-sheet" role="dialog" aria-label={isParcel ? 'Colet selectat' : 'Traseu selectat'} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <button type="button" className="cx-sheet-x" onClick={onClose} aria-label="Închide"><X className="ico-sm" aria-hidden /></button>
      <div className="cx-sheet-head">
        {isParcel ? <CatBadge category={it.category} /> : <span className="cx-cat cx-cat-route" aria-hidden><Truck /></span>}
        <span className="cx-sheet-title"><b>{isParcel ? parcelLabel(it) : routeLabel(it)}</b>
          <span className="muted small">{isParcel ? `${categoryLabel(it.category)}${it.fragile ? ' · fragil' : ''}` : `${extraVehicleLabel(it.vehicleType)}${it.routeSource !== 'osrm' ? ' · traseu estimat' : ''}`}</span></span>
      </div>
      <div className="cx-ph-chips">
        {isParcel ? <>
          <span className="cx-pp-chip">{fmtDate(it.availableFrom)} – {fmtDate(it.deliverBy)}</span>
          <span className="cx-pp-chip">{+it.weightKg} kg</span>
          <span className="cx-pp-chip">Buget {money(it.budgetEur)}</span>
        </> : <>
          <span className="cx-pp-chip">{fmtDT(it.departAt)}</span>
          <span className="cx-pp-chip">{it.freeWeightKg != null ? `${Math.round(it.freeWeightKg)} kg liberi` : `${Math.round(it.maxWeightKg)} kg`}</span>
          <span className="cx-pp-chip">{+it.minPriceEur > 0 ? `de la ${money(it.minPriceEur)}` : 'tarif negociabil'}</span>
        </>}
      </div>
      {!isParcel && session.loggedIn && it.driverUser && it.driverName && <p className="small">Șofer: <ProfileLink userId={it.driverUser} name={it.driverName} />{it.driverVerified ? ' ✓' : ''}</p>}
      <div className="row wrap">
        <button type="button" className="btn primary" onClick={() => nav((isParcel ? 'colet/' : 'traseu/') + it.id)}>Vezi detalii</button>
        {isParcel && session.loggedIn && canOffer && it.senderUser !== session.uid && <button type="button" className="btn" onClick={() => nav('colet/' + it.id)}>Fă o ofertă</button>}
        {!isParcel && it.driverUser !== session.uid && <button type="button" className="btn" onClick={() => nav('colet-nou')}>Trimite colet cu acest șofer</button>}
      </div>
    </div>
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
      <CatBadge category={p.category} />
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
