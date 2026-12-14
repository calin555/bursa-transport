// CargoExtra – formulare: profil, publicare traseu (șofer), publicare colet (client).
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpDown, Bike, Briefcase, Calendar, CalendarDays, Check, ChevronDown, ChevronUp, FileText, Gift, Hammer, Package, Plus, Shirt, ShieldCheck, Smartphone, Sun, Trash2, Wrench, Zap } from 'lucide-react';
import * as api from '../../data/api';
import { money } from '../ui';
import { CityInput, Field, LegalNote, PriceSplit, nav, placeOf } from './bits';
import { CATEGORIES, CATEGORIES_PRIMARY, CATEGORY_HINTS, CATEGORY_IDS, DATE_PRESETS, SIZE_PRESETS, datePreset, defaultDeliverBy, firstStepOfErrors, sizePresetOf, todayIso, DETOUR_OPTIONS, EXTRA_VEHICLES, LANGUAGES, MAX_LANGUAGES, ROLES, VERIFICATION, forbiddenTerms, isDriverRole, validateParcel, validateRoute, volumeL } from '../../data/extra/constants';
import { estimatePrice, splitPrice } from '../../data/extra/pricing';
import { buildRoutePath, routingConfigured } from '../../data/extra/routing';
import { densify, haversineKm, ROAD_FACTOR } from '../../data/extra/geometry';

const ExtraMap = lazy(() => import('./ExtraMap'));
const localDT = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const focusError = () => requestAnimationFrame(() => document.querySelector('.cx .has-error input, .cx .has-error select, .cx .has-error textarea, .cx .has-error button')?.focus());

