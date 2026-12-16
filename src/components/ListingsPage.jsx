import { demoLast } from '../data/demo-visitor-loads';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark, BookmarkPlus, Filter, Gavel, Map as MapIcon, Plus, Search, Star, Trash2, Truck, Weight, CalendarDays, Route as RouteIcon, X, Zap, Lock } from 'lucide-react';
import * as api from '../data/api';
import { COUNTRIES, VEHICLE_TYPES, countryName, vehicleLabel, vehicleTypesOf, placeLabel, vehicleLabels } from '../data/constants';
import { deleteSearch, getFavs, getSaved, saveSearch, setFavsLocal, toggleFav } from '../data/prefs';
import { fmtDate, fmtShort, norm, openOnClick } from '../utils';
import { useDialog } from './Dialog';
import { isExpired } from '../validation';
import { Badges, AuctionButton } from './ListingCard';
import { auctionEnded, isAuctionLoad } from '../data/auction-ui';
import { Countdown, DemoBadge, EmptyState, Place, RouteText, Skeleton, money, useToast } from './ui';
import { isGroupage, truckFreePallets } from '../data/groupage';

const RouteMap = lazy(() => import('./RouteMap'));
export const emptyFilters = { q: '', fromC: '', from: '', toC: '', to: '', dateFrom: '', dateTo: '', vehicle: '', minWeight: '', maxWeight: '', source: '', mode: '', space: '', hideExpired: true, favOnly: false };
const placeHay = (city, c, postal) => norm(`${city} ${postal || ''} ${c} ${countryName(c)}`);
const isContact = (l) => l.bidMode === 'contact' || l.source === 'facebook';

// prețul curent afișat în bursă + eticheta lui (nu inventăm valori: dacă nu există, „—”)
export function currentPrice(l) {
  if (l.kind !== 'load') return { v: null, label: '' };
  if (l.status !== 'activ') return { v: l.finalPrice, label: 'final' };
  if (isContact(l)) return { v: l.price || null, label: l.price ? 'cerut' : 'negociabil' };
  if (String(l.bidMode).includes('licitatie') && l.bestBid) return { v: l.bestBid, label: 'cea mai bună' };
  if (String(l.bidMode).includes('licitatie') && l.auctionVisibility === 'sealed' && l.bidCount) return { v: null, label: 'confidențială', sealed: true };
  if (l.bookNowPrice && String(l.bidMode).includes('fix')) return { v: l.bookNowPrice, label: 'rezervă acum' };
  return { v: l.price || null, label: l.price ? 'buget' : 'fără oferte' };
}
const deadlineOf = (l) => { const t = Date.parse(l.bidDeadline); return t > api.serverNow() ? t : 9e15; };

function QuickBid({ l, session, go, onDone }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const max = api.maxAllowedBid(l);
  const [price, setPrice] = useState(max != null ? String(max) : l.price ? String(l.price) : '');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!api.biddingOpen(l) || isContact(l)) return null;
  if (!session.canBid) {
    if (session.role) return null;   // firmă care nu poate licita (ex. expeditor)
    return <button className="btn small" onClick={(e) => { e.stopPropagation(); go('account'); }} title="Intră în cont ca să licitezi">Licitează</button>;
  }
  if (l.shipperId && l.shipperId === session.companyId) return null;
  const submit = async (e) => {
    e.preventDefault(); e.stopPropagation();
    setBusy(true);
    try { await api.placeBid(l.id, { price, note: '' }); toast(`Oferta de ${money(price)} a fost trimisă`, 'ok'); setOpen(false); onDone?.(); }
    catch (err) { toast(err.message, 'err'); }
    finally { setBusy(false); }
  };
  return (
    <span className="qb" ref={ref} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button className="btn small primary" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}><Gavel className="ico-sm" aria-hidden /> Licitează</button>
      {open && (
        <form className="qb-pop" role="dialog" aria-label={`Ofertă rapidă ${l.fromCity} – ${l.toCity}`} onSubmit={submit}>
          <b className="small">Ofertă rapidă · {l.fromCity} → {l.toCity}</b>
          <div className="row">
            <input autoFocus inputMode="numeric" aria-label="Preț ofertă EUR" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ''))} placeholder="EUR" />
            <button className="btn primary" disabled={busy || !price}>Trimite</button>
          </div>
          <span className="hint" style={{ margin: 0 }}>
            {max != null ? <>Maxim {money(max)} (pas minim {money(l.minDecrement)}). </> : l.auctionVisibility === 'sealed' ? 'Licitație confidențială. ' : 'Prima ofertă. '}
            {Number(price) > 0 && l.distanceKm ? `${(Number(price) / l.distanceKm).toFixed(2)} €/km. ` : ''}Oferta e fermă.
          </span>
          <button type="button" className="link small" onClick={() => go('load', l.id)}>Deschide licitația completă</button>
        </form>
      )}
    </span>
  );
}

