import { useMemo, useState } from 'react';
import { COUNTRIES, VEHICLE_TYPES, countryName, vehicleLabel } from '../data/constants';
import { norm } from '../utils';
import { isExpired } from '../validation';
import ListingCard from './ListingCard';

const emptyFilters = { q: '', from: '', to: '', dateFrom: '', dateTo: '', vehicle: '', maxWeight: '', source: '', mode: '', hideExpired: true };

const placeHay = (city, c) => norm(`${city} ${c} ${countryName(c)}`);

export default function ListingsPage({ kind, items, onOpen, onAdd, companies = {} }) {
  const isLoad = kind === 'load';
  const [f, setF] = useState(emptyFilters);
  const [sort, setSort] = useState(kind === 'load' ? 'deadline' : 'date');
  const [showFilters, setShowFilters] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const filtered = useMemo(() => {
    const q = norm(f.q), from = norm(f.from), to = norm(f.to);
    const mw = f.maxWeight === '' ? null : Number(String(f.maxWeight).replace(',', '.'));
    const list = items.filter((l) => {
      const date = isLoad ? l.loadDate : l.availDate;
      const weight = isLoad ? l.weight : l.capacity;
      const fromHay = isLoad ? placeHay(l.fromCity, l.fromCountry) : placeHay(l.locCity, l.locCountry);
      const toHay = isLoad ? placeHay(l.toCity, l.toCountry) : placeHay(l.destCity, l.destCountry);
      if (from && !fromHay.includes(from)) return false;
      if (to && !toHay.includes(to) && !(!isLoad && !l.destCity)) return false;
      if (f.dateFrom && date < f.dateFrom) return false;
      if (f.dateTo && date > f.dateTo) return false;
      if (f.vehicle && l.vehicleType !== f.vehicle) return false;
      if (mw != null && !Number.isNaN(mw) && Number(weight) > mw) return false;
      if (f.source === 'fb' && l.source !== 'facebook') return false;
      if (f.source === 'direct' && l.source === 'facebook') return false;
      if (f.hideExpired && (isExpired(l) || (isLoad && l.status && l.status !== 'activ'))) return false;
      if (isLoad && f.mode) {
        const contact = l.bidMode === 'contact' || l.source === 'facebook';
        if (f.mode === 'auction' && !(String(l.bidMode).includes('licitatie') && !contact)) return false;
        if (f.mode === 'book' && !(String(l.bidMode).includes('fix') && !contact)) return false;
        if (f.mode === 'contact' && !contact) return false;
      }
      if (q) {
        const hay = norm([fromHay, toHay, l.contactName, l.notes, vehicleLabel(l.vehicleType), l.sourceGroup].join(' '));
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const dateOf = (l) => (isLoad ? l.loadDate : l.availDate) || '9999';
    const wOf = (l) => Number(isLoad ? l.weight : l.capacity) || 0;
    const cmp = {
      date: (a, b) => dateOf(a).localeCompare(dateOf(b)),
      recent: (a, b) => b.createdAt - a.createdAt,
      weightAsc: (a, b) => wOf(a) - wOf(b),
      weightDesc: (a, b) => wOf(b) - wOf(a),
      priceAsc: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
      priceDesc: (a, b) => (b.price ?? -1) - (a.price ?? -1),
      deadline: (a, b) => { const dl = (x) => { const t = Date.parse(x.bidDeadline); return t > Date.now() ? t : 9e15; }; return dl(a) - dl(b) || dateOf(a).localeCompare(dateOf(b)); },
      perKmDesc: (a, b) => ((b.bestBid || b.bookNowPrice || b.price || 0) / (b.distanceKm || 1e9)) - ((a.bestBid || a.bookNowPrice || a.price || 0) / (a.distanceKm || 1e9)),
    }[sort];
    return [...list].sort(cmp);
  }, [items, f, sort, isLoad]);

  const activeCount = Object.entries(f).filter(([k, v]) => v !== '' && !(k === 'hideExpired' && v === true) && k !== 'q').length;

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>{isLoad ? 'Încărcături' : 'Camioane libere'}</h1>
          <p className="muted">{filtered.length} din {items.length} anunțuri</p>
        </div>
        <button className="btn primary" onClick={onAdd}>＋ {isLoad ? 'Adaugă încărcare' : 'Adaugă camion'}</button>
      </div>

      <div className="card filters">
        <div className="filters-top">
          <input className="search" type="search" placeholder="🔍 Caută (oraș, țară, contact, observații…)" value={f.q} onChange={set('q')} />
          <button className="btn filter-toggle" onClick={() => setShowFilters((s) => !s)}>
            Filtre{activeCount ? ` (${activeCount})` : ''} {showFilters ? '▴' : '▾'}
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortare">
            <option value="date">Sortare: {isLoad ? 'data încărcării' : 'disponibilitate'}</option>
            <option value="recent">Sortare: cele mai noi</option>
            <option value="weightDesc">Sortare: {isLoad ? 'greutate' : 'capacitate'} ↓</option>
            <option value="weightAsc">Sortare: {isLoad ? 'greutate' : 'capacitate'} ↑</option>
            {isLoad && <option value="priceAsc">Sortare: preț ↑</option>}
            {isLoad && <option value="priceDesc">Sortare: preț ↓</option>}
            {isLoad && <option value="deadline">Sortare: licitații care se închid curând</option>}
            {isLoad && <option value="perKmDesc">Sortare: €/km ↓</option>}
          </select>
        </div>
        <div className={`filters-grid${showFilters ? ' open' : ''}`}>
          <label className="field"><span className="field-label">{isLoad ? 'De la (oraș/țară)' : 'Locația curentă'}</span><input value={f.from} onChange={set('from')} placeholder="ex. Cluj sau RO" list="country-names" /></label>
          <label className="field"><span className="field-label">{isLoad ? 'Până la (oraș/țară)' : 'Destinație'}</span><input value={f.to} onChange={set('to')} placeholder="ex. Germania" list="country-names" /></label>
          <label className="field"><span className="field-label">{isLoad ? 'Încărcare de la' : 'Disponibil de la'}</span><input type="date" value={f.dateFrom} onChange={set('dateFrom')} /></label>
          <label className="field"><span className="field-label">{isLoad ? 'Încărcare până la' : 'Disponibil până la'}</span><input type="date" value={f.dateTo} onChange={set('dateTo')} /></label>
          <label className="field"><span className="field-label">Tip vehicul</span>
            <select value={f.vehicle} onChange={set('vehicle')}>
              <option value="">Toate</option>
              {VEHICLE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">{isLoad ? 'Greutate max. (t)' : 'Capacitate max. (t)'}</span><input inputMode="decimal" value={f.maxWeight} onChange={set('maxWeight')} placeholder="ex. 24" /></label>
          <label className="field"><span className="field-label">Sursă</span>
            <select value={f.source} onChange={set('source')}>
              <option value="">Toate</option>
              <option value="direct">Postate pe platformă</option>
              <option value="fb">Preluate din Facebook</option>
            </select>
          </label>
          {isLoad && (
            <label className="field"><span className="field-label">Mod de atribuire</span>
              <select value={f.mode} onChange={set('mode')}>
                <option value="">Toate</option>
                <option value="auction">Licitație</option>
                <option value="book">Rezervă acum (preț fix)</option>
                <option value="contact">Doar contact (ex. Facebook)</option>
              </select>
            </label>
          )}
          <label className="check"><input type="checkbox" checked={f.hideExpired} onChange={set('hideExpired')} /> Doar anunțuri disponibile</label>
          <button className="btn small" onClick={() => setF(emptyFilters)}>Resetează filtrele</button>
        </div>
        <datalist id="country-names">{COUNTRIES.map(([c, n]) => <option key={c} value={n} />)}</datalist>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty">Niciun anunț nu corespunde filtrelor.<br /><button className="btn small" onClick={() => setF(emptyFilters)}>Resetează filtrele</button></div>
      ) : (
        <div className="list">{filtered.map((l) => <ListingCard key={l.id} l={l} onOpen={onOpen} company={companies[isLoad ? l.shipperId : l.carrierId]} />)}</div>
      )}
    </section>
  );
}