export function ProfileForm({ profile, session, say, reason, onDone }) {
  const [role, setRole] = useState(profile?.role || (session.companyId ? 'firma_expeditor' : 'persoana_expeditor'));
  const [name, setName] = useState(profile?.displayName || '');
  const [note, setNote] = useState('');
  const initialLangs = useMemo(() => (Array.isArray(profile?.languages) ? profile.languages : []), [profile?.languages]);
  const [langs, setLangs] = useState(initialLangs);
  const [busy, setBusy] = useState(false);
  const toggleLang = (code) => setLangs((cur) => (cur.includes(code) ? cur.filter((c) => c !== code) : cur.length >= MAX_LANGUAGES ? cur : [...cur, code]));
  const save = async (e) => {
    e.preventDefault();
    if (String(name).trim().length < 2) { say('Scrie numele afișat (ex. Andrei P.).', 'err'); return; }
    setBusy(true);
    try {
      await api.extraUpsertProfile(role, name);
      if (langs.length !== initialLangs.length || langs.some((c) => !initialLangs.includes(c))) await api.extraSetLanguages(langs);
      say('Profil CargoExtra salvat', 'ok'); await onDone?.(); } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };
  const verify = async () => {
    setBusy(true);
    try { await api.extraRequestVerification(note); say('Cererea de verificare a fost trimisă', 'ok'); await onDone?.(); } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };
  return (
    <form className="card narrow" onSubmit={save}>
      <h2>Profil CargoExtra</h2>
      {reason && <div className="alert info-alert">{reason}</div>}
      <p className="muted small">Același cont ca pe CargoBursa. Ratingurile și statisticile CargoExtra sunt separate.</p>
      <div className="form-grid">
        <Field label="Rolul tău" required wide>
          <select value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map(([k, l]) => <option key={k} value={k} disabled={(k === 'firma_expeditor' || k === 'firma_transport') && !session.companyId}>{l}{(k === 'firma_expeditor' || k === 'firma_transport') && !session.companyId ? ' (necesită firmă înregistrată)' : ''}</option>)}</select>
        </Field>
        <Field label="Nume afișat" required hint="Prenume și inițiala numelui (ex. Andrei P.), fără cifre, e-mail sau linkuri. Nu afișăm telefonul sau numele complet." wide>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </Field>
        <div className="field wide">
          <span className="field-label" id="cx-langs-l">Limbi vorbite <span className="muted small">({langs.length}/{MAX_LANGUAGES})</span></span>
          <div className="cx-pp-chips" role="group" aria-labelledby="cx-langs-l">
            {LANGUAGES.map(([code, label, flag]) => {
              const on = langs.includes(code);
              return <button key={code} type="button" className={`cx-pp-chip tog${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && langs.length >= MAX_LANGUAGES} onClick={() => toggleLang(code)}><span aria-hidden>{flag}</span> {label}</button>;
            })}
          </div>
          <span className="hint">Opțional – apar pe profilul tău public, ca să te poți înțelege ușor cu clienții.</span>
        </div>
        {profile?.verification === 'verificat' && name.trim() !== profile.displayName && <div className="alert">Dacă schimbi numele afișat, profilul trebuie verificat din nou.</div>}
      </div>
      {role === 'sofer_angajat' && <p className="hint">Șoferii angajați au nevoie de autorizarea scrisă a firmei care exploatează vehiculul. Trimite-o la verificare; un administrator o confirmă.</p>}
      <div className="form-actions"><button className="btn primary" disabled={busy}>Salvează profilul</button></div>
      {profile && isDriverRole(profile.role) && (
        <div className="stack">
          <h3>Verificare șofer</h3>
          <p className="small">Stare: <b>{VERIFICATION[profile.verification] || 'nespecificat'}</b>{profile.employerAuthorized ? ' · autorizare angajator confirmată' : ''}{profile.verificationNote ? ` · ${profile.verificationNote}` : ''}</p>
          <p className="hint">Verificăm identitatea, telefonul, documentele și dreptul de a efectua transportul (licență/autorizare, asigurare, acordul angajatorului). Trimite documentele prin Contact sau din secțiunea Activare; aici descrie ce ai trimis.</p>
          {profile.verification !== 'verificat' && profile.verification !== 'in_verificare' && (
            <div className="row"><input className="grow" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="ex. Am trimis permisul, atestatul și autorizarea firmei" aria-label="Notă pentru verificare" />
              <button type="button" className="btn" disabled={busy} onClick={verify}>Cere verificarea</button></div>
          )}
        </div>
      )}
    </form>
  );
}

const emptyRoute = () => {
  const dep = new Date(Date.now() + 24 * 3600e3); dep.setMinutes(0, 0, 0);
  return {
    waypoints: [{ name: '' }, { name: '' }], departAt: localDT(dep), arriveAt: '', vehicleType: 'duba', spaceNote: '',
    maxWeightKg: '200', maxVolumeL: '1500', maxLengthCm: '200', maxWidthCm: '120', maxHeightCm: '120',
    acceptedCategories: CATEGORY_IDS.filter((c) => c !== 'biciclete'), maxDetourKm: 10, pickupAtAddress: true, deliveryAtAddress: true, meetAtParking: true,
    minPriceEur: '10', recurrence: 'none', recurrenceUntil: '', favorite: false,
  };
};

export function RouteForm({ say, reload }) {
  const [f, setF] = useState(emptyRoute);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const wps = f.waypoints.map((w) => ({ name: w.name, ...(placeOf(w.name) || {}) }));
  const known = wps.filter((w) => Number.isFinite(w.lat));
  const preview = useMemo(() => (known.length >= 2 ? densify(known.map((w) => [w.lat, w.lon]), 25) : []), [JSON.stringify(known)]); // eslint-disable-line
  const km = preview.length > 1 ? Math.round(preview.slice(1).reduce((s, p, i) => s + haversineKm(preview[i], p), 0) * ROAD_FACTOR) : 0;
  // sosire sugerată: ~65 km/h medie + pauze legale (aprox. 11 h odihnă la fiecare 9 h de condus)
  useEffect(() => {
    if (!km || f.arriveAt || !f.departAt) return;
    const driveH = km / 65, restH = Math.floor(driveH / 9) * 11 + Math.floor(driveH / 4.5) * 0.75;
    setF((s) => ({ ...s, arriveAt: localDT(new Date(+new Date(s.departAt) + (driveH + restH) * 3600e3)) }));
  }, [km]); // eslint-disable-line
  const setWp = (i, name) => setF((s) => ({ ...s, waypoints: s.waypoints.map((w, j) => (j === i ? { name } : w)) }));
  const addWp = () => setF((s) => (s.waypoints.length >= 12 ? s : { ...s, waypoints: [...s.waypoints.slice(0, -1), { name: '' }, s.waypoints.at(-1)] }));
  const rmWp = (i) => setF((s) => ({ ...s, waypoints: s.waypoints.filter((_, j) => j !== i) }));
  const toggleCat = (c) => setF((s) => ({ ...s, acceptedCategories: s.acceptedCategories.includes(c) ? s.acceptedCategories.filter((x) => x !== c) : [...s.acceptedCategories, c] }));

  const submit = async (e) => {
    e.preventDefault();
    const clean = { ...f, waypoints: wps.filter((w) => w.name) };
    const errs = validateRoute(clean);
    setErrors(errs);
    if (Object.keys(errs).length) { focusError(); return; }
    setBusy(true);
    try {
      const geo = await buildRoutePath(clean.waypoints);
      const first = clean.waypoints[0], last = clean.waypoints.at(-1);
      const r = await api.extraPublishRoute({
        fromCity: first.name, fromCountry: first.country, toCity: last.name, toCountry: last.country,
        waypoints: clean.waypoints.map(({ name, country, lat, lon }) => ({ name, country, lat, lon })), path: geo.path, routeSource: geo.source,
        departAt: new Date(f.departAt).toISOString(), arriveAt: new Date(f.arriveAt).toISOString(), vehicleType: f.vehicleType, spaceNote: f.spaceNote.trim() || null,
        maxWeightKg: +f.maxWeightKg, maxVolumeL: +f.maxVolumeL, maxLengthCm: +f.maxLengthCm, maxWidthCm: +f.maxWidthCm, maxHeightCm: +f.maxHeightCm,
        acceptedCategories: f.acceptedCategories, maxDetourKm: +f.maxDetourKm, pickupAtAddress: !!f.pickupAtAddress, deliveryAtAddress: !!f.deliveryAtAddress,
        meetAtParking: !!f.meetAtParking, minPriceEur: +f.minPriceEur || 0, recurrence: f.recurrence, recurrenceUntil: f.recurrence === 'weekly' && f.recurrenceUntil ? f.recurrenceUntil : null, favorite: !!f.favorite,
      });
      say('Traseul a fost publicat. Îți arătăm coletele compatibile.', 'ok');
      await reload();
      nav('traseu/' + r.id);
    } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };

  return (
    <form className="card form-card" onSubmit={submit} noValidate>
      <h2>Publică traseul tău</h2>
      <p className="muted">Spune-ne pe unde mergi și cât spațiu ai liber. Îți arătăm coletele de pe traseu, inclusiv pe porțiuni. Completează formularul doar când vehiculul e oprit.</p>
      {Object.keys(errors).length > 0 && <div className="alert error-alert">Verifică câmpurile marcate cu roșu.</div>}
      <div className={`stack${errors.waypoints ? ' has-error' : ''}`}>
        <span className="field-label">Traseu: plecare, localități intermediare, destinație finală<b className="req"> *</b></span>
        {f.waypoints.map((w, i) => (
          <div key={i} className="row">
            <span className="cx-wp-label small muted">{i === 0 ? 'Plecare' : i === f.waypoints.length - 1 ? 'Destinație' : `Prin ${i}`}</span>
            <div className="grow"><CityInput value={w.name} onChange={(v) => setWp(i, v)} aria-label={i === 0 ? 'Localitatea de plecare' : i === f.waypoints.length - 1 ? 'Destinația finală' : `Localitate intermediară ${i}`} /></div>
            {i > 0 && i < f.waypoints.length - 1 && <button type="button" className="icon-btn" onClick={() => rmWp(i)} aria-label="Elimină localitatea"><Trash2 className="ico-sm" /></button>}
          </div>
        ))}
        {errors.waypoints && <span className="error">{errors.waypoints}</span>}
        <button type="button" className="btn small" onClick={addWp} disabled={f.waypoints.length >= 12}><Plus className="ico-sm" aria-hidden /> Adaugă localitate intermediară</button>
        {preview.length > 1 && <Suspense fallback={<div className="map" />}><ExtraMap routes={[{ id: 'nou', path: preview, label: 'Traseul tău', estimated: true, highlight: true }]} /></Suspense>}
        {km > 0 && <p className="hint">~{km} km {routingConfigured ? '(la publicare cerem traseul real pe drum)' : '(traseu estimat – linie între localități × 1,22)'}.</p>}
      </div>
      <div className="form-grid">
        <Field label="Plecare (data și ora aproximativă)" required error={errors.departAt}><input type="datetime-local" value={f.departAt} onChange={set('departAt')} /></Field>
        <Field label="Sosire estimată" required error={errors.arriveAt} hint="Sugerată din distanță, cu pauzele legale de condus și odihnă."><input type="datetime-local" value={f.arriveAt} onChange={set('arriveAt')} /></Field>
        <Field label="Tip vehicul" required error={errors.vehicleType}><select value={f.vehicleType} onChange={set('vehicleType')}>{EXTRA_VEHICLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Spațiul disponibil (compartiment autorizat)" hint="ex. portbagaj, compartiment marfă. Nu în cabină decât dacă e legal și sigur."><input value={f.spaceNote} maxLength={200} onChange={set('spaceNote')} /></Field>
        <Field label="Greutate maximă disponibilă (kg)" required error={errors.maxWeightKg}><input type="number" min="1" inputMode="decimal" value={f.maxWeightKg} onChange={set('maxWeightKg')} /></Field>
        <Field label="Volum maxim disponibil (litri)" required error={errors.maxVolumeL} hint="1 m³ = 1000 litri"><input type="number" min="1" inputMode="decimal" value={f.maxVolumeL} onChange={set('maxVolumeL')} /></Field>
        <Field label="Dimensiuni maxime acceptate L × l × h (cm)" required error={errors.maxLengthCm || errors.maxWidthCm || errors.maxHeightCm} wide>
          <div className="row"><input aria-label="Lungime maximă" type="number" min="1" value={f.maxLengthCm} onChange={set('maxLengthCm')} /><input aria-label="Lățime maximă" type="number" min="1" value={f.maxWidthCm} onChange={set('maxWidthCm')} /><input aria-label="Înălțime maximă" type="number" min="1" value={f.maxHeightCm} onChange={set('maxHeightCm')} /></div>
        </Field>
        <div className={`field wide${errors.acceptedCategories ? ' has-error' : ''}`} role="group" aria-label="Tipuri de colete acceptate">
          <span className="field-label">Tipuri de colete acceptate<b className="req"> *</b></span>
          <div className="chip-grid">{CATEGORIES.map(([k, l]) => { const on = f.acceptedCategories.includes(k); return <button key={k} type="button" className={`chip-toggle${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleCat(k)}>{on && <Check className="ico-sm" aria-hidden />}{l}</button>; })}</div>
          {errors.acceptedCategories && <span className="error">{errors.acceptedCategories}</span>}
        </div>
        <Field label="Abaterea maximă de la traseu" required error={errors.maxDetourKm}><select value={f.maxDetourKm} onChange={set('maxDetourKm')}>{DETOUR_OPTIONS.map((d) => <option key={d} value={d}>{d === 0 ? '0 km (doar pe traseu)' : `${d} km`}</option>)}</select></Field>
        <Field label="Tariful minim acceptat (€ / colet)" error={errors.minPriceEur}><input type="number" min="0" inputMode="decimal" value={f.minPriceEur} onChange={set('minPriceEur')} /></Field>
        <div className={`field wide${errors.meetAtParking ? ' has-error' : ''}`}>
          <span className="field-label">Unde poți prelua și preda</span>
          <label className="row small"><input type="checkbox" checked={f.pickupAtAddress} onChange={set('pickupAtAddress')} /> Preiau de la adresă</label>
          <label className="row small"><input type="checkbox" checked={f.deliveryAtAddress} onChange={set('deliveryAtAddress')} /> Livrez la adresă</label>
          <label className="row small"><input type="checkbox" checked={f.meetAtParking} onChange={set('meetAtParking')} /> Mă întâlnesc în parcări de camioane, benzinării sau zone de servicii</label>
          {errors.meetAtParking && <span className="error">{errors.meetAtParking}</span>}
          <span className="hint">Opririle se stabilesc doar unde e legal și compatibil cu timpii de condus și odihnă.</span>
        </div>
        <Field label="Cursă recurentă"><select value={f.recurrence} onChange={set('recurrence')}><option value="none">O singură dată</option><option value="weekly">În fiecare săptămână</option></select></Field>
        {f.recurrence === 'weekly' && <Field label="Recurentă până la"><input type="date" value={f.recurrenceUntil} onChange={set('recurrenceUntil')} /></Field>}
        <label className="row small"><input type="checkbox" checked={f.favorite} onChange={set('favorite')} /> Salvează ca traseu favorit (îl republici dintr-un clic)</label>
      </div>
      <div className="form-actions">
        <button type="button" className="btn" onClick={() => nav('')}>Anulează</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Se publică…' : 'Publică traseul'}</button>
      </div>
    </form>
  );
}