// Căutare rapidă (sus pe pagină): Mărfuri / Camioane, încărcare, descărcare, de la data, tone; aplică la „Caută”.
function QuickSearch({ isLoad, f, setF, go }) {
  // la mărfuri: tonaj maxim (cât încape în camion); la camioane: capacitate minimă (cât trebuie să ducă)
  const wk = isLoad ? 'maxWeight' : 'minWeight';
  const tons = f[wk];
  const [d, setD] = useState({ from: f.from, to: f.to, dateFrom: f.dateFrom, [wk]: tons });
  useEffect(() => { setD({ from: f.from, to: f.to, dateFrom: f.dateFrom, [wk]: tons }); }, [f.from, f.to, f.dateFrom, tons, wk]);
  const ch = (k) => (e) => setD({ ...d, [k]: k === wk ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value });
  const active = f.from || f.to || f.dateFrom || f[wk];
  const submit = (e) => { e.preventDefault(); setF({ ...f, ...d, from: d.from.trim(), to: d.to.trim() }); };
  return (
    <form className="card qs" onSubmit={submit} role="search" aria-label={isLoad ? 'Caută marfă' : 'Caută camion'} data-testid="quick-search">
      <div className="qs-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={isLoad} className={isLoad ? 'on' : ''} onClick={() => !isLoad && go?.('loads')}>Mărfuri</button>
        <button type="button" role="tab" aria-selected={!isLoad} className={!isLoad ? 'on' : ''} onClick={() => isLoad && go?.('trucks')}>Camioane</button>
      </div>
      <div className="qs-grid">
        <label className="field qs-wide qs-ico"><span className="field-label">{isLoad ? 'Încărcare' : 'Locația camionului'}</span><span className="lc-dot from" aria-hidden /><input value={d.from} onChange={ch('from')} placeholder="oraș sau țară, ex. Cluj" /></label>
        <label className="field qs-wide qs-ico"><span className="field-label">{isLoad ? 'Descărcare' : 'Destinație'}</span><span className="lc-dot to" aria-hidden /><input value={d.to} onChange={ch('to')} placeholder="oraș sau țară, ex. Germania" /></label>
        <label className="field"><span className="field-label">Începând cu data de</span><input type="date" value={d.dateFrom} onChange={ch('dateFrom')} /></label>
        <label className="field"><span className="field-label">{isLoad ? 'Tone (maxim)' : 'Tone (minim)'}</span><input inputMode="decimal" value={d[wk]} onChange={ch(wk)} placeholder={isLoad ? 'ex. 24' : 'ex. 10'} /></label>
      </div>
      <button className="btn primary qs-go" type="submit"><Search className="ico-sm" aria-hidden /> {isLoad ? 'Caută marfă' : 'Caută camion'}</button>
      {active && <button type="button" className="link small qs-reset" onClick={() => setF({ ...f, from: '', to: '', dateFrom: '', [wk]: '' })}><X className="ico-sm" aria-hidden /> Șterge căutarea</button>}
    </form>
  );
}

function SortTh({ k, sort, setSort, children, right }) {
  const [key, dir] = sort.split(':');
  const on = key === k;
  const I = on ? (dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={right ? 'r' : ''} aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className={on ? 'on' : ''} onClick={() => setSort(`${k}:${on && dir === 'asc' ? 'desc' : 'asc'}`)}>{children}<I className="ico-sm" aria-hidden /></button>
    </th>
  );
}

