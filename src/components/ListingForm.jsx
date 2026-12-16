import { TrendingUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ListingFields from './ListingFields';
import { emptyFor, validate, normalizeFields } from '../validation';
import { estimateKm } from '../data/geo';
import { laneInsights, getContactDefaults, getListingContact } from '../data/api';
import { fillEmptyContacts } from '../data/contact-prefill';
import { money } from './ui';
import { Button } from './kit';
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
    <div className="alert info-alert insight-inline flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-[13px] text-fg-2">
      <span><TrendingUp className="mr-1 inline size-4 align-[-3px] text-info" aria-hidden /> Media pieței pe rută: <b className="font-mono tnum text-fg">{ins.avgPerKm.toFixed(2)} €/km</b> → aprox. <b className="font-mono tnum text-fg">{money(ins.suggested)}</b> ({ins.basis}; include date demonstrative).</span>
      {String(values.bidMode).includes('fix') && <Button type="button" size="sm" className="btn small" onClick={() => setValues((v) => ({ ...v, bookNowPrice: String(ins.suggested) }))}>Folosește ca preț „Rezervă acum”</Button>}
    </div>
  ) : null;

  const title = `${editing ? 'Editează' : 'Adaugă'} ${kind === 'load' ? 'încărcare' : 'camion liber'}`;
  return (
    <form className="form-card mx-auto grid max-w-4xl gap-5 max-lg:pb-24" onSubmit={submit} noValidate>
      <div>
        <h2 className="font-display text-[24px] font-semibold tracking-[-0.03em]">{title}</h2>
        {kind === 'load' && <p className="mt-1.5 max-w-2xl text-[14px] text-muted">Publici marfa ta (orice firmă poate publica încărcări): transportatorii verificați trimit oferte până la termen sau rezervă instant la prețul fix.</p>}
      </div>
      {Object.keys(errors).length > 0 && <div className="alert error-alert rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-[13.5px] font-medium text-bad" role="alert">Verifică câmpurile marcate cu roșu.</div>}
      <ListingFields kind={kind} values={values} errors={errors} onChange={change} auction={kind === 'load'} auctionExtra={insightBox} contactHint={editing ? '' : contactHint} />
      <div className="form-actions sticky bottom-[76px] z-20 -mx-4 flex flex-col-reverse gap-2 border-t border-line bg-bg/90 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none lg:bottom-0">
        <Button type="button" className="max-sm:h-11" onClick={onCancel}>Anulează</Button>
        <Button type="submit" variant="primary" className="btn primary max-sm:h-11">{editing ? 'Salvează modificările' : 'Publică anunțul'}</Button>
      </div>
    </form>
  );
}