const emptyParcel = () => {
  const today = todayIso();
  return {
    fromCity: '', toCity: '', pickupAddress: '', deliveryAddress: '', availableFrom: today, deliverBy: defaultDeliverBy(today), category: 'colete_personale', description: '',
    weightKg: '', lengthCm: '', widthCm: '', heightCm: '', declaredValueEur: '', fragile: false, budgetEur: '', recipientName: '', recipientPhone: '',
    pickupMode: 'parcare', deliveryMode: 'parcare', meetingFlexible: true, contentDeclared: false,
  };
};

const CAT_ICON = { documente: FileText, haine: Shirt, bagaje: Briefcase, cadouri: Gift, piese_auto: Wrench, biciclete: Bike, electronice: Smartphone, scule: Hammer };
const DATE_ICON = { asap: Zap, maine: Sun, alta: CalendarDays };
const placeNote = (pl) => (pl ? [pl.region, pl.country].filter(Boolean).join(' · ') : '');
const fmtLong = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' }) : 'nespecificat');

function RouteDots({ from, to, fromNote, toNote }) {
  return (
    <ol className="cx-ph-route" aria-label="Traseul coletului">
      <li><b>{from || 'nespecificat'}</b>{fromNote && <span className="muted small">{fromNote}</span>}</li>
      <li><b>{to || 'nespecificat'}</b>{toNote && <span className="muted small">{toNote}</span>}</li>
    </ol>
  );
}

