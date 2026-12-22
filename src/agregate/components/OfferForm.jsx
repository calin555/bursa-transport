import { useState } from 'react';
import { Button, Card, Input, Select, Textarea } from '../../components/kit';
import { addDays } from '../../utils';
import * as api from '../api';
import { BASIS, fmtNum, lei, num, offerTotals, toTonnes, UNIT_SHORT, VAT } from '../logic';
import { Choice, F, Files, Note, Num, useAct, useAgg } from './common';

const s = (v) => (v == null ? '' : String(v).replace('.', ','));
export default function OfferForm({ r, offer, onDone }) {
  const { meta } = useAgg();
  const [act, busy] = useAct();
  const needM = r.mode !== 'transport', needT = r.mode !== 'material', vat = Number(meta?.vat_rate ?? 21);
  const [f, setF] = useState(() => {
    const o = offer || {}, pu = o.price_unit || (r.unit === 'm3' ? 'm3' : 't');
    return { material_unit_ron: s(o.material_unit_ron), price_unit: pu, qty: s(o.qty ?? (r.unit === pu ? r.qty : r.unit === 'm3' ? toTonnes(r.qty, 'm3', r.category) : '')), transport_basis: o.transport_basis || 'cursa', transport_rate_ron: s(o.transport_rate_ron), transport_units: s(o.transport_units ?? (r.unit === 'curse' ? r.qty : '1')), vat_mode: o.vat_mode || 'inclus', trips: s(o.trips ?? (r.unit === 'curse' ? Math.ceil(r.qty) : '1')), qty_available: s(o.qty_available), delivery_date: o.delivery_date || r.delivery_date, valid_until: o.valid_until && o.valid_until >= addDays(0) ? o.valid_until : addDays(3), origin: o.origin || '', docs: o.docs || [], notes: o.notes || '', recalc_mode: o.recalc_mode || 'real', tolerance_pct: s(o.tolerance_pct ?? 10) };
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const same = r.unit === f.price_unit;
  const t = offerTotals({ ...f, qty: same ? r.qty : f.qty, ...(needM ? {} : { material_unit_ron: 0 }), ...(needT ? {} : { transport_rate_ron: 0 }) }, vat);
  const send = async (e) => {
    e.preventDefault();
    const p = { ...f, request_id: r.id }; for (const k of ['material_unit_ron', 'qty', 'transport_rate_ron', 'transport_units', 'trips', 'qty_available', 'tolerance_pct']) p[k] = num(f[k]);
    if (await act('of', () => api.submitOffer(p), offer ? 'Oferta a fost actualizată' : 'Oferta a fost trimisă clientului')) onDone();
  };
  return (
    <Card as="form" className="p-5 sm:p-6" onSubmit={send} noValidate>
      <h2 className="font-display text-[19px] font-semibold">{offer ? 'Actualizează oferta' : 'Trimite o ofertă'}</h2>
      <p className="mt-1 text-[13px] text-muted">Oferta o vede doar clientul. Ceilalți ofertanți nu văd prețul tău.</p>
      <div className="mt-5 grid gap-5">
        {needM && <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Material</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <F label="Preț, lei" required><Num value={f.material_unit_ron} onChange={set('material_unit_ron')} /></F>
            <F label="Pentru"><Select value={f.price_unit} onChange={set('price_unit')}><option value="t">o tonă</option><option value="m3">un metru cub</option></Select></F>
            {!same && <F label={`Cantitate, ${UNIT_SHORT[f.price_unit]}`} required hint={`Clientul a cerut ${fmtNum(r.qty)} ${UNIT_SHORT[r.unit]}`}><Num value={f.qty} onChange={set('qty')} /></F>}
            <F label="Disponibil în stoc"><Num value={f.qty_available} onChange={set('qty_available')} /></F>
          </div>
          <F label="Proveniența materialului" required><Input value={f.origin} maxLength={200} onChange={set('origin')} placeholder="ex. balastiera proprie, râul Someș" /></F></fieldset>}
        {needT && <fieldset className="grid gap-4"><legend className="mb-2 text-[14px] font-semibold">Transport</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <F label="Tarif, lei" required><Num value={f.transport_rate_ron} onChange={set('transport_rate_ron')} /></F>
            <F label="Tarifare"><Select value={f.transport_basis} onChange={set('transport_basis')}>{Object.entries(BASIS).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</Select></F>
            <F label={{ cursa: 'Câte curse plătește', km: 'Câți km plătește', tona: 'Câte tone', ora: 'Câte ore' }[f.transport_basis]} required><Num value={f.transport_units} onChange={set('transport_units')} /></F>
            <F label="Număr de curse" required><Num value={f.trips} onChange={set('trips')} /></F>
          </div></fieldset>}
        <div className="grid gap-3 sm:grid-cols-3">
          <F label="TVA"><Select value={f.vat_mode} onChange={set('vat_mode')}>{Object.entries(VAT).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</Select></F>
          <F label="Data livrării" required><Input type="date" value={f.delivery_date} min={addDays(0)} onChange={set('delivery_date')} /></F>
          <F label="Ofertă valabilă până la" required><Input type="date" value={f.valid_until} min={addDays(0)} max={addDays(60)} onChange={set('valid_until')} /></F>
        </div>
        <div><p className="mb-1.5 text-[12.5px] font-medium text-fg-2">Dacă la cântar iese altă cantitate</p><Choice label="Recalculare" cols="sm:grid-cols-2" value={f.recalc_mode} onChange={(v) => setF({ ...f, recalc_mode: v })} options={[['real', 'Se plătește cantitatea cântărită', 'Prețul se recalculează după bon'], ['fix', 'Preț fix', 'Totalul nu se schimbă']]} />
          {f.recalc_mode === 'real' && <F className="mt-3 max-w-xs" label="Toleranță în plus, %" hint="Peste acest procent, clientul plătește diferența doar dacă o acceptă."><Num value={f.tolerance_pct} onChange={set('tolerance_pct')} /></F>}</div>
        <Files label="Documente de calitate (opțional)" value={f.docs} onChange={(docs) => setF({ ...f, docs })} max={5} pdf />
        <F label="Observații"><Textarea value={f.notes} maxLength={1000} onChange={set('notes')} /></F>
      </div>
      <Note tone="ok" className="mt-5"><dl className="grid gap-1" aria-live="polite">{needM && <div className="flex justify-between"><dt>Material</dt><dd className="tnum">{lei(t.material)}</dd></div>}{needT && <div className="flex justify-between"><dt>Transport</dt><dd className="tnum">{lei(t.transport)}</dd></div>}{t.vat > 0 && <div className="flex justify-between"><dt>TVA {fmtNum(vat)}%</dt><dd className="tnum">{lei(t.vat)}</dd></div>}<div className="mt-1 flex justify-between border-t border-line-2 pt-2 text-[16px] font-semibold text-fg"><dt>Total pentru client</dt><dd className="tnum" data-testid="offer-total">{lei(t.total)}</dd></div></dl></Note>
      <Button type="submit" size="lg" variant="primary" className="mt-5 w-full sm:w-auto" disabled={!!busy || !(t.total > 0)}>{busy ? 'Se trimite…' : offer ? 'Salvează oferta' : 'Trimite oferta'}</Button>
    </Card>
  );
}
