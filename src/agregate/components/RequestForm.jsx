import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card, Checkbox, Input, PageHeader, Select, Textarea, cn } from '../../components/kit';
import { addDays } from '../../utils';
import * as api from '../api';
import { asphaltTonnes, fmtNum, MODES_BY, num, qtyText, sortLabel, toTonnes } from '../logic';
import { secOf, SECTIONS } from '../materials';
import { Choice, CountySelect, F, Files, go, imgOf, Note, Num, placeText, PlacePicker, Rows, useAct, useAgg } from './common';
import QuantityCalc from './QuantityCalc';
import Slots, { slotsOut } from './Slots';
import { AsfaltFields, BetonFields, MachineFields, specsOut } from './Specs';
import { AuthGate } from './Account';

const STEPS = ['Ce ai nevoie', 'Livrare', 'Contact'], DRAFT = 'agg:cerere';     // ciorna rămâne doar în fila curentă (sessionStorage), ca să nu se piardă la autentificare
const load = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || {}; } catch { return {}; } };
const TABS = SECTIONS.filter((s) => s.key !== 'transport');
const WORK_UNITS = [['lucrare', 'la lucrare (preț total)'], ['m2', 'metri pătrați'], ['m3', 'metri cubi'], ['ore', 'ore'], ['zile', 'zile']];

// câte firme primesc cererea: întrebăm serverul după ce există produsul și punctul pe hartă
function Reach({ f, radius }) {
  const [n, setN] = useState(null); const { lat, lng } = f.place, pump = !!f.specs.pump;
  useEffect(() => {
    if (lat == null || !f.category) { setN(null); return undefined; }
    let on = true; const t = setTimeout(() => api.countEligible({ category: f.category, mode: f.mode, pump, lat, lng, radius }).then((x) => on && setN(x), () => on && setN(null)), 350);
    return () => { on = false; clearTimeout(t); };
  }, [f.category, f.mode, pump, lat, lng, radius]);
  if (n == null) return <p className="text-[13px] text-muted">Alege locul ca să vezi câte firme primesc cererea.</p>;
  return <p className="text-[13.5px]" aria-live="polite" data-testid="reach">{n === 0 ? <span className="text-warn">Nicio firmă înscrisă în această rază. Mărește raza sau publică oricum: cererea rămâne în lista publică.</span> : <><b>{n === 1 ? 'O firmă primește' : `${n} firme primesc`}</b> cererea simultan.</>}</p>;
}

