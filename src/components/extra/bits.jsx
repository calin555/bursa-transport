// CargoExtra – componente mici comune (câmpuri, statusuri, prețuri, alegerea localității).
import { KNOWN_CITIES, coordsOf, countryOfCity } from '../../data/geo';
import { useEffect, useRef, useState } from 'react';
import { Bike, Briefcase, CircleCheck, FileText, Gift, Hammer, Package, Shirt, Smartphone, Wrench } from 'lucide-react';
import { money } from '../ui';
import { lookupPlace, rememberPlace, searchPlaces } from '../../data/extra/geocode';
import { PARCEL_STATUS, ORDER_STATUS } from '../../data/extra/status';
import { categoryHue } from '../../data/extra/constants';

export const CX_CITY_LIST = 'cx-cities';
const CITY_OPTIONS = KNOWN_CITIES.filter((c) => countryOfCity(c));
export const CityList = () => (
  <datalist id={CX_CITY_LIST}>{CITY_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
);
// localitate → { name, country, lat, lon } sau null dacă nu avem coordonate
export function placeOf(name) {
  const n = String(name || '').trim();
  const c = coordsOf(n);
  const country = countryOfCity(n);
  if (c?.exact && country) return { name: n, country, lat: c.pos[0], lon: c.pos[1] };
  const k = lookupPlace(n);
  return k ? { name: n, country: k.country, region: k.region || '', lat: k.lat, lon: k.lon } : null;
}

export function Field({ label, error, children, required, hint, wide }) {
  return (
    <label className={`field${wide ? ' wide' : ''}${error ? ' has-error' : ''}`}>
      <span className="field-label">{label}{required && <b className="req"> *</b>}</span>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="error">{error}</span>}
    </label>
  );
}

export function CityInput({ value, onChange, ...rest }) {
  const known = !value || !!placeOf(value);
  const [state, setState] = useState({ q: '', status: 'idle', items: [] }); // idle | loading | ok | error
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const ctl = useRef(null);
  useEffect(() => {
    const q = String(value || '').trim();
    ctl.current?.abort();
    if (q.length < 3 || placeOf(q)) { setState({ q, status: 'idle', items: [] }); return undefined; }
    setState({ q, status: 'loading', items: [] });
    const c = new AbortController(); ctl.current = c;
    const t = setTimeout(async () => {
      try { const items = await searchPlaces(q, { signal: c.signal }); if (!c.signal.aborted) { setState({ q, status: 'ok', items }); setHi(-1); } }
      catch (e) { if (!c.signal.aborted) setState({ q, status: 'error', items: [] }); }
    }, 400);
    return () => { clearTimeout(t); c.abort(); };
  }, [value]);
  const pick = (pl) => { rememberPlace(pl); onChange(pl.name); setOpen(false); };
  const showList = !known && open && state.q === String(value || '').trim();
  const onKey = (e) => {
    if (!showList || state.status !== 'ok' || !state.items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % state.items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h <= 0 ? state.items.length - 1 : h - 1)); }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(state.items[hi]); }
    else if (e.key === 'Escape') setOpen(false);
  };
  return (
    <>
      <input list={CX_CITY_LIST} value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        autoComplete="off" role="combobox" aria-expanded={showList && state.items.length > 0} aria-autocomplete="list" {...rest} />
      {!known && showList && (
        <div className="cx-suggest">
          {state.status === 'loading' && <span className="hint" role="status">Se caută…</span>}
          {state.status === 'error' && <span className="hint" role="alert">Nu am putut căuta localitatea. Încearcă un oraș apropiat din listă.</span>}
          {state.status === 'ok' && !state.items.length && <span className="hint">Nicio localitate găsită. Încearcă un oraș apropiat din listă.</span>}
          {state.items.length > 0 && (
            <ul role="listbox" aria-label="Localități găsite">
              {state.items.map((pl, i) => (
                <li key={`${pl.name}${pl.country}${pl.region}`} role="option" aria-selected={i === hi}>
                  <button type="button" className={i === hi ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(pl)}>{pl.name} — {pl.region ? `${pl.region}, ` : ''}{pl.country}</button>
                </li>
              ))}
            </ul>
          )}
          {state.status !== 'idle' && <span className="hint small">Căutare: © OpenStreetMap</span>}
        </div>
      )}
      {!known && !showList && <span className="hint">Alege o localitate din listă (avem nevoie de coordonate pentru potrivirea pe traseu).</span>}
    </>
  );
}