export default function ListingsPage({ kind, preset, items, onOpen, onAdd, companies = {}, session = {}, go, onChanged, loading }) {
  const dialog = useDialog();
  const isLoad = kind === 'load';
  const uid = session.uid;
  const toast = useToast();
  // #/incarcaturi/licitatii (din panou, „Licitații active”): doar licitațiile deschise
  const [f, setF] = useState(() => (isLoad && preset === 'licitatii' ? { ...emptyFilters, mode: 'auction' } : emptyFilters));
  const [sort, setSort] = useState(isLoad ? 'deadline:asc' : 'date:asc');
  const [showFilters, setShowFilters] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [favs, setFavs] = useState(() => getFavs(uid));
  const [saved, setSaved] = useState(() => getSaved(uid));
  useEffect(() => { setFavs(getFavs(uid)); setSaved(getSaved(uid)); }, [uid]);
  // favorite pe server: la autentificare unim lista locală cu cea de pe server (urcăm ce lipsește)
  useEffect(() => {
    if (!uid || !session.loggedIn) return undefined;
    let alive = true;
    api.listFavorites().then((remote) => {
      if (!alive || !remote) return;
      const local = getFavs(uid);
      [...local].filter((id) => !remote.includes(id)).forEach((id) => api.setFavorite(id, true).catch(() => {}));
      setFavs(setFavsLocal(uid, new Set([...remote, ...local])));
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid, session.loggedIn]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  // evidențiere scurtă a rândurilor schimbate în timp real (preț / nr. oferte)
  const prev = useRef(new Map());
  const [flash, setFlash] = useState(new Set());
  useEffect(() => {
    const changed = new Set();
    for (const l of items) {
      const sig = `${l.bestBid}|${l.bidCount}|${l.status}`;
      const p = prev.current.get(l.id);
      if (p && p !== sig) changed.add(l.id);
      prev.current.set(l.id, sig);
    }
    if (changed.size) { setFlash(changed); const t = setTimeout(() => setFlash(new Set()), 1300); return () => clearTimeout(t); }
    return undefined;
  }, [items]);

  const filtered = useMemo(() => {
    const q = norm(f.q), from = norm(f.from), to = norm(f.to);
    const num = (v) => (v === '' ? null : Number(String(v).replace(',', '.')));
    const mw = num(f.maxWeight), nw = num(f.minWeight);
    const list = items.filter((l) => {
      const date = isLoad ? l.loadDate : l.availDate;
      const weight = Number(isLoad ? l.weight : l.capacity);
      const fc = isLoad ? l.fromCountry : l.locCountry, tc = isLoad ? l.toCountry : l.destCountry;
      const fromHay = isLoad ? placeHay(l.fromCity, l.fromCountry, l.fromPostalCode) : placeHay(l.locCity, l.locCountry, l.locPostalCode);
      const toHay = isLoad ? placeHay(l.toCity, l.toCountry, l.toPostalCode) : placeHay(l.destCity, l.destCountry, l.destPostalCode);
      if (f.fromC && fc !== f.fromC) return false;
      if (f.toC && tc !== f.toC && !(!isLoad && !tc)) return false;
      if (from && !fromHay.includes(from)) return false;
      if (to && !toHay.includes(to) && !(!isLoad && !l.destCity)) return false;
      if (f.dateFrom && date < f.dateFrom) return false;
      if (f.dateTo && date > f.dateTo) return false;
      if (f.vehicle && !vehicleTypesOf(l).includes(f.vehicle)) return false;
      if (f.space === 'grupaj' && !(isLoad ? isGroupage(l) : truckFreePallets(l) != null)) return false;
      if (f.space === 'complet' && isLoad && isGroupage(l)) return false;
      if (mw != null && !Number.isNaN(mw) && weight > mw) return false;
      if (nw != null && !Number.isNaN(nw) && !(weight >= nw)) return false;
      if (f.source === 'fb' && l.source !== 'facebook') return false;
      if (f.source === 'direct' && l.source === 'facebook') return false;
      if (f.favOnly && !favs.has(l.id)) return false;
      if (f.hideExpired && (isExpired(l) || (isLoad && l.status && l.status !== 'activ'))) return false;
      if (f.hideExpired && isLoad && auctionEnded(l)) return false;   // licitație încheiată (termenul a trecut): se vede în „Curse”, nu în bursă
      if (isLoad && f.mode) {
        const contact = isContact(l);
        if (f.mode === 'auction' && !(String(l.bidMode).includes('licitatie') && !contact)) return false;
        if (f.mode === 'book' && !(String(l.bidMode).includes('fix') && !contact)) return false;
        if (f.mode === 'contact' && !contact) return false;
      }
      if (q) {
        const hay = norm([fromHay, toHay, l.contactName, l.notes, vehicleLabels(l), l.sourceGroup].join(' '));
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const [key, dir] = sort.split(':');
    const sgn = dir === 'desc' ? -1 : 1;
    const dateOf = (l) => (isLoad ? l.loadDate : l.availDate) || '9999';
    const val = {
      date: (l) => dateOf(l), recent: (l) => -l.createdAt, weight: (l) => Number(isLoad ? l.weight : l.capacity) || 0,
      price: (l) => currentPrice(l).v ?? (dir === 'desc' ? -1 : Infinity), distance: (l) => l.distanceKm || (dir === 'desc' ? -1 : Infinity),
      deadline: (l) => deadlineOf(l), perKm: (l) => { const p = currentPrice(l).v; return p && l.distanceKm ? p / l.distanceKm : (dir === 'desc' ? -1 : Infinity); },
      bids: (l) => l.bidCount || 0,
    }[key] || ((l) => dateOf(l));
    return demoLast([...list].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sgn || dateOf(a).localeCompare(dateOf(b)); }));
  }, [items, f, sort, isLoad, favs]);

  const activeCount = Object.entries(f).filter(([k, v]) => v !== '' && v !== false && !(k === 'hideExpired' && v === true) && k !== 'q').length;
  const fav = (id) => {
    const next = new Set(toggleFav(uid, id));
    setFavs(next);
    if (uid && session.loggedIn) api.setFavorite(id, next.has(id)).catch(() => {});
  };
  const doSave = async () => {
    const name = await dialog.prompt({ title: 'Salvează căutarea', message: 'Filtrele curente se păstrează în acest browser și le poți reaplica dintr-un clic.', label: 'Nume', defaultValue: [f.fromC || f.from, f.toC || f.to, f.vehicle && vehicleLabel(f.vehicle)].filter(Boolean).join(' – ') || 'Căutarea mea', required: true, confirmLabel: 'Salvează' });
    if (!name) return;
    setSaved(saveSearch(uid, name.slice(0, 40), { ...f, kind }));
    toast('Căutare salvată în acest browser', 'ok');
  };
  const savedHere = saved.filter((s) => (s.filters.kind || 'load') === kind);
  const routes = useMemo(() => filtered.slice(0, 150).map((l) => ({
    id: l.id, label: isLoad ? (currentPrice(l).v ? money(currentPrice(l).v) : '') : vehicleLabels(l),
    from: isLoad ? { city: l.fromCity, country: l.fromCountry } : { city: l.locCity, country: l.locCountry },
    to: isLoad ? { city: l.toCity, country: l.toCountry } : { city: l.destCity, country: l.destCountry || l.locCountry },
  })), [filtered, isLoad]);
  const demoN = filtered.filter((l) => l.demo).length;
  const byId = useMemo(() => Object.fromEntries(items.map((l) => [l.id, l])), [items]);
  const openId = (id) => byId[id] && onOpen(byId[id]);

  const FavBtn = ({ l }) => (
    <button className={`fav-btn${favs.has(l.id) ? ' on' : ''}`} aria-pressed={favs.has(l.id)} aria-label={favs.has(l.id) ? 'Elimină din favorite' : 'Adaugă la favorite'} onClick={(e) => { e.stopPropagation(); fav(l.id); }}>
      <Star className="ico-sm" fill={favs.has(l.id) ? 'currentColor' : 'none'} />
    </button>
  );
  const PriceCell = ({ l }) => {
    const p = currentPrice(l);
    return (
      <div className="price-cell">
        {p.sealed ? <b><Lock className="ico-sm" aria-hidden /> ascuns</b> : <b className={p.v ? '' : 'muted'}>{p.v ? money(p.v) : '—'}</b>}
        <div className="sub-line">{p.label}</div>
      </div>
    );
  };
  const perKmCell = (l) => { const p = currentPrice(l).v; return p && l.distanceKm ? (p / l.distanceKm).toFixed(2) : '—'; };

  return (
    <section className="fade-in">
      <div className="page-head">
        <div>
          <h1>{isLoad ? 'Licitații și încărcături' : 'Camioane libere'}</h1>
          <p className="muted small">{filtered.length} din {items.length} anunțuri{demoN ? ` · ${demoN} demonstrative` : ''} · actualizare în timp real</p>
        </div>
        <div className="head-btns">
          <button className={`btn${showMap ? ' primary' : ''}`} aria-pressed={showMap} onClick={() => setShowMap((s) => !s)}><MapIcon className="ico-sm" aria-hidden /> Hartă</button>
          <button className="btn primary" onClick={onAdd}><Plus className="ico-sm" aria-hidden /> {isLoad ? 'Publică marfă' : 'Publică camion'}</button>
        </div>
      </div>

      {showMap && (
        <div className="card" style={{ marginBottom: 12 }}>
          <Suspense fallback={<div className="map sk" />}><RouteMap routes={routes} onSelect={openId} label="Hartă cu rutele filtrate" /></Suspense>
          <p className="map-note">Linii drepte între orașe (distanță estimată, nu traseu rutier). Linia întreruptă rar = poziție aproximativă (oraș necunoscut, centrul țării). Primele {routes.length} rezultate.</p>
        </div>
      )}

      <QuickSearch isLoad={isLoad} f={f} setF={setF} go={go} />

      <div className="card flush">
        <div className="toolbar">
          <button className={`btn filter-toggle${showFilters ? ' primary' : ''}`} aria-expanded={showFilters} aria-controls="filter-panel" onClick={() => setShowFilters((s) => !s)}>
            <Filter className="ico-sm" aria-hidden /> Filtre{activeCount ? ` (${activeCount})` : ''}
          </button>
          <button className={`btn${f.favOnly ? ' primary' : ''}`} aria-pressed={f.favOnly} onClick={() => setF({ ...f, favOnly: !f.favOnly })}><Star className="ico-sm" aria-hidden /> <span className="lbl">Favorite</span> ({favs.size})</button>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortare" style={{ width: 'auto' }}>
            {isLoad && <option value="deadline:asc">Se închid curând</option>}
            <option value="date:asc">{isLoad ? 'Data încărcării' : 'Disponibilitate'}</option>
            <option value="recent:asc">Cele mai noi</option>
            {isLoad && <option value="price:asc">Preț crescător</option>}
            {isLoad && <option value="price:desc">Preț descrescător</option>}
            {isLoad && <option value="distance:asc">Distanță crescătoare</option>}
            {isLoad && <option value="distance:desc">Distanță descrescătoare</option>}
            {isLoad && <option value="perKm:desc">€/km descrescător</option>}
            <option value="weight:desc">{isLoad ? 'Greutate' : 'Capacitate'} descrescătoare</option>
          </select>
          <button className="btn" onClick={doSave} title="Salvează filtrele curente" aria-label="Salvează căutarea"><BookmarkPlus className="ico-sm" aria-hidden /> <span className="lbl">Salvează</span></button>
        </div>
        {showFilters && (
          <div id="filter-panel" className="filter-panel">
            <label className="field"><span className="field-label">{isLoad ? 'Țara de încărcare' : 'Țara curentă'}</span>
              <select value={f.fromC} onChange={set('fromC')}><option value="">Toate</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
            <label className="field"><span className="field-label">{isLoad ? 'Oraș încărcare' : 'Oraș curent'}</span><input value={f.from} onChange={set('from')} placeholder="ex. Cluj" /></label>
            <label className="field"><span className="field-label">{isLoad ? 'Țara de descărcare' : 'Țara destinație'}</span>
              <select value={f.toC} onChange={set('toC')}><option value="">Toate</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
            <label className="field"><span className="field-label">{isLoad ? 'Oraș descărcare' : 'Oraș destinație'}</span><input value={f.to} onChange={set('to')} placeholder="ex. München" /></label>
            <label className="field"><span className="field-label">Tip vehicul</span>
              <select value={f.vehicle} onChange={set('vehicle')}><option value="">Toate</option>{VEHICLE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            {isLoad ? (
              <label className="field"><span className="field-label">Mod de atribuire</span>
                <select value={f.mode} onChange={set('mode')}><option value="">Toate</option><option value="auction">Licitație</option><option value="book">Rezervă acum (preț fix)</option><option value="contact">Doar contact (ex. Facebook)</option></select></label>
            ) : <span />}
            <label className="field"><span className="field-label">{isLoad ? 'Tip încărcătură' : 'Grupaj'}</span>
              <select value={f.space} onChange={set('space')} data-testid="filter-space">{isLoad
                ? <><option value="">Toate</option><option value="complet">Complet (camion întreg)</option><option value="grupaj">Grupaj (parțial)</option></>
                : <><option value="">Toate</option><option value="grupaj">Doar cu loc pentru grupaj</option></>}</select></label>
            <label className="field"><span className="field-label">{isLoad ? 'Încărcare de la' : 'Disponibil de la'}</span><input type="date" value={f.dateFrom} onChange={set('dateFrom')} /></label>
            <label className="field"><span className="field-label">{isLoad ? 'Încărcare până la' : 'Disponibil până la'}</span><input type="date" value={f.dateTo} onChange={set('dateTo')} /></label>
            <label className="field"><span className="field-label">{isLoad ? 'Greutate min. (t)' : 'Capacitate min. (t)'}</span><input inputMode="decimal" value={f.minWeight} onChange={set('minWeight')} placeholder="ex. 5" /></label>
            <label className="field"><span className="field-label">{isLoad ? 'Greutate max. (t)' : 'Capacitate max. (t)'}</span><input inputMode="decimal" value={f.maxWeight} onChange={set('maxWeight')} placeholder="ex. 24" /></label>
            <label className="field"><span className="field-label">Sursă</span>
              <select value={f.source} onChange={set('source')}><option value="">Toate</option><option value="direct">Postate pe platformă</option><option value="fb">Preluate din Facebook</option></select></label>
            <span />
            <div className="actions">
              <label className="check"><input type="checkbox" checked={f.hideExpired} onChange={set('hideExpired')} /> Doar anunțuri disponibile</label>
              <button className="btn small" onClick={() => setF(emptyFilters)}><X className="ico-sm" aria-hidden /> Resetează filtrele</button>
            </div>
          </div>
        )}
        {savedHere.length > 0 && (
          <div className="saved" aria-label="Căutări salvate">
            <Bookmark className="ico-sm muted" aria-hidden />
            {savedHere.map((s) => (
              <span key={s.name} className="row" style={{ gap: 2 }}>
                <button className="chip-btn" onClick={() => { const { kind: _k, ...rest } = s.filters; setF({ ...emptyFilters, ...rest }); }}>{s.name}</button>
                <button className="fav-btn" aria-label={`Șterge căutarea ${s.name}`} onClick={() => setSaved(deleteSearch(uid, s.name))}><Trash2 className="ico-sm" /></button>
              </span>
            ))}
          </div>
        )}

        {loading ? <div style={{ padding: 12 }}><Skeleton rows={8} /></div> : !items.some((l) => l.kind === kind) ? (
          <EmptyState icon={isLoad ? Gavel : Truck} title={isLoad ? 'Încă nu există încărcături publicate' : 'Încă nu există camioane libere publicate'}
            action={<button className="btn small primary" onClick={onAdd}><Plus className="ico-sm" aria-hidden /> {isLoad ? 'Publică prima încărcare' : 'Publică primul camion'}</button>}>
            {isLoad ? 'Încărcăturile noi apar aici în timp real.' : 'Camioanele libere noi apar aici în timp real.'}
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="Niciun anunț nu corespunde filtrelor" action={<button className="btn small" onClick={() => setF(emptyFilters)}>Resetează filtrele</button>}>
            {f.favOnly ? 'Nu ai favorite care să corespundă. Marchează anunțuri cu steaua din listă.' : 'Încearcă alte criterii sau elimină filtrele.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap board">
              <table className="dt">
                <thead>
                  {isLoad ? (
                    <tr>
                      <th aria-label="Favorite" style={{ width: 32 }} />
                      <th>Origine</th><th>Destinație</th>
                      <SortTh k="distance" sort={sort} setSort={setSort} right>Distanță</SortTh>
                      <SortTh k="weight" sort={sort} setSort={setSort} right>Greutate</SortTh>
                      <th>Vehicul</th>
                      <SortTh k="date" sort={sort} setSort={setSort}>Încărcare</SortTh>
                      <SortTh k="price" sort={sort} setSort={setSort} right>Preț curent</SortTh>
                      <SortTh k="perKm" sort={sort} setSort={setSort} right>€/km</SortTh>
                      <SortTh k="bids" sort={sort} setSort={setSort} right>Oferte</SortTh>
                      <SortTh k="deadline" sort={sort} setSort={setSort}>Timp rămas</SortTh>
                      <th className="r"><span className="sr-only">Acțiuni</span></th>
                    </tr>
                  ) : (
                    <tr>
                      <th aria-label="Favorite" style={{ width: 32 }} />
                      <th>Locație</th><th>Destinație dorită</th>
                      <SortTh k="date" sort={sort} setSort={setSort}>Disponibil</SortTh>
                      <th>Vehicul</th>
                      <SortTh k="weight" sort={sort} setSort={setSort} right>Capacitate</SortTh>
                      <th>Firmă / sursă</th><th />
                    </tr>
                  )}
                </thead>
                <tbody>
                  {filtered.map((l) => isLoad ? (
                    <tr key={l.id} data-id={l.id} className={flash.has(l.id) ? 'flash' : ''} {...openOnClick(() => onOpen(l))} aria-label={`${l.fromCity} – ${l.toCity}`}>
                      <td><FavBtn l={l} /></td>
                      <td><div className="route-cell"><Place city={placeLabel(l.fromCity, l.fromPostalCode)} country={l.fromCountry} /><div className="sub-line"><Badges l={l} /></div></div></td>
                      <td><Place city={placeLabel(l.toCity, l.toPostalCode)} country={l.toCountry} /></td>
                      <td className="r num">{l.distanceKm ? `${l.distanceKm} km` : '—'}</td>
                      <td className="r num">{l.weight ? `${l.weight} t` : '—'}</td>
                      <td>{vehicleLabels(l)}</td>
                      <td className="num">{l.loadDate ? fmtShort(l.loadDate) : '—'}</td>
                      <td className="r"><PriceCell l={l} /></td>
                      <td className="r num">{perKmCell(l)}</td>
                      <td className="r num">{isContact(l) ? '—' : (l.bidCount || 0)}</td>
                      <td>{api.biddingOpen(l) ? <Countdown iso={l.bidDeadline} compact /> : <span className="muted small">{isContact(l) ? 'doar contact' : l.status === 'activ' ? (String(l.bidMode).includes('fix') ? 'preț fix' : 'încheiată') : '—'}</span>}</td>
                      <td className="r"><span className="auction-actions">{isAuctionLoad(l) && <AuctionButton l={l} session={session} onOpen={onOpen} />}{!isAuctionLoad(l) && <QuickBid l={l} session={session} go={go} onDone={onChanged} />}</span></td>
                    </tr>
                  ) : (
                    <tr key={l.id} {...openOnClick(() => onOpen(l))}>
                      <td><FavBtn l={l} /></td>
                      <td><div className="route-cell"><Place city={placeLabel(l.locCity, l.locPostalCode)} country={l.locCountry} /><div className="sub-line"><Badges l={l} /></div></div></td>
                      <td>{l.destCity || l.destCountry ? <Place city={placeLabel(l.destCity, l.destPostalCode)} country={l.destCountry} /> : <span className="muted">Oriunde</span>}</td>
                      <td className="num">{l.availDate ? fmtDate(l.availDate) : '—'}</td>
                      <td>{vehicleLabels(l)}</td>
                      <td className="r num">{l.capacity ? `${l.capacity} t` : '—'}</td>
                      <td>{companies[l.carrierId]?.name || (l.source === 'facebook' ? <span className="muted">Facebook{l.sourceGroup ? ` · ${l.sourceGroup}` : ''}</span> : '—')}</td>
                      <td className="r"><button className="btn small">Detalii</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="board-cards">
              {filtered.map((l) => {
                const p = currentPrice(l);
                return (
                  <article key={l.id} className={`lcard${flash.has(l.id) ? ' flash' : ''}`} {...openOnClick(() => onOpen(l))}>
                    <div className="top lc-top">
                      <div className="lc-route">
                        <div className="lc-stop"><span className="lc-dot from" aria-hidden />{isLoad ? <Place city={placeLabel(l.fromCity, l.fromPostalCode)} country={l.fromCountry} /> : <Place city={placeLabel(l.locCity, l.locPostalCode)} country={l.locCountry} />}</div>
                        <div className="lc-stop"><span className="lc-dot to" aria-hidden />{isLoad ? <Place city={placeLabel(l.toCity, l.toPostalCode)} country={l.toCountry} /> : <Place city={l.destCity ? placeLabel(l.destCity, l.destPostalCode) : 'Oriunde'} country={l.destCountry} />}</div>
                      </div>
                      {isLoad && (p.v || p.sealed) ? <div className="lc-price"><b>{p.sealed ? 'ascuns' : money(p.v)}</b><span>{p.label}</span></div> : null}
                      <FavBtn l={l} />
                    </div>
                    <div className="facts">
                      {isLoad && l.distanceKm ? <span><RouteIcon className="ico-sm" aria-hidden />{l.distanceKm} km</span> : null}
                      <span><Weight className="ico-sm" aria-hidden />{(isLoad ? l.weight : l.capacity) ? `${isLoad ? l.weight : l.capacity} t` : '—'}</span>
                      <span><Truck className="ico-sm" aria-hidden />{vehicleLabels(l)}</span>
                      <span><CalendarDays className="ico-sm" aria-hidden />{isLoad ? fmtShort(l.loadDate) : fmtDate(l.availDate)}</span>
                    </div>
                    <div className="badges"><Badges l={l} /></div>
                    {isLoad && (
                      <div className="bottom">
                        <span className="muted small lc-sum">{isContact(l)
                          ? (p.v ? `preț cerut${l.distanceKm ? ` · ${(p.v / l.distanceKm).toFixed(2)} €/km` : ''}` : 'Preț negociabil')
                          : !l.bidCount ? 'Fără oferte încă' : `${l.bidCount} ${l.bidCount === 1 ? 'ofertă' : 'oferte'}${p.v && l.distanceKm ? ` · ${(p.v / l.distanceKm).toFixed(2)} €/km` : ''}`}</span>
                        <div className="lcard-act">
                          {api.biddingOpen(l) && <Countdown iso={l.bidDeadline} compact />}
                          {isAuctionLoad(l) && <AuctionButton l={l} session={session} onOpen={onOpen} />}
                          {!isAuctionLoad(l) && <QuickBid l={l} session={session} go={go} onDone={onChanged} />}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            <div className="board-foot">
              <span>{filtered.length} rezultate · favoritele și căutările salvate sunt păstrate doar în acest browser</span>
              {demoN > 0 && <span className="row"><DemoBadge /> {demoN} anunțuri fictive pentru demonstrație</span>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