export default function RequestForm({ slug, mode }) {
  const { me, meta, session, reload, say } = useAgg();
  const [act, busy] = useAct(), [err, setErr] = useState('');
  const from = `${slug || ''}/${mode || ''}`, cats = meta?.categories || [];
  const [step, setStepRaw] = useState(() => { const d = load(); return d.from === from ? d.step || 0 : 0; });
  const [f, setF] = useState(() => {
    const d = load(), m = me?.member, back = d.from === from, sec = TABS.find((s) => 's-' + s.key === slug)?.key, cat = slug && slug !== '_' && !sec ? slug : '';      // back = aceeași cerere, reluată după autentificare
    return { section: 'agregate', granulation: '', qty: '', unit: 't', by: 'm2', place: {}, address: '', pickup_county: '', pickup_locality: '', pickup_address: '', delivery_date: addDays(3), time_from: '', time_to: '', many: false, slots: [], radius: '50', radius_x: '', urgent: false, truck_access: 'mare', unload_conditions: '', notes: '', photos: [], ...d, from,
      ...(back ? {} : { ...(sec ? { section: sec, category: '', mode: '' } : cat ? { category: cat, section: '', mode: '' } : {}), ...(mode ? { mode } : {}), specs: {}, granulation: '' }),
      ...(back ? {} : { category: cat || '' }), specs: back ? d.specs || {} : {}, contact_name: d.contact_name || m?.contact_name || '', phone: d.phone || m?.phone || '', client_kind: d.client_kind || (m?.is_client_pj && !m?.is_client_pf ? 'pj' : 'pf'), company_name: d.company_name || m?.company_name || me?.company?.name || '', cui: d.cui || m?.cui || me?.company?.cui || '', terms: !!m };
  });
  const cat = cats.find((c) => c.slug === f.category), section = secOf(cat) || f.section || 'agregate', modes = MODES_BY[section], md = modes.some(([k]) => k === f.mode) ? f.mode : modes[0][0];
  const g = { ...f, section, mode: md }, inSec = cats.filter((c) => secOf(c) === section), beton = section === 'beton', asfalt = section === 'asfalt', work = section === 'lucrari', machine = section === 'utilaje' || work, full = md === 'executie';
  const unit = beton ? 'm3' : asfalt ? 't' : work ? (WORK_UNITS.some(([k]) => k === f.unit) ? f.unit : 'lucrare') : machine ? (['ore', 'zile'].includes(f.unit) ? f.unit : 'ore') : ['t', 'm3', 'curse'].includes(f.unit) ? f.unit : 't';
  const grans = (meta?.granulations || []).filter((x) => x.category === f.category || (section === 'agregate' && !x.category && f.category !== 'pamant-vegetal'));
  const density = grans.find((x) => x.label === f.granulation)?.density || cat?.density, byArea = asfalt && (full || f.by === 'm2');
  const qty = byArea ? asphaltTonnes(f.specs.area_m2, f.specs.thickness_cm, f.specs.density || density) : work && unit === 'lucrare' ? 1 : num(f.qty), tons = section === 'agregate' ? toTonnes(f.qty, unit, f.category) : null;
  const radius = f.radius === 'x' ? num(f.radius_x) : Number(f.radius), slots = f.many ? f.slots : [];

  const up = (patch) => setF((o) => { const n = { ...o, ...patch }; try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...n, photos: [], terms: false })); } catch { /* mod privat */ } return n; });
  const spec = (patch) => up({ specs: { ...f.specs, ...patch } });
  const setStep = (n) => { setStepRaw(n); up({ step: n }); };
  const set = (k) => (e) => up({ [k]: e.target.value });

  const check = (s) => {
    if (s === 0) {
      if (!f.category) return work ? 'Alege lucrarea.' : machine ? 'Alege utilajul.' : 'Alege materialul.';
      if (work && (f.specs.job || '').trim().length < 10) return 'Descrie lucrarea în câteva cuvinte (cel puțin 10 caractere).';
      return !(qty > 0) ? (byArea ? 'Completează suprafața și grosimea stratului.' : work ? 'Completează cantitatea lucrării.' : machine ? 'Completează durata.' : 'Completează cantitatea.') : null;
    }
    if (s === 1) {
      if (md === 'transport' && (!f.pickup_county || !f.pickup_locality.trim())) return 'Completează județul și localitatea de încărcare.';
      if (!f.place.county || !f.place.locality?.trim()) return 'Completează județul și localitatea.';
      if (f.place.lat == null) return 'Pune punctul pe hartă.';
      if (!f.address.trim()) return 'Completează adresa.';
      if (f.many ? !slots.length || slots.some((x) => !x.date) : !f.delivery_date) return f.many ? 'Adaugă cel puțin o livrare cu dată.' : 'Alege data dorită.';
      if (beton && md !== 'transport' && !f.many && !f.time_from) return 'Completează ora turnării.';
      if ([f.many ? {} : { from: f.time_from, to: f.time_to }, ...slots].some((x) => x.from && x.to && x.to <= x.from)) return 'Ora de sfârșit trebuie să fie după ora de început.';
      return !(radius >= 1 && radius <= 500) ? 'Completează raza, între 1 și 500 km.' : null;
    }
    if (f.client_kind === 'pj' && (!f.company_name.trim() || !api.roCuiValid(f.cui))) return 'Completează denumirea firmei și un CUI valid.';
    if (f.contact_name.trim().length < 2) return 'Completează numele persoanei de contact.';
    if (f.phone.replace(/\D/g, '').length < 9) return 'Completează un telefon valid.';
    return !f.terms ? 'Acceptă termenii ca să publici cererea.' : null;
  };
  const next = () => { const e = check(step); setErr(e || ''); if (!e) { setStep(step + 1); window.scrollTo(0, 0); } };
  const publish = async () => {
    const e = check(0) || check(1) || check(2); setErr(e || ''); if (e) return;
    await act('pub', async () => {
      const pj = f.client_kind === 'pj';
      await api.saveMember({ terms: true, [pj ? 'is_client_pj' : 'is_client_pf']: true, contact_name: f.contact_name, phone: f.phone, ...(pj ? { company_name: f.company_name, cui: f.cui } : {}) });
      const pick = ({ category, granulation, address, pickup_county, pickup_locality, pickup_address, delivery_date, urgent, truck_access, unload_conditions, notes, photos, contact_name, phone, client_kind }) => ({ category, granulation, address, pickup_county, pickup_locality, pickup_address, delivery_date, urgent, truck_access, unload_conditions, notes, photos, contact_name, phone, client_kind });
      const { place, specs } = f;
      const id = await api.createRequest({ ...pick(f), mode: md, unit, qty: byArea ? null : qty, specs: specsOut({ ...(byArea ? { density, ...specs } : work ? { ...specs, thickness_cm: null } : { ...specs, area_m2: null, thickness_cm: null }), ...(machine ? { operator: specs.operator !== false, fuel: specs.fuel !== false } : {}) }), slots: slotsOut(slots), ...(f.many ? {} : { time_from: f.time_from, time_to: f.time_to }), radius_km: radius, county: place.county, locality: place.locality, lat: place.lat, lng: place.lng });
      try { sessionStorage.removeItem(DRAFT); } catch { /* */ }
      await reload(); say('Cererea a fost publicată. I-am anunțat pe furnizorii eligibili din raza aleasă.', 'ok'); go('cerere/' + id);
    });
  };
  const nav = (
    <div className="mt-6 flex gap-2.5">
      {step > 0 && <Button size="lg" onClick={() => { setStep(step - 1); setErr(''); window.scrollTo(0, 0); }}><ArrowLeft />Înapoi</Button>}
      {step < 2 ? <Button size="lg" variant="primary" className="flex-1 sm:flex-none" onClick={next}>Continuă<ArrowRight /></Button> : <Button size="lg" variant="primary" className="flex-1 sm:flex-none" disabled={!!busy} onClick={publish} data-testid="publish">{busy ? 'Se publică…' : 'Publică cererea'}</Button>}
    </div>
  );
  const where = machine || full ? 'Adresa lucrării' : beton || md === 'material' ? 'Adresa șantierului' : 'Adresa de livrare';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Cere oferte" sub="Publicarea este gratuită. Nu trebuie să treci un buget." />
      <ol className="mb-5 grid grid-cols-3 gap-2" aria-label="Pașii cererii">{STEPS.map((t, i) => <li key={t} aria-current={i === step ? 'step' : undefined} className={cn('border-t-[3px] pt-2 text-[13px] font-semibold', i <= step ? 'border-brand text-fg' : 'border-line-2 text-muted')}>{i + 1}. {t}</li>)}</ol>
      <Card className="p-5 sm:p-7">
        {step === 0 && (
          <div className="grid gap-6">
            <div role="tablist" aria-label="Secțiune" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">{TABS.map((s) => <button key={s.key} type="button" role="tab" aria-selected={section === s.key} onClick={() => up({ section: s.key, category: '', mode: '', granulation: '', specs: {} })} className={cn('h-10 shrink-0 rounded-lg px-3.5 text-[13.5px] font-semibold', section === s.key ? 'bg-navy text-white' : 'bg-surface-2 text-fg-2 hover:bg-surface-3')}>{s.name}</button>)}</div>
            <div role="radiogroup" aria-label={work ? 'Lucrare' : machine ? 'Utilaj' : 'Tip material'} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {inSec.map((c) => <button key={c.slug} type="button" role="radio" aria-checked={f.category === c.slug} onClick={() => up({ category: c.slug, section: c.section, granulation: '', mode: md })} className={cn('flex min-h-14 items-center gap-2.5 rounded-xl border p-1.5 pr-2.5 text-left text-[13px] font-semibold leading-tight', f.category === c.slug ? 'border-brand bg-brand-soft' : 'border-line-2 hover:bg-surface-2')}><img src={imgOf(c.slug)} alt="" className="size-11 shrink-0 rounded-lg object-cover" />{c.name}</button>)}
            </div>
            {modes.length > 1 && <div><p className="mb-2 text-[12.5px] font-medium text-fg-2">Ce să includă oferta</p><Choice label="Ce să includă oferta" value={md} onChange={(v) => up({ mode: v })} options={modes} /></div>}
            {f.category && <>
              {!machine && grans.length > 0 && <F label={sortLabel(section)} className="sm:max-w-xs"><Select value={f.granulation} onChange={(e) => up({ granulation: e.target.value, specs: { ...f.specs, density: '' } })}><option value="">Nu știu / recomandați voi</option>{grans.map((x) => <option key={x.label}>{x.label}</option>)}</Select></F>}
              {asfalt && <AsfaltFields s={f.specs} set={spec} by={f.by} setBy={(v) => up({ by: v })} density={density} full={full} />}
              {!byArea && <div className="grid grid-cols-2 gap-4 sm:max-w-md">{!(work && unit === 'lucrare') && <F label={work ? 'Cantitate' : machine ? 'Durată' : beton ? 'Cantitate, m³' : asfalt ? 'Cantitate, tone' : 'Cantitate'} required><Num value={f.qty} onChange={set('qty')} placeholder={machine ? 'ex. 4' : 'ex. 20'} /></F>}
                {!beton && !asfalt && <F label={work ? 'Cum se măsoară' : 'Unitate de măsură'} className={work && unit === 'lucrare' ? 'col-span-2' : undefined}><Select value={unit} onChange={set('unit')}>{work ? WORK_UNITS.map(([k, t]) => <option key={k} value={k}>{t}</option>) : machine ? <><option value="ore">ore</option><option value="zile">zile</option></> : <><option value="t">tone</option><option value="m3">metri cubi</option><option value="curse">curse</option></>}</Select></F>}</div>}
              {unit === 'm3' && tons && <p className="-mt-3 text-[13px] text-muted">Circa {fmtNum(tons)} tone, după densitatea orientativă a materialului.</p>}
              {(section === 'agregate' && unit !== 'curse' || beton) && <details><summary className="cursor-pointer text-[13.5px] font-semibold text-brand-fg">Calculează cantitatea din dimensiuni</summary><div className="mt-3"><QuantityCalc key={f.category} slug={f.category} volumeOnly={beton} onUse={(m3) => up({ qty: String(m3).replace('.', ','), unit: 'm3' })} /></div></details>}
              {beton && <BetonFields s={f.specs} set={spec} transport={md === 'transport'} />}
              {machine && <MachineFields s={f.specs} set={spec} pump={f.category === 'pompa-beton'} work={work} />}
            </>}
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-6">
            {md === 'transport' && <fieldset className="grid gap-4 rounded-xl border border-line p-4"><legend className="px-1 text-[13.5px] font-semibold">De unde se încarcă</legend><div className="grid gap-4 sm:grid-cols-2"><F label="Județ" required><CountySelect value={f.pickup_county} onChange={(v) => up({ pickup_county: v })} /></F><F label="Localitate" required><Input value={f.pickup_locality} maxLength={80} onChange={set('pickup_locality')} /></F></div><F label="Adresa de încărcare" hint="O vede doar transportatorul ales."><Input value={f.pickup_address} maxLength={250} onChange={set('pickup_address')} /></F></fieldset>}
            <PlacePicker value={f.place} onChange={(place) => up({ place })} />
            <F label={where} required hint="O vede doar firma pe care o alegi. Public apare doar localitatea."><Input value={f.address} maxLength={250} autoComplete="street-address" onChange={set('address')} /></F>
            <div className="grid gap-4">
              {!machine && <Checkbox checked={f.many} onChange={(e) => up({ many: e.target.checked, ...(e.target.checked && !f.slots.length ? { slots: [{ date: f.delivery_date, from: f.time_from || '08:00', to: '', qty: '' }] } : {}) })} label="Vreau mai multe livrări, pe ore sau pe zile" />}
              {f.many && !machine ? <Slots value={f.slots} onChange={(v) => up({ slots: v })} unit={{ t: 't', m3: 'm³', curse: 'curse' }[unit]} total={qty} />
                : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><F label={beton ? 'Data turnării' : full ? 'Data execuției' : 'Data dorită'} required className="max-sm:col-span-2"><Input type="date" value={f.delivery_date} min={addDays(0)} max={addDays(180)} onChange={set('delivery_date')} /></F><F label={beton ? 'Ora turnării' : 'De la ora'} required={beton && md !== 'transport'}><Input type="time" value={f.time_from} onChange={set('time_from')} /></F><F label="Până la ora"><Input type="time" value={f.time_to} onChange={set('time_to')} /></F></div>}
              <div className="sm:max-w-sm"><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Când ai nevoie</p><Choice label="Când ai nevoie" cols="grid-cols-2" value={f.urgent ? 'u' : 'p'} onChange={(v) => up({ urgent: v === 'u' })} options={[['p', 'Programată'], ['u', 'Urgentă']]} /></div>
            </div>
            <div className="grid gap-3 rounded-xl border border-line bg-surface-2 p-4"><p className="text-[13.5px] font-semibold">Trimite cererea firmelor aflate la cel mult</p><Choice label="Raza cererii" cols="grid-cols-3 sm:grid-cols-5" value={f.radius} onChange={(v) => up({ radius: v })} options={[['10', '10 km'], ['25', '25 km'], ['50', '50 km'], ['100', '100 km'], ['x', 'Alta']]} />{f.radius === 'x' && <F label="Raza, km" className="max-w-40"><Num value={f.radius_x} onChange={(e) => up({ radius_x: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></F>}<Reach f={g} radius={radius || 50} /></div>
            <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Accesul la locație</p><Choice label="Accesul la locație" cols="sm:grid-cols-2" value={f.truck_access} onChange={(v) => up({ truck_access: v })} options={[['mare', beton ? 'Intră autobetoniera' : 'Camion mare', 'Drum lat, loc de întoarcere'], ['mic', 'Doar camion mic', 'Stradă îngustă sau limită de tonaj']]} /></div>
            <F label={machine || full ? 'Condiții de acces' : 'Condiții de acces și descărcare'}><Input value={f.unload_conditions} maxLength={300} onChange={set('unload_conditions')} placeholder={beton ? 'ex. pantă, cabluri joase, loc pentru calarea pompei' : 'ex. basculare în curte, lângă poartă'} /></F>
            <F label={beton ? 'Observații tehnice' : 'Observații'} hint="Nu scrie aici telefonul sau adresa: observațiile sunt publice."><Textarea value={f.notes} maxLength={1000} onChange={set('notes')} /></F>
          </div>
        )}
        {step === 2 && (
          <AuthGate intro="Intră în cont ca să publici cererea. Ce ai completat până acum se păstrează.">
            <div className="grid gap-6">
              <Choice label="Tip client" cols="grid-cols-2" value={f.client_kind} onChange={(v) => up({ client_kind: v })} options={[['pf', 'Persoană fizică'], ['pj', 'Firmă']]} />
              {f.client_kind === 'pj' && <div className="grid gap-4 sm:grid-cols-2"><F label="Denumire firmă" required><Input value={f.company_name} maxLength={160} onChange={set('company_name')} /></F><F label="CUI" required><Input value={f.cui} maxLength={14} onChange={set('cui')} /></F></div>}
              <div className="grid gap-4 sm:grid-cols-2"><F label="Persoană de contact" required><Input value={f.contact_name} maxLength={120} autoComplete="name" onChange={set('contact_name')} /></F><F label="Telefon" required hint="Îl vede doar firma aleasă."><Input type="tel" value={f.phone} maxLength={25} autoComplete="tel" onChange={set('phone')} /></F></div>
              {session.loggedIn && <Files label="Fotografii cu locul (opțional)" value={f.photos} onChange={(photos) => up({ photos })} max={6} />}
              <Rows items={[[machine ? 'Utilaj' : 'Material', `${cat?.name || ''}${f.granulation ? ', ' + f.granulation : ''}`], [machine ? 'Durată' : 'Cantitate', qtyText(qty, unit)], ['Oferta include', modes.find(([k]) => k === md)[1] + (f.specs.pump && beton ? ', cu pompă' : '')], [full || machine ? 'Loc' : 'Livrare', f.place.locality ? placeText(f.place.county, f.place.locality) : null], slots.length > 0 && ['Livrări programate', slots.length]]} />
              {!me?.member && <Checkbox checked={f.terms} onChange={(e) => up({ terms: e.target.checked })} label={<>Sunt de acord cu <a className="underline" href={`${import.meta.env.BASE_URL}#/termeni`} target="_blank" rel="noreferrer">termenii</a> și am citit <a className="underline" href={`${import.meta.env.BASE_URL}#/confidentialitate`} target="_blank" rel="noreferrer">politica de confidențialitate</a>.</>} />}
            </div>
          </AuthGate>
        )}
        {err && <Note tone="bad" className="mt-5" role="alert">{err}</Note>}
        {(step < 2 || session.loggedIn) && nav}
      </Card>
    </div>
  );
}