const TONE = { ok: 'good', warn: 'mid', danger: 'bad', info: 'info', muted: '' };
export function ParcelStatus({ s }) {
  const st = PARCEL_STATUS[s];
  return <span className={`chip ${TONE[st?.tone] || ''}`}>{st?.label || 'nespecificat'}</span>;
}
export function OrderStatus({ s }) {
  const st = ORDER_STATUS[s];
  return <span className={`chip ${TONE[st?.tone] || ''}`}>{st?.label || 'nespecificat'}</span>;
}
export const ScoreChip = ({ score }) => <span className={`chip ${score >= 70 ? 'good' : score >= 40 ? 'mid' : 'bad'}`} title="Scor de compatibilitate 0–100">{score}/100</span>;

export function PriceSplit({ split, label = 'Preț total' }) {
  if (!split) return null;
  return (
    <div className="stat-rows cx-split">
      <div><span>{label}</span><b>{money(split.price)}</b></div>
      <div><span>Comision platformă{split.promo ? ' (promoție)' : ` (${split.pct}%)`}</span><b>{money(split.commission)}</b></div>
      <div><span>Net transportator</span><b>{money(split.net)}</b></div>
    </div>
  );
}

export const fmtDate = (d) => (d ? new Date(String(d).length <= 10 ? d + 'T12:00:00' : d).toLocaleDateString('ro-RO', { day: '2-digit', month: 'short' }) : 'nespecificat');
export const fmtDT = (d) => (d ? new Date(d).toLocaleString('ro-RO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'nespecificat');
export const routeLabel = (r) => (r ? (r.waypoints?.length ? r.waypoints.map((w) => w.name).join(' – ') : `${r.fromCity || 'nespecificat'} – ${r.toCity || 'nespecificat'}`) : 'nespecificat');
export const parcelLabel = (p) => (p ? `${p.fromCity || 'nespecificat'} → ${p.toCity || 'nespecificat'}` : 'nespecificat');
export const nav = (sub = '') => { location.hash = '#/extra' + (sub ? '/' + sub : ''); };

export const DemoNote = () => <span className="badge demo" title="Date demonstrative – nu sunt tranzacții reale">Date demonstrative</span>;
export const LegalNote = () => (
  <p className="hint">Model provizoriu de comandă – necesită validare juridică înainte de activarea comercială. Plata prin platformă nu este încă activă.</p>
);

// nume de șofer → profilul public (doar când avem id-ul utilizatorului, adică pentru utilizatori autentificați)
export function ProfileLink({ userId, name, className = 'link' }) {
  const label = name || 'Șofer';
  if (!userId) return <>{label}</>;
  return <button type="button" className={className} onClick={() => nav('utilizator/' + userId)}>{label}</button>;
}

const CAT_ICONS = { documente: FileText, haine: Shirt, bagaje: Briefcase, cadouri: Gift, piese_auto: Wrench, biciclete: Bike, electronice: Smartphone, scule: Hammer };
// insignă rotundă colorată cu iconița categoriei
export function CatBadge({ category, size = 40 }) {
  const Icon = CAT_ICONS[category] || Package;
  return <span className="cx-cat" style={{ '--cc': `hsl(${categoryHue(category)} 62% 46%)`, width: size, height: size }} aria-hidden><Icon /></span>;
}

// ecran de succes după publicare
export function PublishedScreen({ title, text, actions }) {
  return (
    <section className="card cx-done" role="status">
      <span className="cx-done-ico" aria-hidden><CircleCheck /></span>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <div className="cx-done-actions">{actions}</div>
    </section>
  );
}
