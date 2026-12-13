// CargoExtra – componente mici comune (câmpuri, statusuri, prețuri, alegerea localității).
import { KNOWN_CITIES, coordsOf, countryOfCity } from '../../data/geo';
import { money } from '../ui';
import { PARCEL_STATUS, ORDER_STATUS } from '../../data/extra/status';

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
  if (!c?.exact || !country) return null;
  return { name: n, country, lat: c.pos[0], lon: c.pos[1] };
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
  return (
    <>
      <input list={CX_CITY_LIST} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" {...rest} />
      {!known && <span className="hint">Alege o localitate din listă (avem nevoie de coordonate pentru potrivirea pe traseu).</span>}
    </>
  );
}

const TONE = { ok: 'good', warn: 'mid', danger: 'bad', info: '', muted: '' };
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
