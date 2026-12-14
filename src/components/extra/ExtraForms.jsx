// CargoExtra – formulare: profil, publicare traseu (șofer), publicare colet (client).
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, Car, Container, MapPin, Van, Bike, Briefcase, Calendar, CalendarDays, Check, ChevronDown, ChevronUp, FileText, Gift, Hammer, Package, Plus, Shirt, ShieldCheck, Smartphone, Sun, Trash2, Truck, Wrench, Zap } from 'lucide-react';
import * as api from '../../data/api';
import { money } from '../ui';
import { CityInput, Field, LegalNote, PriceSplit, PublishedScreen, fmtDate, nav, placeOf } from './bits';
import { ROUTE_DATE_PRESETS, applyVehiclePreset, departPreset, firstStepOfRouteErrors, joinDepart, splitDepart, vehiclePresetOf, vehiclePresets, CATEGORIES, CATEGORIES_PRIMARY, CATEGORY_HINTS, CATEGORY_IDS, DATE_PRESETS, SIZE_PRESETS, datePreset, defaultDeliverBy, firstStepOfErrors, sizePresetOf, todayIso, DETOUR_OPTIONS, EXTRA_VEHICLES, LANGUAGES, MAX_LANGUAGES, ROLES, VERIFICATION, forbiddenTerms, isDriverRole, routesInWindow, validateParcel, validateRoute, volumeL } from '../../data/extra/constants';
import { estimatePrice, splitPrice } from '../../data/extra/pricing';
import { buildRoutePath } from '../../data/extra/routing';
import { densify, estimateDurationMin, fmtDuration, haversineKm, ROAD_FACTOR } from '../../data/extra/geometry';
import { matchParcels, matchRoutes } from '../../data/extra/matching';

const ExtraMap = lazy(() => import('./ExtraMap'));
const localDT = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
// Lista concretă a erorilor (nu doar „verifică câmpurile”), fiecare cu salt la câmp
const ERR_LABELS = {
  fromCity: 'Localitatea de plecare', toCity: 'Localitatea de destinație', availableFrom: 'Data', deliverBy: 'Termen maxim de livrare', category: 'Ce trimiți',
  description: 'Descrierea conținutului', weightKg: 'Greutate', lengthCm: 'Dimensiuni', widthCm: 'Dimensiuni', heightCm: 'Dimensiuni', declaredValueEur: 'Valoare declarată',
  budgetEur: 'Bugetul oferit', pickupMode: 'Preluare', deliveryMode: 'Livrare', pickupAddress: 'Adresa de preluare', deliveryAddress: 'Adresa de livrare',
  recipientName: 'Numele destinatarului', recipientPhone: 'Telefonul destinatarului', contentDeclared: 'Declarația privind conținutul',
  waypoints: 'Traseu', departAt: 'Plecare', arriveAt: 'Sosire estimată', vehicleType: 'Tip vehicul', maxWeightKg: 'Greutate maximă', maxVolumeL: 'Volum maxim',
  maxLengthCm: 'Dimensiuni maxime', maxWidthCm: 'Dimensiuni maxime', maxHeightCm: 'Dimensiuni maxime', acceptedCategories: 'Tipuri de colete acceptate',
  maxDetourKm: 'Abatere maximă', minPriceEur: 'Tarif minim', meetAtParking: 'Predare',
};
function ErrorList({ errors }) {
  const seen = new Set();
  const items = Object.entries(errors).filter(([k]) => { const l = ERR_LABELS[k] || k; if (seen.has(l)) return false; seen.add(l); return true; });
  if (!items.length) return null;
  const jump = () => requestAnimationFrame(() => { const el = document.querySelector('.cx .has-error'); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); focusError(); });
  return (
    <div className="alert error-alert" role="alert">
      <b>Mai ai de completat:</b>
      <ul className="cx-errlist">{items.map(([k, m]) => <li key={k}><button type="button" className="link" onClick={jump}>{ERR_LABELS[k] || k}</button>: {m}</li>)}</ul>
    </div>
  );
}

