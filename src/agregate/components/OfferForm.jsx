import { useState } from 'react';
import { Button, Card, Checkbox, Input, Select, Textarea } from '../../components/kit';
import { addDays } from '../../utils';
import * as api from '../api';
import { BASIS, COVER, coverText, fmtNum, kmText, lei, missing, num, offerTotals, qtyText, toTonnes, UNIT_SHORT, VAT } from '../logic';
import { Choice, F, Files, Note, Num, useAct, useAgg } from './common';

const s = (v) => (v == null ? '' : String(v).replace('.', ','));
const NUMS = ['material_unit_ron', 'qty', 'transport_rate_ron', 'transport_units', 'trips', 'qty_available', 'tolerance_pct', 'pump_ron', 'standby_ron', 'standby_free_min', 'standby_rate_ron', 'labor_ron', 'equipment_ron', 'travel_min', 'lump_ron'];
export default function OfferForm({ r, offer, onDone }) {
  const { meta } = useAgg();
  const [act, busy] = useAct();
  const vat = Number(meta?.vat_rate ?? 21), beton = r.section === 'beton', asfalt = r.section === 'asfalt', can = r.open_needs.filter((n) => r.caps.includes(n)), full = r.mode === 'executie' && r.needs.every((n) => can.includes(n));
  const [f, setF] = useState(() => {
    const o = offer || {}, pu = o.price_unit || (beton || r.unit === 'm3' ? 'm3' : 't'), cov = (o.covers || can).filter((n) => can.includes(n));
    return { covers: cov.length ? cov : can, lump: full && (!offer || (!o.material_unit_ron && !!o.labor_ron)), lump_ron: full && !o.material_unit_ron ? s(o.labor_ron) : '', material_unit_ron: s(o.material_unit_ron), price_unit: pu, qty: s(o.qty ?? (r.unit === pu ? r.qty : r.unit === 'm3' ? toTonnes(r.qty, 'm3', r.category) : '')), transport_basis: o.transport_basis || (beton ? 'mc' : 'cursa'), transport_rate_ron: s(o.transport_rate_ron), transport_units: s(o.transport_units ?? (r.unit === 'curse' || beton ? r.qty : '1')), trips: s(o.trips ?? (r.unit === 'curse' ? Math.ceil(r.qty) : r.slots?.length || '1')),
      pump_ron: s(o.pump_ron || ''), standby_ron: s(o.standby_ron || ''), standby_free_min: s(o.standby_free_min), standby_rate_ron: s(o.standby_rate_ron), labor_ron: full && !o.material_unit_ron ? '' : s(o.labor_ron || ''), equipment_ron: s(o.equipment_ron || ''), vat_mode: o.vat_mode || 'inclus', qty_available: s(o.qty_available), delivery_date: o.delivery_date || r.delivery_date, valid_until: o.valid_until && o.valid_until >= addDays(0) ? o.valid_until : addDays(3), origin: o.origin || '', docs: o.docs || [], notes: o.notes || '', recalc_mode: o.recalc_mode || 'real', tolerance_pct: s(o.tolerance_pct ?? 10), travel_min: s(o.travel_min ?? r.travel_min), feasible: false, tech_notes: o.tech_notes || '' };
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const on = (k) => f.covers.includes(k) && !f.lump, same = r.unit === f.price_unit, crit = r.time_critical && (f.covers.includes('material') || f.covers.includes('transport')), late = crit && r.max_minutes && num(f.travel_min) > r.max_minutes;
  const val = { ...f, qty: same ? r.qty : f.qty }, t = offerTotals(val, vat), miss = missing(r.open_needs, f.covers), varies = on('material') || (on('transport') && ['tona', 'mc'].includes(f.transport_basis));
  const send = async (e) => {
    e.preventDefault();
    const { lump, ...rest } = f, p = { ...rest, request_id: r.id, covers: lump ? r.needs : f.covers }; for (const k of NUMS) p[k] = num(f[k]); if (!lump) delete p.lump_ron;
    if (await act('of', () => api.submitOffer(p), offer ? 'Oferta a fost actualizată' : 'Oferta a fost trimisă clientului')) onDone();
  };
  const LINES = [['material', 'Material', t.material], ['transport', 'Transport', t.transport], ['standby', 'Staționare', t.standby], ['pump', 'Pompare', t.pump], ['labor', 'Manoperă', t.labor], ['equipment', 'Utilaje', t.equipment], ['lump', 'Execuție completă', t.lump]];
  return (
    <Card as="form" className="p-5 sm:p-6" onSubmit={send} noValidate>
      <h2 className="font-display text-[19px] font-semibold">{offer ? 'Actualizează oferta' : 'Trimite o ofertă'}</h2>
      <p className="mt-1 text-[13px] text-muted">Oferta o vede doar clientul. Ceilalți ofertanți nu văd prețul tău.</p>
      <div className="mt-5 grid gap-6">
        {can.length > 1 && <fieldset><legend className="mb-2 text-[14px] font-semibold">Ce acoperă oferta</legend>
          {full && <Choice label="Cum dai prețul" cols="sm:grid-cols-2" value={f.lump ? 'l' : 'c'} onChange={(v) => setF({ ...f, lump: v === 'l', covers: v === 'l' ? r.needs : f.covers })} options={[['l', 'Execuție completă', 'Un singur preț pentru toată lucrarea'], ['c', 'Pe componente', 'Material, transport, manoperă, utilaje']]} />}
          {!f.lump && <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2.5">{can.map((k) => <Checkbox key={k} checked={f.covers.includes(k)} onChange={(e) => setF({ ...f, covers: e.target.checked ? r.needs.filter((n) => n === k || f.covers.includes(n)) : f.covers.filter((n) => n !== k) })} label={COVER[k][0].toUpperCase() + COVER[k].slice(1)} />)}</div>}
        </fieldset>}
        {miss.length > 0 && <Note>Clientul mai caută: {coverText(miss)}. Oferta ta va fi marcată ca parțială, iar el o poate combina cu altă firmă.</Note>}
        {f.lump && <F label="Preț pentru toată lucrarea, lei" required className="sm:max-w-xs"><Num value={f.lump_ron} onChange={set('lump_ron')} /></F>}
        {on('material') && <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">{beton ? 'Beton' : asfalt ? 'Mixtură' : 'Material'}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <F label={beton ? 'Preț pe m³, lei' : asfalt ? 'Preț pe tonă, lei' : 'Preț, lei'} required><Num value={f.material_unit_ron} onChange={set('material_unit_ron')} /></F>
            {!beton && !asfalt && <F label="Pentru"><Select value={f.price_unit} onChange={set('price_unit')}><option value="t">o tonă</option><option value="m3">un metru cub</option></Select></F>}
            {!same && <F label={`Cantitate, ${UNIT_SHORT[f.price_unit]}`} required hint={`Clientul a cerut ${qtyText(r.qty, r.unit)}`}><Num value={f.qty} onChange={set('qty')} /></F>}
            {!beton && <F label="Disponibil în stoc"><Num value={f.qty_available} onChange={set('qty_available')} /></F>}
          </div>
          <F label={beton || asfalt ? 'Stația' : 'Proveniența materialului'} required><Input value={f.origin} maxLength={200} onChange={set('origin')} placeholder={beton || asfalt ? 'ex. stația Huedin' : 'ex. balastiera proprie, râul Someș'} /></F></fieldset>}
        {on('transport') && <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Transport</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <F label="Tarif, lei" required><Num value={f.transport_rate_ron} onChange={set('transport_rate_ron')} /></F>
            <F label="Tarifare"><Select value={f.transport_basis} onChange={set('transport_basis')}>{Object.entries(BASIS).filter(([k]) => k !== 'zi').map(([k, x]) => <option key={k} value={k}>{x}</option>)}</Select></F>
            <F label={{ cursa: 'Câte curse plătește', km: 'Câți km plătește', tona: 'Câte tone', mc: 'Câți m³', ora: 'Câte ore' }[f.transport_basis]} required><Num value={f.transport_units} onChange={set('transport_units')} /></F>
            <F label="Număr de curse" required><Num value={f.trips} onChange={set('trips')} /></F>
          </div>
          {(beton || asfalt) && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><F label="Staționare inclusă, lei" hint="Intră în total. 0 dacă nu se percepe."><Num value={f.standby_ron} onChange={set('standby_ron')} /></F><F label="Minute gratuite pe cursă"><Num value={f.standby_free_min} onChange={set('standby_free_min')} /></F><F label="Peste ele, lei pe oră" hint="Clientul îl vede înainte să accepte."><Num value={f.standby_rate_ron} onChange={set('standby_rate_ron')} /></F></div>}</fieldset>}
        {(on('pompare') || on('manopera') || on('utilaje')) && <fieldset><legend className="mb-2 text-[14px] font-semibold">Servicii</legend><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{on('pompare') && <F label="Pompare, total lei" required hint={r.specs?.boom_m ? `Braț cerut: ${fmtNum(r.specs.boom_m)} m` : null}><Num value={f.pump_ron} onChange={set('pump_ron')} /></F>}{on('manopera') && <F label="Manoperă, total lei" required><Num value={f.labor_ron} onChange={set('labor_ron')} /></F>}{on('utilaje') && <F label="Utilaje, total lei" required><Num value={f.equipment_ron} onChange={set('equipment_ron')} /></F>}</div></fieldset>}
        {crit && <fieldset className="grid gap-3 rounded-xl border border-line-2 bg-surface-2 p-4"><legend className="px-1 text-[14px] font-semibold">Fezabilitatea livrării</legend>
          <p className="text-[13px] leading-relaxed text-muted">Estimarea noastră: circa {r.travel_min} minute, la {kmText(r.distance_km)} în linie dreaptă, fără trafic și restricții. Corecteaz-o după traseul real.</p>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]"><F label="Timp de transport, minute" required><Num value={f.travel_min} onChange={set('travel_min')} /></F><F label="Condiții tehnologice" required={!!late} hint={late ? `Depășește limita stației tale, de ${r.max_minutes} minute. Scrie cum menții calitatea.` : asfalt ? 'ex. temperatura la sosire, prelate, vremea minimă' : 'ex. timp maxim până la turnare, aditivi, temperatură'}><Input value={f.tech_notes} maxLength={800} onChange={set('tech_notes')} /></F></div>
          <Checkbox checked={f.feasible} onChange={(e) => setF({ ...f, feasible: e.target.checked })} label="Confirm că materialul ajunge și poate fi pus în operă în condițiile cerute" /></fieldset>}
        <div className="grid gap-3 sm:grid-cols-3">
          <F label="TVA"><Select value={f.vat_mode} onChange={set('vat_mode')}>{Object.entries(VAT).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</Select></F>
          <F label={r.mode === 'executie' || r.mode === 'utilaje' ? 'Data începerii' : 'Data livrării'} required><Input type="date" value={f.delivery_date} min={addDays(0)} onChange={set('delivery_date')} /></F>
          <F label="Ofertă valabilă până la" required><Input type="date" value={f.valid_until} min={addDays(0)} max={addDays(60)} onChange={set('valid_until')} /></F>
        </div>
        {varies && <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Dacă se livrează altă cantitate</p><Choice label="Recalculare" cols="sm:grid-cols-2" value={f.recalc_mode} onChange={(v) => setF({ ...f, recalc_mode: v })} options={[['real', 'Se plătește cantitatea livrată', 'Prețul se recalculează după bon'], ['fix', 'Preț fix', 'Totalul nu se schimbă']]} />
          {f.recalc_mode === 'real' && <F className="mt-3 max-w-xs" label="Toleranță în plus, %" hint="Peste acest procent, clientul plătește diferența doar dacă o acceptă."><Num value={f.tolerance_pct} onChange={set('tolerance_pct')} /></F>}</div>}
        <Files label={beton || asfalt ? 'Certificate și documente de conformitate (opțional)' : 'Documente de calitate (opțional)'} value={f.docs} onChange={(docs) => setF({ ...f, docs })} max={5} pdf />
        <F label="Observații"><Textarea value={f.notes} maxLength={1000} onChange={set('notes')} /></F>
      </div>
      <Note tone="ok" className="mt-5"><dl className="grid gap-1" aria-live="polite">{LINES.filter(([, , v]) => v > 0).map(([k, l, v]) => <div key={k} className="flex justify-between"><dt>{l}</dt><dd className="tnum">{lei(v)}</dd></div>)}{t.vat > 0 && <div className="flex justify-between"><dt>TVA {fmtNum(vat)}%</dt><dd className="tnum">{lei(t.vat)}</dd></div>}<div className="mt-1 flex justify-between border-t border-line-2 pt-2 text-[16px] font-semibold text-fg"><dt>Total pentru client</dt><dd className="tnum" data-testid="offer-total">{lei(t.total)}</dd></div></dl></Note>
      <Button type="submit" size="lg" variant="primary" className="mt-5 w-full sm:w-auto" disabled={!!busy || !(t.total > 0) || (crit && !f.feasible)}>{busy ? 'Se trimite…' : offer ? 'Salvează oferta' : 'Trimite oferta'}</Button>
      {crit && !f.feasible && <p className="mt-2 text-[13px] text-muted">Confirmă fezabilitatea livrării ca să poți trimite oferta.</p>}
    </Card>
  );
}
