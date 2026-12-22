import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card, Checkbox, Input, PageHeader, Select, Textarea, cn } from '../../components/kit';
import { addDays } from '../../utils';
import * as api from '../api';
import { MODES, num, qtyText, toTonnes, fmtNum } from '../logic';
import { materialOf } from '../materials';
import { Choice, CountySelect, F, Files, imgOf, Note, Num, placeText, PlacePicker, Rows, useAct, useAgg, go } from './common';
import QuantityCalc from './QuantityCalc';
import { AuthGate } from './Account';

const STEPS = ['Material', 'Livrare', 'Contact'];
const DRAFT = 'agg:cerere';     // ciorna rămâne doar în fila curentă (sessionStorage), ca să nu se piardă la autentificare
const load = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || {}; } catch { return {}; } };

export default function RequestForm({ slug, mode }) {
  const { me, meta, session, reload, say } = useAgg();
  const [act, busy] = useAct();
  const [step, setStepRaw] = useState(() => { const d = load(); return d.from === `${slug || ''}/${mode || ''}` ? d.step || 0 : 0; });
  const [f, setF] = useState(() => {
    const from = `${slug || ''}/${mode || ''}`, d = load(), m = me?.member, back = d.from === from;   // back = aceeași cerere, reluată după autentificare
    return { mode: MODES[mode] ? mode : 'material_transport', granulation: '', qty: '', unit: 't', place: {}, address: '', pickup_county: '', pickup_locality: '', pickup_address: '', delivery_date: addDays(3), urgent: false, truck_access: 'mare', unload_conditions: '', notes: '', photos: [], ...d, from,
      category: (!back && slug && slug !== '_' ? slug : d.category || (slug !== '_' && slug)) || '', ...(!back && MODES[mode] ? { mode } : {}), contact_name: d.contact_name || m?.contact_name || '', phone: d.phone || m?.phone || '', client_kind: d.client_kind || (m?.is_client_pj && !m?.is_client_pf ? 'pj' : 'pf'), company_name: d.company_name || m?.company_name || me?.company?.name || '', cui: d.cui || m?.cui || me?.company?.cui || '', terms: !!m };
  });
  const [err, setErr] = useState('');
  const up = (patch) => setF((o) => { const n = { ...o, ...patch }; try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...n, photos: [], terms: false })); } catch { /* mod privat */ } return n; });
  const setStep = (n) => { setStepRaw(n); up({ step: n }); };
  const set = (k) => (e) => up({ [k]: e.target.value });
  const grans = (meta?.granulations || []).filter((g) => (f.category === 'pamant-vegetal' ? g.category === f.category : !g.category || g.category === f.category));
  const tons = toTonnes(f.qty, f.unit, f.category);

  const check = (s) => {
    if (s === 0) return !f.category ? 'Alege materialul.' : !(num(f.qty) > 0) ? 'Completează cantitatea.' : null;
    if (s === 1) {
      if (f.mode === 'transport' && (!f.pickup_county || !f.pickup_locality.trim())) return 'Completează județul și localitatea de încărcare.';
      if (!f.place.county || !f.place.locality?.trim()) return 'Completează județul și localitatea.';
      if (f.place.lat == null) return 'Pune punctul de livrare pe hartă.';
      if (!f.address.trim()) return 'Completează adresa de livrare.';
      if (!f.delivery_date) return 'Alege data dorită.';
      return null;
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
      const { place, terms: _t, company_name: _c, cui: _u, step: _s, from: _f, ...rest } = f;
      const id = await api.createRequest({ ...rest, qty: num(f.qty), county: place.county, locality: place.locality, lat: place.lat, lng: place.lng });
      try { sessionStorage.removeItem(DRAFT); } catch { /* */ }
      await reload(); say('Cererea a fost publicată. I-am anunțat pe furnizorii și transportatorii din apropiere.', 'ok'); go('cerere/' + id);
    });
  };
  const nav = (
    <div className="mt-6 flex gap-2.5">
      {step > 0 && <Button size="lg" onClick={() => { setStep(step - 1); setErr(''); window.scrollTo(0, 0); }}><ArrowLeft />Înapoi</Button>}
      {step < 2 ? <Button size="lg" variant="primary" className="flex-1 sm:flex-none" onClick={next}>Continuă<ArrowRight /></Button> : <Button size="lg" variant="primary" className="flex-1 sm:flex-none" disabled={!!busy} onClick={publish} data-testid="publish">{busy ? 'Se publică…' : 'Publică cererea'}</Button>}
    </div>
  );
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Cere oferte" sub="Publicarea este gratuită. Nu trebuie să treci un buget." />
      <ol className="mb-5 grid grid-cols-3 gap-2" aria-label="Pașii cererii">{STEPS.map((t, i) => <li key={t} aria-current={i === step ? 'step' : undefined} className={cn('border-t-[3px] pt-2 text-[13px] font-semibold', i <= step ? 'border-brand text-fg' : 'border-line-2 text-muted')}>{i + 1}. {t}</li>)}</ol>
      <Card className="p-5 sm:p-7">
        {step === 0 && (
          <div className="grid gap-6">
            <div><p className="mb-2 text-[12.5px] font-medium text-fg-2">De ce ai nevoie?</p><Choice label="De ce ai nevoie" value={f.mode} onChange={(v) => up({ mode: v })} options={Object.entries(MODES)} /></div>
            <div>
              <p className="mb-2 text-[12.5px] font-medium text-fg-2">Tip material<span className="text-brand"> *</span></p>
              <div role="radiogroup" aria-label="Tip material" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(meta?.categories || []).map((c) => <button key={c.slug} type="button" role="radio" aria-checked={f.category === c.slug} onClick={() => up({ category: c.slug, granulation: '' })} className={cn('flex min-h-14 items-center gap-2.5 rounded-xl border p-1.5 pr-2.5 text-left text-[13px] font-semibold leading-tight', f.category === c.slug ? 'border-brand bg-brand-soft' : 'border-line-2 hover:bg-surface-2')}><img src={imgOf(materialOf(c.slug) ? c.slug : 'alte-materiale')} alt="" className="size-11 shrink-0 rounded-lg object-cover" />{c.name}</button>)}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <F label="Granulație"><Select value={f.granulation} onChange={set('granulation')}><option value="">Nu știu / oricare</option>{grans.map((g) => <option key={g.label}>{g.label}</option>)}</Select></F>
              <F label="Cantitate" required><Num value={f.qty} onChange={set('qty')} placeholder="ex. 20" /></F>
              <F label="Unitate de măsură"><Select value={f.unit} onChange={set('unit')}><option value="t">tone</option><option value="m3">metri cubi</option><option value="curse">curse</option></Select></F>
            </div>
            {f.unit === 'm3' && tons && <p className="-mt-3 text-[13px] text-muted">Circa {fmtNum(tons)} tone, după densitatea orientativă a materialului.</p>}
            {f.unit !== 'curse' && <details><summary className="cursor-pointer text-[13.5px] font-semibold text-brand-fg">Calculează cantitatea din dimensiuni</summary><div className="mt-3"><QuantityCalc key={f.category} slug={f.category} onUse={(m3) => up({ qty: String(m3).replace('.', ','), unit: 'm3' })} /></div></details>}
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-6">
            {f.mode === 'transport' && <fieldset className="grid gap-4 rounded-xl border border-line p-4"><legend className="px-1 text-[13.5px] font-semibold">De unde se încarcă</legend><div className="grid gap-4 sm:grid-cols-2"><F label="Județ" required><CountySelect value={f.pickup_county} onChange={(v) => up({ pickup_county: v })} /></F><F label="Localitate" required><Input value={f.pickup_locality} maxLength={80} onChange={set('pickup_locality')} /></F></div><F label="Adresa de încărcare" hint="O vede doar transportatorul ales."><Input value={f.pickup_address} maxLength={250} onChange={set('pickup_address')} /></F></fieldset>}
            <PlacePicker value={f.place} onChange={(place) => up({ place })} />
            <F label={f.mode === 'material' ? 'Adresa șantierului' : 'Adresa de livrare'} required hint="O vede doar furnizorul sau transportatorul pe care îl alegi. Public apare doar localitatea."><Input value={f.address} maxLength={250} autoComplete="street-address" onChange={set('address')} /></F>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Data dorită" required><Input type="date" value={f.delivery_date} min={addDays(0)} max={addDays(180)} onChange={set('delivery_date')} /></F>
              <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Când ai nevoie</p><Choice label="Când ai nevoie" cols="grid-cols-2" value={f.urgent ? 'u' : 'p'} onChange={(v) => up({ urgent: v === 'u' })} options={[['p', 'Programată'], ['u', 'Urgentă']]} /></div>
            </div>
            <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Ce camion poate ajunge</p><Choice label="Ce camion poate ajunge" cols="sm:grid-cols-2" value={f.truck_access} onChange={(v) => up({ truck_access: v })} options={[['mare', 'Camion mare', 'Drum lat, loc de întoarcere'], ['mic', 'Doar camion mic', 'Stradă îngustă sau limită de tonaj']]} /></div>
            <F label="Condiții de descărcare"><Input value={f.unload_conditions} maxLength={300} onChange={set('unload_conditions')} placeholder="ex. basculare în curte, lângă poartă" /></F>
            <F label="Observații" hint="Nu scrie aici telefonul sau adresa: observațiile sunt publice."><Textarea value={f.notes} maxLength={1000} onChange={set('notes')} /></F>
          </div>
        )}
        {step === 2 && (
          <AuthGate intro="Intră în cont ca să publici cererea. Ce ai completat până acum se păstrează.">
            <div className="grid gap-6">
              <Choice label="Tip client" cols="grid-cols-2" value={f.client_kind} onChange={(v) => up({ client_kind: v })} options={[['pf', 'Persoană fizică'], ['pj', 'Firmă']]} />
              {f.client_kind === 'pj' && <div className="grid gap-4 sm:grid-cols-2"><F label="Denumire firmă" required><Input value={f.company_name} maxLength={160} onChange={set('company_name')} /></F><F label="CUI" required><Input value={f.cui} maxLength={14} onChange={set('cui')} /></F></div>}
              <div className="grid gap-4 sm:grid-cols-2"><F label="Persoană de contact" required><Input value={f.contact_name} maxLength={120} autoComplete="name" onChange={set('contact_name')} /></F><F label="Telefon" required hint="Îl vede doar ofertantul ales."><Input type="tel" value={f.phone} maxLength={25} autoComplete="tel" onChange={set('phone')} /></F></div>
              {session.loggedIn && <Files label="Fotografii cu locul (opțional)" value={f.photos} onChange={(photos) => up({ photos })} max={6} />}
              <Rows items={[['Material', `${meta?.categories?.find((c) => c.slug === f.category)?.name || ''}${f.granulation ? ', ' + f.granulation : ''}`], ['Cantitate', qtyText(num(f.qty), f.unit)], ['Variantă', MODES[f.mode]], ['Livrare', f.place.locality ? placeText(f.place.county, f.place.locality) : null]]} />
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