const focusError = () => requestAnimationFrame(() => { const el = document.querySelector('.cx .has-error input, .cx .has-error select, .cx .has-error textarea, .cx .has-error button'); el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); el?.focus({ preventScroll: true }); });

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

const emptyRoute = () => ({
  waypoints: [{ name: '' }, { name: '' }], departAt: departPreset('azi'), arriveAt: '', vehicleType: 'duba', spaceNote: '',
  maxWeightKg: '500', maxVolumeL: '3000', maxLengthCm: '250', maxWidthCm: '150', maxHeightCm: '130',
  acceptedCategories: CATEGORY_IDS.filter((c) => c !== 'biciclete'), maxDetourKm: 10, pickupAtAddress: true, deliveryAtAddress: true, meetAtParking: true,
  minPriceEur: '10', recurrence: 'none', recurrenceUntil: '', favorite: false,
});
const VEHICLE_ICON = { autoturism: Car, duba: Van, camion_mic: Truck, camion: Truck, tir: Container };

export function RouteForm({ say, reload, parcels, session, cfg }) {
  const [f, setF] = useState(emptyRoute);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [dateMode, setDateMode] = useState('azi');
  const [arriveTouched, setArriveTouched] = useState(false);
  const [done, setDone] = useState(null); // { id, n } după publicare
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const wps = f.waypoints.map((w) => ({ name: w.name, ...(placeOf(w.name) || {}) }));
  const known = wps.filter((w) => Number.isFinite(w.lat));
  const preview = useMemo(() => (known.length >= 2 ? densify(known.map((w) => [w.lat, w.lon]), 25) : []), [JSON.stringify(known)]); // eslint-disable-line
  const mapRoutes = useMemo(() => [{ id: 'nou', path: preview, label: 'Traseul tău', estimated: true, highlight: true }], [preview]);
  const km = preview.length > 1 ? Math.round(preview.slice(1).reduce((s, p, i) => s + haversineKm(preview[i], p), 0) * ROAD_FACTOR) : 0;
  const goStep = (n) => { setStep(n); window.scrollTo?.({ top: 0 }); };
  // sosire sugerată: ~65 km/h medie + pauze legale (aprox. 11 h odihnă la fiecare 9 h de condus); se reface până o editezi
  useEffect(() => {
    if (!km || arriveTouched || !f.departAt) return;
    const driveH = km / 65, restH = Math.floor(driveH / 9) * 11 + Math.floor(driveH / 4.5) * 0.75;
    setF((s) => ({ ...s, arriveAt: localDT(new Date(+new Date(s.departAt) + (driveH + restH) * 3600e3)) }));
  }, [km, f.departAt, arriveTouched]);
  const setWp = (i, name) => setF((s) => ({ ...s, waypoints: s.waypoints.map((w, j) => (j === i ? { name } : w)) }));
  const addWp = () => setF((s) => (s.waypoints.length >= 12 ? s : { ...s, waypoints: [...s.waypoints.slice(0, -1), { name: '' }, s.waypoints.at(-1)] }));
  const rmWp = (i) => setF((s) => ({ ...s, waypoints: s.waypoints.filter((_, j) => j !== i) }));
  const moveWp = (i, d) => setF((s) => {
    const j = i + d;
    if (j < 1 || j > s.waypoints.length - 2) return s;
    const w = [...s.waypoints]; [w[i], w[j]] = [w[j], w[i]];
    return { ...s, waypoints: w };
  });
  const swapWps = () => setF((s) => ({ ...s, waypoints: [...s.waypoints].reverse() }));
  const toggleCat = (c) => setF((s) => ({ ...s, acceptedCategories: s.acceptedCategories.includes(c) ? s.acceptedCategories.filter((x) => x !== c) : [...s.acceptedCategories, c] }));
  const dep = splitDepart(f.departAt);
  const pickDate = (id) => {
    setDateMode(id);
    const v = departPreset(id, new Date(), id === 'azi' ? '' : dep.time);
    if (v) setF((s) => ({ ...s, departAt: v }));
  };
  const setDepDate = (e) => setF((s) => ({ ...s, departAt: joinDepart(e.target.value, splitDepart(s.departAt).time) }));
  const setDepTime = (e) => setF((s) => ({ ...s, departAt: joinDepart(splitDepart(s.departAt).date, e.target.value) }));
  const pickVehicle = (v) => setF((s) => ({ ...s, vehicleType: v, ...(vehiclePresets(v)[0] ? applyVehiclePreset(vehiclePresets(v)[0]) : {}) }));
  const preset = vehiclePresetOf(f);
  const clean = () => ({ ...f, waypoints: wps.filter((w) => w.name) });

  const next = () => {
    const all = validateRoute(clean());
    const e = {};
    if (all.waypoints) e.waypoints = all.waypoints;
    if (all.departAt) e.departAt = all.departAt;
    setErrors(e);
    if (Object.keys(e).length) { focusError(); return; }
    goStep(2);
  };

  const submit = async (e) => {
    e.preventDefault();
    const cl = clean();
    const errs = validateRoute(cl);
    setErrors(errs);
    if (Object.keys(errs).length) {
      if (firstStepOfRouteErrors(errs) === 1) goStep(1);
      focusError();
      return;
    }
    setBusy(true);
    try {
      const geo = await buildRoutePath(cl.waypoints, { remote: (w) => api.extraRoute(w, cl.vehicleType) });
      const first = cl.waypoints[0], last = cl.waypoints.at(-1);
      const r = await api.extraPublishRoute({
        fromCity: first.name, fromCountry: first.country, toCity: last.name, toCountry: last.country,
        waypoints: cl.waypoints.map(({ name, country, lat, lon }) => ({ name, country, lat, lon })), path: geo.path, routeSource: geo.source,
        departAt: new Date(f.departAt).toISOString(), arriveAt: new Date(f.arriveAt).toISOString(), vehicleType: f.vehicleType, spaceNote: f.spaceNote.trim() || null,
        maxWeightKg: +f.maxWeightKg, maxVolumeL: +f.maxVolumeL, maxLengthCm: +f.maxLengthCm, maxWidthCm: +f.maxWidthCm, maxHeightCm: +f.maxHeightCm,
        acceptedCategories: f.acceptedCategories, maxDetourKm: +f.maxDetourKm, pickupAtAddress: !!f.pickupAtAddress, deliveryAtAddress: !!f.deliveryAtAddress,
        meetAtParking: !!f.meetAtParking, minPriceEur: +f.minPriceEur || 0, recurrence: f.recurrence, recurrenceUntil: f.recurrence === 'weekly' && f.recurrenceUntil ? f.recurrenceUntil : null, favorite: !!f.favorite,
      });
      let n = null;
      try {
        n = matchParcels({ ...r, path: r.path?.length ? r.path : geo.path }, (parcels || []).filter((p) => p.senderUser !== session?.uid), { commission: api.extraCommission(cfg) }).filter((x) => x.m.compatible).length;
      } catch { n = null; }
      say('Traseul a fost publicat.', 'ok');
      await reload();
      setDone({ id: r.id, n });
    } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };

  if (done) {
    return (
      <PublishedScreen title="Traseul e publicat!" text={done.n == null ? 'Îți arătăm coletele potrivite pe pagina traseului.' : done.n === 0 ? 'Încă nu avem colete potrivite, dar te anunțăm când apare unul pe direcția ta.' : `Am găsit ${done.n} ${done.n === 1 ? 'colet potrivit' : 'colete potrivite'}.`}
        actions={<><button className="btn primary" onClick={() => nav('traseu/' + done.id)}>Vezi traseul și coletele</button>
          <button className="btn" onClick={() => { setDone(null); setF(emptyRoute()); setStep(1); setArriveTouched(false); setDateMode('azi'); }}>Publică alt traseu</button>
          <button className="btn" onClick={() => nav('')}>Înapoi la hartă</button></>} />
    );
  }

  const errCount = Object.keys(errors).length;
  const last = f.waypoints.length - 1;
  const durText = fmtDuration(estimateDurationMin(km));

  if (step === 1) {
    return (
      <form className="cx-wiz" onSubmit={(e) => { e.preventDefault(); next(); }} noValidate>
        <p className="cx-wiz-step muted small">Pasul 1 din 2</p>
        <h2>Publică traseul tău</h2>
        {errCount > 0 && <ErrorList errors={errors} />}
        <section className={`card cx-wiz-places${errors.waypoints ? ' has-error' : ''}`}>
          {f.waypoints.map((w, i) => {
            const pl = placeOf(w.name);
            const label = i === 0 ? 'Plecare' : i === last ? 'Destinație' : `Prin (${i})`;
            return (
              <div key={i}>
                <div className="cx-wiz-place">
                  <span className={`cx-wiz-dot ${i === 0 ? 'from' : i === last ? 'to' : 'via'}`} aria-hidden />
                  <div className="cx-wiz-place-main"><label className="field-label" htmlFor={`cx-wp-${i}`}>{label}</label>
                    <CityInput id={`cx-wp-${i}`} value={w.name} onChange={(v) => setWp(i, v)} placeholder={i === last ? 'Destinația finală' : i === 0 ? 'Localitatea de plecare' : 'Localitate intermediară'} />
                    {pl && <span className="muted small">{[pl.region, pl.country].filter(Boolean).join(' · ')}</span>}</div>
                  {i > 0 && i < last && (
                    <span className="cx-wiz-tools">
                      <button type="button" className="icon-btn" onClick={() => moveWp(i, -1)} disabled={i === 1} aria-label={`Mută sus localitatea ${i}`}><ArrowUp className="ico-sm" /></button>
                      <button type="button" className="icon-btn" onClick={() => moveWp(i, 1)} disabled={i === last - 1} aria-label={`Mută jos localitatea ${i}`}><ArrowDown className="ico-sm" /></button>
                      <button type="button" className="icon-btn" onClick={() => rmWp(i)} aria-label={`Elimină localitatea ${i}`}><Trash2 className="ico-sm" /></button>
                    </span>
                  )}
                </div>
                {i < last && <div className={`cx-wiz-divider${i === 0 ? '' : ' slim'}`}><span className="cx-wiz-line" aria-hidden />
                  {i === 0 && <button type="button" className="cx-wiz-swap" onClick={swapWps} aria-label="Inversează sensul traseului"><ArrowUpDown className="ico-sm" aria-hidden /></button>}</div>}
              </div>
            );
          })}
          {errors.waypoints && <span className="error">{errors.waypoints}</span>}
          <button type="button" className="btn small" onClick={addWp} disabled={f.waypoints.length >= 12}><Plus className="ico-sm" aria-hidden /> Adaugă localitate intermediară</button>
        </section>

        {preview.length > 1 && (
          <section className="card cx-wiz-prev">
            <Suspense fallback={<div className="map" />}><ExtraMap routes={mapRoutes} /></Suspense>
            <div className="cx-ph-chips"><span className="cx-pp-chip"><MapPin className="ico-sm" aria-hidden /> ~{km} km · {durText}</span>
              <span className="muted small">{'Previzualizare aproximativă. La publicare cerem traseul real pe drum; dacă serviciul nu răspunde, folosim estimarea.'}</span></div>
          </section>
        )}

        <section className={`card${errors.departAt ? ' has-error' : ''}`}>
          <h3>Când pleci?</h3>
          <div className="cx-wiz-tiles" role="radiogroup" aria-label="Când pleci?">
            {ROUTE_DATE_PRESETS.map(([id, label]) => {
              const Icon = id === 'azi' ? Zap : id === 'maine' ? Sun : CalendarDays;
              return <button key={id} type="button" role="radio" aria-checked={dateMode === id} className={`cx-wiz-tile${dateMode === id ? ' on' : ''}`} onClick={() => pickDate(id)}><Icon aria-hidden /><span>{label}</span></button>;
            })}
          </div>
          <div className="form-grid">
            {dateMode === 'alta' && <Field label="Data plecării" required><input type="date" min={todayIso()} value={dep.date} onChange={setDepDate} /></Field>}
            <Field label="Ora plecării" required error={errors.departAt}><input type="time" value={dep.time} onChange={setDepTime} /></Field>
          </div>
        </section>

        <button type="submit" className="btn primary cx-wiz-cta">Continuă <ArrowRight className="ico-sm" aria-hidden /></button>
        <p className="cx-wiz-note small muted"><ShieldCheck className="ico-sm" aria-hidden /> Completează doar când vehiculul e oprit. Poziția ta exactă nu se publică.</p>
        <div className="form-actions"><button type="button" className="btn" onClick={() => nav('')}>Anulează</button></div>
      </form>
    );
  }

  const stops = f.waypoints.length - 2;
  return (
    <form className="cx-wiz" onSubmit={submit} noValidate>
      <div className="cx-wiz-bar">
        <button type="button" className="cx-wiz-back" onClick={() => goStep(1)} aria-label="Înapoi la pasul 1"><ArrowLeft aria-hidden /></button>
        <div><h2>Spațiul tău</h2><p className="cx-wiz-step muted small">Pasul 2 din 2</p></div>
      </div>
      {errCount > 0 && <ErrorList errors={errors} />}

      <section className="card cx-wiz-summary">
        <RouteDots from={wps[0]?.name} to={wps[last]?.name} fromNote={stops > 0 ? `${stops} ${stops === 1 ? 'oprire' : 'opriri'} pe drum` : ''} toNote={km ? `~${km} km · ${durText}` : ''} />
        <div className="row"><span className="cx-pp-chip"><Calendar className="ico-sm" aria-hidden /> {f.departAt ? new Date(f.departAt).toLocaleString('ro-RO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'nespecificat'}</span>
          <button type="button" className="link" onClick={() => goStep(1)}>Modifică</button></div>
      </section>

      <section className={`card${errors.vehicleType ? ' has-error' : ''}`}>
        <h3>Cu ce mergi?</h3>
        <div className="cx-wiz-cards" role="radiogroup" aria-label="Tip vehicul">
          {EXTRA_VEHICLES.map(([k, l]) => {
            const Icon = VEHICLE_ICON[k] || Truck;
            return (
              <label key={k} className={`cx-wiz-opt${f.vehicleType === k ? ' on' : ''}`}>
                <input type="radio" name="cx-vehicle" value={k} checked={f.vehicleType === k} onChange={() => pickVehicle(k)} />
                <Icon aria-hidden /><span><b>{l}</b></span>
              </label>
            );
          })}
        </div>
        {errors.vehicleType && <span className="error">{errors.vehicleType}</span>}
        {vehiclePresets(f.vehicleType).length > 0 && (
          <><p className="small muted">Spațiu orientativ (le poți modifica mai jos):</p>
            <div className="cx-pp-chips" role="radiogroup" aria-label="Capacitate orientativă">
              {vehiclePresets(f.vehicleType).map((x) => <button key={x.id} type="button" role="radio" aria-checked={preset?.id === x.id} className={`cx-pp-chip tog${preset?.id === x.id ? ' on' : ''}`} onClick={() => setF((s) => ({ ...s, ...applyVehiclePreset(x) }))}>{x.label}</button>)}
            </div></>
        )}
      </section>

      <section className="card stack">
        <h3>Spațiul disponibil</h3>
        <Field label="Spațiul disponibil (compartiment autorizat)" hint="ex. portbagaj, compartiment marfă. Nu în cabină decât dacă e legal și sigur."><input value={f.spaceNote} maxLength={200} onChange={set('spaceNote')} /></Field>
        <div className="form-grid">
          <Field label="Greutate maximă disponibilă (kg)" required error={errors.maxWeightKg}><input type="number" min="1" inputMode="decimal" value={f.maxWeightKg} onChange={set('maxWeightKg')} /></Field>
          <Field label="Volum maxim disponibil (litri)" required error={errors.maxVolumeL} hint="1 m³ = 1000 litri"><input type="number" min="1" inputMode="decimal" value={f.maxVolumeL} onChange={set('maxVolumeL')} /></Field>
        </div>
        <Field label="Dimensiuni maxime acceptate L × l × h (cm)" required error={errors.maxLengthCm || errors.maxWidthCm || errors.maxHeightCm}>
          <div className="row"><input aria-label="Lungime maximă" type="number" min="1" value={f.maxLengthCm} onChange={set('maxLengthCm')} /><input aria-label="Lățime maximă" type="number" min="1" value={f.maxWidthCm} onChange={set('maxWidthCm')} /><input aria-label="Înălțime maximă" type="number" min="1" value={f.maxHeightCm} onChange={set('maxHeightCm')} /></div>
        </Field>
        <div className={`field${errors.acceptedCategories ? ' has-error' : ''}`} role="group" aria-label="Tipuri de colete acceptate">
          <span className="field-label">Tipuri de colete acceptate<b className="req"> *</b></span>
          <div className="chip-grid">{CATEGORIES.map(([k, l]) => { const on = f.acceptedCategories.includes(k); return <button key={k} type="button" className={`chip-toggle${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggleCat(k)}>{on && <Check className="ico-sm" aria-hidden />}{l}</button>; })}</div>
          {errors.acceptedCategories && <span className="error">{errors.acceptedCategories}</span>}
        </div>
      </section>

      <section className="card stack">
        <div className={errors.maxDetourKm ? 'has-error' : ''}><span className="field-label">Abaterea maximă de la traseu</span>
          <div className="cx-wiz-seg" role="radiogroup" aria-label="Abaterea maximă">
            {DETOUR_OPTIONS.map((d) => <button key={d} type="button" role="radio" aria-checked={+f.maxDetourKm === d} className={+f.maxDetourKm === d ? 'on' : ''} onClick={() => setF((s) => ({ ...s, maxDetourKm: d }))}>{d} km</button>)}
          </div>
          <span className="hint">0 km = doar pe traseu.</span>{errors.maxDetourKm && <span className="error">{errors.maxDetourKm}</span>}</div>
        <Field label="Tariful minim acceptat (€ / colet)" error={errors.minPriceEur}><input type="number" min="0" inputMode="decimal" value={f.minPriceEur} onChange={set('minPriceEur')} /></Field>
        <div className={`field${errors.meetAtParking ? ' has-error' : ''}`}>
          <span className="field-label">Unde poți prelua și preda</span>
          <label className="row small"><input type="checkbox" checked={f.pickupAtAddress} onChange={set('pickupAtAddress')} /> Preiau de la adresă</label>
          <label className="row small"><input type="checkbox" checked={f.deliveryAtAddress} onChange={set('deliveryAtAddress')} /> Livrez la adresă</label>
          <label className="row small"><input type="checkbox" checked={f.meetAtParking} onChange={set('meetAtParking')} /> Mă întâlnesc în parcări de camioane, benzinării sau zone de servicii</label>
          {errors.meetAtParking && <span className="error">{errors.meetAtParking}</span>}
          <span className="hint">Opririle se stabilesc doar unde e legal și compatibil cu timpii de condus și odihnă.</span>
        </div>
      </section>

      <section className="card stack">
        <Field label="Sosire estimată" required error={errors.arriveAt} hint="Sugerată din distanță, cu pauzele legale de condus și odihnă."><input type="datetime-local" value={f.arriveAt} onChange={(e) => { setArriveTouched(true); set('arriveAt')(e); }} /></Field>
        <Field label="Cursă recurentă"><select value={f.recurrence} onChange={set('recurrence')}><option value="none">O singură dată</option><option value="weekly">În fiecare săptămână</option></select></Field>
        {f.recurrence === 'weekly' && <Field label="Recurentă până la"><input type="date" value={f.recurrenceUntil} onChange={set('recurrenceUntil')} /></Field>}
        <label className="row small"><input type="checkbox" checked={f.favorite} onChange={set('favorite')} /> Salvează ca traseu favorit (îl republici dintr-un clic)</label>
      </section>

      <button type="submit" className="btn primary cx-wiz-cta" disabled={busy}>{busy ? 'Se publică…' : <>Publică traseul <ArrowRight className="ico-sm" aria-hidden /></>}</button>
      <p className="cx-wiz-note small muted">Îți arătăm imediat coletele potrivite de pe traseu.</p>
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

export function ParcelForm({ say, reload, cfg, go, routes, session }) {
  const [f, setF] = useState(emptyParcel);
  const [done, setDone] = useState(null); // { id, n } după publicare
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

  // verificare instantă: șoferi cu trasee active potrivite pentru plecare → destinație în fereastra de date
  const live = (() => {
    if (!a || !b) return null;
    const probe = { fromLat: a.lat, fromLon: a.lon, toLat: b.lat, toLon: b.lon, category: f.category, weightKg: +f.weightKg || 1,
      lengthCm: +f.lengthCm || 30, widthCm: +f.widthCm || 20, heightCm: +f.heightCm || 10, pickupMode: f.pickupMode, deliveryMode: f.deliveryMode, meetingFlexible: true };
    const rs = routesInWindow(routes, { availableFrom: f.availableFrom, deliverBy: f.deliverBy, excludeUser: session?.uid });
    try { return matchRoutes(probe, rs, { commission: api.extraCommission(cfg) }); } catch { return []; }
  })();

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
      let n = null;
      try { n = matchRoutes(p, (routes || []).filter((r) => r.driverUser !== session?.uid), { commission: api.extraCommission(cfg) }).length; } catch { n = null; }
      say(`Coletul ${p.code || ''} a fost publicat. Șoferii de pe ruta ta sunt anunțați.`, 'ok');
      await reload();
      setDone({ id: p.id, code: p.code, n });
    } catch (er) { say(er.message, 'err'); }
    setBusy(false);
  };

  const errCount = Object.keys(errors).length;
  if (done) {
    return (
      <PublishedScreen title="Cererea e publicată!" text={`${done.code ? `Cod ${done.code}. ` : ''}${done.n == null ? 'Șoferii de pe direcția ta sunt anunțați.' : done.n === 0 ? 'Încă nu avem șoferi potriviți, dar îi anunțăm când apare unul pe direcția ta.' : `Am găsit ${done.n} ${done.n === 1 ? 'șofer potrivit' : 'șoferi potriviți'}.`}`}
        actions={<><button className="btn primary" onClick={() => nav('colet/' + done.id)}>Vezi cererea</button>
          <button className="btn" onClick={() => (go ? go('extra', 'activitate') : nav('activitate'))}>Coletele mele</button>
          <button className="btn" onClick={() => nav('')}>Înapoi la hartă</button></>} />
    );
  }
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
        {errCount > 0 && <ErrorList errors={errors} />}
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

        {live && (
          <section className={`card cx-live ${live.length ? 'yes' : 'no'}`} aria-live="polite" data-testid="cx-live">
            {live.length ? (
              <>
                <div className="cx-live-head"><Check className="ico" aria-hidden /><b>{live.length === 1 ? 'Există 1 șofer disponibil' : `Există ${live.length} șoferi disponibili`} pe traseul selectat</b></div>
                <ul className="cx-live-list">
                  {live.slice(0, 3).map(({ route: r, m }) => (
                    <li key={r.id}><Truck className="ico-sm" aria-hidden /> <span><b>{r.driverName || 'Șofer'}</b>{r.driverVerified ? ' ✓' : ''} · {r.fromCity} → {r.toCity} · pleacă {fmtDate(r.departAt)}{m.detourKm > 0.5 ? ` · abatere ~${Math.round(m.detourKm)} km` : ''}</span></li>
                  ))}
                </ul>
                <p className="small muted">Continuă și publică cererea: șoferii potriviți o văd imediat și îți pot trimite oferte. Le poți scrie și direct, din pagina coletului.</p>
              </>
            ) : (
              <div className="cx-live-head"><MapPin className="ico" aria-hidden /><span><b>Momentan nu există șoferi pe acest traseu</b> în perioada aleasă. Publică cererea: șoferii care adaugă un traseu potrivit o văd imediat.</span></div>
            )}
          </section>
        )}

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
      {errCount > 0 && <ErrorList errors={errors} />}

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
