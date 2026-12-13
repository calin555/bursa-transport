import { TrendingUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ListingFields from './ListingFields';
import { emptyFor, validate, normalizeFields } from '../validation';
import { estimateKm } from '../data/geo';
import { laneInsights, getContactDefaults, getListingContact } from '../data/api';
import { fillEmptyContacts } from '../data/contact-prefill';
import { money } from './ui';
import { vehicleTypesOf } from '../data/constants';

const localDT = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function ListingForm({ kind, initial, onSave, onCancel }) {
  const editing = !!initial;
  const [values, setValues] = useState(() => {
    const base = { ...emptyFor(kind), ...(initial || {}) };
    // anunțuri vechi / din feed au doar vehicleType: îl transformăm în listă
    base.vehicleTypes = vehicleTypesOf(initial || {});
    base.vehicleType = base.vehicleTypes[0] || '';
    if (kind === 'load') {
      base.price = initial?.price == null ? '' : String(initial.price);
      base.bookNowPrice = initial?.bookNowPrice == null ? '' : String(initial.bookNowPrice);
      base.distanceKm = initial?.distanceKm == null ? '' : String(initial.distanceKm);
      base.paymentTerms = initial?.paymentTerms == null ? '30' : String(initial.paymentTerms);
      base.bidMode = initial?.bidMode || 'licitatie';
      base.auctionVisibility = initial?.auctionVisibility || 'public';
      base.autoAward = !!initial?.autoAward;
      base.minDecrement = initial?.minDecrement == null ? '10' : String(initial.minDecrement);
      base.bidDeadline = initial?.bidDeadline ? localDT(new Date(initial.bidDeadline)) : localDT(new Date(Date.now() + 24 * 3600e3));
    }
    return base;
  });
  const [errors, setErrors] = useState({});
  const [ins, setIns] = useState(null);
  const [contactHint, setContactHint] = useState('');
  const touched = useRef({});   // câmpurile de contact în care utilizatorul a scris / șters: nu le mai precompletăm

  // Contact precompletat: formular nou = profilul firmei → ultimele date salvate → ultimul anunț publicat.
  // Editare = contactul salvat al anunțului (listele nu îl includ la încărcări); doar câmpurile goale, niciodată suprascrise.
  useEffect(() => {
    let alive = true;
    const apply = (c, hint) => {
      if (!alive || !c) return;
      setValues((v) => {
        const next = fillEmptyContacts(v, c, touched.current);
        if (next !== v && hint) setContactHint(hint);
        return next;
      });
    };
    if (editing) {
      if (!String(initial?.contactName || '').trim() || !String(initial?.phone || '').trim()) {
        getListingContact(initial).then((c) => apply(c, '')).catch(() => {});
      }
    } else {
      getContactDefaults().then((c) => apply(c, 'Precompletat automat din profilul companiei (poți modifica dacă e nevoie)')).catch(() => {});
    }
    return () => { alive = false; };
  }, []); // eslint-disable-line
  const change = (v) => {
    for (const k of ['contactName', 'phone']) if (v[k] !== values[k]) touched.current[k] = true;
    setValues({ ...v, _autoKm: v.distanceKm !== values.distanceKm ? false : values._autoKm });
  };

  // distanța estimată + tariful mediu pe rută
  useEffect(() => {
    if (kind !== 'load') return;
    const est = estimateKm(values.fromCity.trim(), values.toCity.trim());
    if (est && (!values.distanceKm || values._autoKm)) setValues((v) => ({ ...v, distanceKm: String(est), _autoKm: true }));
    const km = Number(values.distanceKm) || est;
    if (km && values.vehicleType) {
      laneInsights({ fromCity: values.fromCity.trim(), toCity: values.toCity.trim(), fromCountry: values.fromCountry, toCountry: values.toCountry, vehicleType: values.vehicleType, distanceKm: km }).then(setIns);
    } else setIns(null);
  }, [kind, values.fromCity, values.toCity, values.vehicleType, values.distanceKm, values.fromCountry, values.toCountry]); // eslint-disable-line

  const submit = (e) => {
    e.preventDefault();
    const errs = validate(kind, values);
    setErrors(errs);
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => document.querySelector('.has-error input, .has-error select, .has-error button')?.focus());
      return;
    }
    const { _autoKm, ...clean } = values;
    onSave(normalizeFields(kind, clean));
  };

  const insightBox = ins && values.loadType !== 'grupaj' ? (
    <div className="alert info-alert insight-inline">
      <span><TrendingUp className="ico-sm" aria-hidden style={{ verticalAlign: -2 }} /> Media pieței pe rută: <b>{ins.avgPerKm.toFixed(2)} €/km</b> → aprox. <b>{money(ins.suggested)}</b> ({ins.basis}; include date demonstrative).</span>
      {String(values.bidMode).includes('fix') && <button type="button" className="btn small" onClick={() => setValues((v) => ({ ...v, bookNowPrice: String(ins.suggested) }))}>Folosește ca preț „Rezervă acum”</button>}
    </div>
  ) : null;

  const title = `${editing ? 'Editează' : 'Adaugă'} ${kind === 'load' ? 'încărcare' : 'camion liber'}`;
  return (
    <form className="card form-card" onSubmit={submit} noValidate>
      <h2>{title}</h2>
      {kind === 'load' && <p className="muted">Publici marfa ta (orice firmă poate publica încărcări): transportatorii verificați trimit oferte până la termen sau rezervă instant la prețul fix.</p>}
      {Object.keys(errors).length > 0 && <div className="alert error-alert">Verifică câmpurile marcate cu roșu.</div>}
      <ListingFields kind={kind} values={values} errors={errors} onChange={change} auction={kind === 'load'} auctionExtra={insightBox} contactHint={editing ? '' : contactHint} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Anulează</button>
        <button type="submit" className="btn primary">{editing ? 'Salvează modificările' : 'Publică anunțul'}</button>
      </div>
    </form>
  );
}