export function ParcelForm({ say, reload, cfg, go }) {
  const [f, setF] = useState(emptyParcel);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [dateMode, setDateMode] = useState('asap');
  const [deliverTouched, setDeliverTouched] = useState(false);
  const [sizeOther, setSizeOther] = useState(false);
  const [moreCats, setMoreCats] = useState(false);
  const [recOpen, setRecOpen] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const a = placeOf(f.fromCity), b = placeOf(f.toCity);
  const km = a && b ? Math.round(haversineKm([a.lat, a.lon], [b.lat, b.lon]) * ROAD_FACTOR) : null;
  const est = f.weightKg ? estimatePrice(f, { km, tariffs: cfg?.tariffs || undefined }) : null;
  const split = +f.budgetEur > 0 ? splitPrice(+f.budgetEur, api.extraCommission(cfg), { isCompany: false }) : null;
  const bad = forbiddenTerms(f.description);
  const preset = sizePresetOf(f);
  const showDims = sizeOther || (!preset && !!(f.lengthCm || f.widthCm || f.heightCm));
  const catIdx = CATEGORY_IDS.indexOf(f.category);
  const catsOpen = moreCats || catIdx >= CATEGORIES_PRIMARY;
  const goStep = (n) => { setStep(n); window.scrollTo?.({ top: 0 }); };

  const pickDate = (id) => {
    setDateMode(id);
    const d = datePreset(id);
    if (d) setF((s) => ({ ...s, availableFrom: d, deliverBy: deliverTouched ? s.deliverBy : defaultDeliverBy(d) }));
  };
  const setAvail = (e) => { const v = e.target.value; setF((s) => ({ ...s, availableFrom: v, deliverBy: deliverTouched ? s.deliverBy : defaultDeliverBy(v) })); };
  const swap = () => setF((s) => ({ ...s, fromCity: s.toCity, toCity: s.fromCity }));
  const pickSize = (x) => { setSizeOther(false); setF((s) => ({ ...s, lengthCm: String(x.l), widthCm: String(x.w), heightCm: String(x.h) })); };

  const step1Errors = () => {
    const e = {};
    if (!f.fromCity || !a) e.fromCity = f.fromCity ? 'Alege o localitate din listă.' : 'Alege localitatea de preluare.';
    if (!f.toCity || !b) e.toCity = f.toCity ? 'Alege o localitate din listă.' : 'Alege localitatea de destinație.';
    if (a && b && a.name === b.name && a.country === b.country) e.toCity = 'Destinația trebuie să difere de locul de preluare.';
    if (!f.availableFrom) e.availableFrom = 'Alege data.';
    return e;
  };
  const next = () => {
    const e = step1Errors();
    setErrors(e);
    if (Object.keys(e).length) { focusError(); return; }
    goStep(2);
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = validateParcel(f);
    if (f.fromCity && !a) errs.fromCity = 'Alege o localitate din listă.';
    if (f.toCity && !b) errs.toCity = 'Alege o localitate din listă.';
    setErrors(errs);
    if (Object.keys(errs).length) {
      if (firstStepOfErrors(errs) === 1) goStep(1);
      if (errs.recipientName || errs.recipientPhone) setRecOpen(true);
      focusError();
      return;
    }
    setBusy(true);
    try {
      const p = await api.extraPublishParcel({
        fromCity: a.name, fromCountry: a.country, fromLat: a.lat, fromLon: a.lon, toCity: b.name, toCountry: b.country, toLat: b.lat, toLon: b.lon,
        availableFrom: f.availableFrom, deliverBy: f.deliverBy, category: f.category, description: f.description.trim(), weightKg: +f.weightKg,
        lengthCm: +f.lengthCm, widthCm: +f.widthCm, heightCm: +f.heightCm, declaredValueEur: +f.declaredValueEur || 0, fragile: !!f.fragile, budgetEur: +f.budgetEur,
        pickupMode: f.pickupMode, deliveryMode: f.deliveryMode, meetingFlexible: !!f.meetingFlexible, contentDeclared: !!f.contentDeclared,
        pickupAddress: f.pickupAddress.trim() || null, deliveryAddress: f.deliveryAddress.trim() || null, recipientName: f.recipientName.trim(), recipientPhone: f.recipientPhone.trim(),
      });
      say(`Coletul ${p.code || ''} a fost publicat. Șoferii de pe ruta ta sunt anunțați.`, 'ok');
      await reload();
      nav('colet/' + p.id);
    } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };

  const errCount = Object.keys(errors).length;
  const segment = (key, opts) => (
    <div className="cx-wiz-seg" role="radiogroup">
      {opts.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={f[key] === v} className={f[key] === v ? 'on' : ''} onClick={() => setF((s) => ({ ...s, [key]: v }))}>{l}</button>)}
    </div>
  );

  if (step === 1) {
    return (
      <form className="cx-wiz" onSubmit={(e) => { e.preventDefault(); next(); }} noValidate>
        <p className="cx-wiz-step muted small">Pasul 1 din 2</p>
        <h2>Trimite un colet</h2>
        {errCount > 0 && <div className="alert error-alert">Verifică câmpurile marcate cu roșu.</div>}
        <section className="card cx-wiz-places">
          <div className={`cx-wiz-place${errors.fromCity ? ' has-error' : ''}`}>
            <span className="cx-wiz-dot from" aria-hidden />
            <div className="cx-wiz-place-main"><label className="field-label" htmlFor="cx-from">De la</label>
              <CityInput id="cx-from" value={f.fromCity} onChange={set('fromCity')} placeholder="Localitatea de preluare" />
              {a && <span className="muted small">{placeNote(a)}</span>}{errors.fromCity && <span className="error">{errors.fromCity}</span>}</div>
          </div>
          <div className="cx-wiz-divider"><span className="cx-wiz-line" aria-hidden /><button type="button" className="cx-wiz-swap" onClick={swap} aria-label="Inversează localitățile"><ArrowUpDown className="ico-sm" aria-hidden /></button></div>
          <div className={`cx-wiz-place${errors.toCity ? ' has-error' : ''}`}>
            <span className="cx-wiz-dot to" aria-hidden />
            <div className="cx-wiz-place-main"><label className="field-label" htmlFor="cx-to">Până la</label>
              <CityInput id="cx-to" value={f.toCity} onChange={set('toCity')} placeholder="Localitatea de destinație" />
              {b && <span className="muted small">{placeNote(b)}</span>}{errors.toCity && <span className="error">{errors.toCity}</span>}</div>
          </div>
        </section>

        <section className="card">
          <h3>Când trebuie trimis?</h3>
          <div className="cx-wiz-tiles" role="radiogroup" aria-label="Când trebuie trimis?">
            {DATE_PRESETS.map(([id, label]) => {
              const Icon = DATE_ICON[id] || Calendar;
              return <button key={id} type="button" role="radio" aria-checked={dateMode === id} className={`cx-wiz-tile${dateMode === id ? ' on' : ''}`} onClick={() => pickDate(id)}><Icon aria-hidden /><span>{label}</span></button>;
            })}
          </div>
          {dateMode === 'alta' && <Field label="Disponibil de la" required error={errors.availableFrom}><input type="date" min={todayIso()} value={f.availableFrom} onChange={setAvail} /></Field>}
        </section>

        <button type="submit" className="btn primary cx-wiz-cta">Continuă <ArrowRight className="ico-sm" aria-hidden /></button>
        <p className="cx-wiz-note small muted"><ShieldCheck className="ico-sm" aria-hidden /> Cerere gratuită. Adresele și datele destinatarului le vede doar șoferul cu care confirmi comanda.</p>
        <div className="form-actions"><button type="button" className="btn" onClick={() => nav('')}>Anulează</button></div>
      </form>
    );
  }

  const visibleCats = catsOpen ? CATEGORIES : CATEGORIES.slice(0, CATEGORIES_PRIMARY);
  return (
    <form className="cx-wiz" onSubmit={submit} noValidate>
      <div className="cx-wiz-bar">
        <button type="button" className="cx-wiz-back" onClick={() => goStep(1)} aria-label="Înapoi la pasul 1"><ArrowLeft aria-hidden /></button>
        <div><h2>Detaliile coletului</h2><p className="cx-wiz-step muted small">Pasul 2 din 2</p></div>
      </div>
      {errCount > 0 && <div className="alert error-alert">Verifică câmpurile marcate cu roșu.</div>}

      <section className="card cx-wiz-summary">
        <RouteDots from={a?.name || f.fromCity} to={b?.name || f.toCity} fromNote={placeNote(a)} toNote={placeNote(b)} />
        <div className="row"><span className="cx-pp-chip"><Calendar className="ico-sm" aria-hidden /> {fmtLong(f.availableFrom)}</span>
          <button type="button" className="link" onClick={() => goStep(1)}>Modifică</button></div>
      </section>

      <section className={`card${errors.category ? ' has-error' : ''}`}>
        <h3>Ce trimiți?</h3>
        <div className="cx-wiz-cards" role="radiogroup" aria-label="Ce trimiți?">
          {visibleCats.map(([k, l]) => {
            const Icon = CAT_ICON[k] || Package;
            return (
              <label key={k} className={`cx-wiz-opt${f.category === k ? ' on' : ''}`}>
                <input type="radio" name="cx-category" value={k} checked={f.category === k} onChange={set('category')} />
                <Icon aria-hidden /><span><b>{l}</b><span className="muted small">{CATEGORY_HINTS[k]}</span></span>
              </label>
            );
          })}
          {CATEGORIES.length > CATEGORIES_PRIMARY && (
            <button type="button" className="cx-wiz-opt more" aria-expanded={catsOpen} onClick={() => setMoreCats((v) => !v)}>
              {catsOpen ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}<span><b>{catsOpen ? 'Mai puține tipuri' : 'Alte tipuri'}</b></span>
            </button>
          )}
        </div>
        {errors.category && <span className="error">{errors.category}</span>}
      </section>

      <section className="card stack">
        <h3>Cât de mare este?</h3>
        <div className="cx-pp-chips" role="radiogroup" aria-label="Dimensiune">
          {SIZE_PRESETS.map((x) => <button key={x.id} type="button" role="radio" aria-checked={!showDims && preset?.id === x.id} className={`cx-pp-chip tog${!showDims && preset?.id === x.id ? ' on' : ''}`} onClick={() => pickSize(x)}>{x.label} <span className="muted small">{x.hint}</span></button>)}
          <button type="button" role="radio" aria-checked={showDims} className={`cx-pp-chip tog${showDims ? ' on' : ''}`} onClick={() => setSizeOther(true)}>Altă dimensiune</button>
        </div>
        {(errors.lengthCm || errors.widthCm || errors.heightCm) && !showDims && <span className="error">{errors.lengthCm || errors.widthCm || errors.heightCm}</span>}
        {showDims && (
          <Field label="Dimensiuni L × l × h (cm)" required error={errors.lengthCm || errors.widthCm || errors.heightCm} hint={f.lengthCm && f.widthCm && f.heightCm ? `Volum: ${volumeL(+f.lengthCm, +f.widthCm, +f.heightCm)} litri` : ''}>
            <div className="row"><input aria-label="Lungime" type="number" min="1" value={f.lengthCm} onChange={set('lengthCm')} /><input aria-label="Lățime" type="number" min="1" value={f.widthCm} onChange={set('widthCm')} /><input aria-label="Înălțime" type="number" min="1" value={f.heightCm} onChange={set('heightCm')} /></div>
          </Field>
        )}
        <Field label="Greutate (kg)" required error={errors.weightKg}><input type="number" min="0.05" step="0.1" inputMode="decimal" value={f.weightKg} onChange={set('weightKg')} /></Field>
        <label className="row small"><input type="checkbox" checked={f.fragile} onChange={set('fragile')} /> Fragil</label>
      </section>

      <section className="card stack">
        <Field label="Descrierea exactă a conținutului" required error={errors.description} wide hint="ex. „2 geci de iarnă și o pereche de ghete, în cutie de carton”. Fără date personale.">
          <textarea rows={3} maxLength={1000} value={f.description} onChange={set('description')} />
        </Field>
        {bad.length > 0 && !errors.description && <div className="alert error-alert">Conținut nepermis prin CargoExtra: {bad.join(', ')}.</div>}
        <Field label="Valoare declarată (€)" error={errors.declaredValueEur} hint="Nu este asigurare. Asigurările prin parteneri vor veni ulterior."><input type="number" min="0" value={f.declaredValueEur} onChange={set('declaredValueEur')} /></Field>
        <Field label="Bugetul oferit (€)" required error={errors.budgetEur} hint={est ? `Tarif orientativ: ${money(est.min)} – ${money(est.max)}` : 'Completează greutatea pentru un tarif orientativ.'}>
          <div className="row"><input type="number" min="1" inputMode="decimal" value={f.budgetEur} onChange={set('budgetEur')} />{est && <button type="button" className="btn small" onClick={() => setF((s) => ({ ...s, budgetEur: String(est.recommended) }))}>Folosește estimarea ({money(est.recommended)})</button>}</div>
        </Field>
        {split && <PriceSplit split={split} label="Bugetul tău" />}
      </section>

      <section className="card stack">
        <div className={errors.pickupMode ? 'has-error' : ''}><span className="field-label">Preluare</span>
          {segment('pickupMode', [['parcare', 'Mă întâlnesc cu șoferul'], ['adresa', 'De la adresa mea']])}</div>
        {f.pickupMode === 'adresa' && <Field label="Adresa de preluare" required error={errors.pickupAddress} hint="Privată – vizibilă doar șoferului după confirmare."><input value={f.pickupAddress} maxLength={300} onChange={set('pickupAddress')} autoComplete="street-address" /></Field>}
        <div className={errors.deliveryMode ? 'has-error' : ''}><span className="field-label">Livrare</span>
          {segment('deliveryMode', [['parcare', 'Destinatarul se întâlnește cu șoferul'], ['adresa', 'La adresa destinatarului']])}</div>
        {f.deliveryMode === 'adresa' && <Field label="Adresa de livrare" required error={errors.deliveryAddress} hint="Privată – vizibilă doar șoferului după confirmare."><input value={f.deliveryAddress} maxLength={300} onChange={set('deliveryAddress')} /></Field>}
        <label className="row small"><input type="checkbox" checked={f.meetingFlexible} onChange={set('meetingFlexible')} /> Sunt flexibil(ă) privind locul de întâlnire (pot veni la un punct sigur de pe traseul șoferului)</label>
      </section>

      <details className="card cx-wiz-rec" open={recOpen || !!(errors.recipientName || errors.recipientPhone)} onToggle={(e) => setRecOpen(e.currentTarget.open)}>
        <summary><b>Destinatar</b> <span className="muted small">(obligatoriu)</span></summary>
        <div className="stack">
          <Field label="Numele destinatarului" required error={errors.recipientName} hint="Privat – vizibil doar șoferului după confirmare."><input value={f.recipientName} maxLength={80} onChange={set('recipientName')} autoComplete="off" /></Field>
          <Field label="Telefonul destinatarului" required error={errors.recipientPhone}><input type="tel" value={f.recipientPhone} maxLength={20} onChange={set('recipientPhone')} autoComplete="off" /></Field>
        </div>
      </details>

      <section className="card stack">
        <Field label="Termen maxim de livrare" required error={errors.deliverBy}><input type="date" value={f.deliverBy} min={f.availableFrom || undefined} onChange={(e) => { setDeliverTouched(true); set('deliverBy')(e); }} /></Field>
        <label className={`row small${errors.contentDeclared ? ' has-error' : ''}`}>
          <input type="checkbox" checked={f.contentDeclared} onChange={set('contentDeclared')} />
          <span>Declar că am descris exact conținutul și că nu trimit bunuri interzise (droguri, arme, explozivi, artificii, mărfuri periculoase, bunuri furate, numerar, conținut necunoscut). Șoferul poate verifica și refuza coletul.</span>
        </label>
        {errors.contentDeclared && <span className="error">{errors.contentDeclared}</span>}
        <LegalNote />
      </section>

      <button type="submit" className="btn primary cx-wiz-cta" disabled={busy}>{busy ? 'Se publică…' : <>Publică cererea <ArrowRight className="ico-sm" aria-hidden /></>}</button>
      <p className="cx-wiz-note small muted">Primești oferte de la șoferii care merg pe direcția ta. Alegi doar dacă îți convine.</p>
      <p className="cx-wiz-note small"><button type="button" className="link" onClick={() => (go ? go('extra', 'activitate') : nav('activitate'))}>Vezi coletele mele →</button></p>
    </form>
  );
}
