// Utilajele firmei (rolul „Utilaje și servicii”): formular dinamic pe tipul utilajului (câmpurile din MACHINE_SPECS, aceleași
// ca pe server), tarif pe oră / zi / m² / m³ / lucrare, operator și motorină incluse, mobilizare, loc și rază de lucru,
// disponibilitate și fotografii. Serverul (agg_save_vehicle) validează din nou tot.
import { useState } from 'react';
import { CalendarClock, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Input, Select, cn } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import { addDays } from '../../utils';
import * as api from '../api';
import { BASIS, lei } from '../logic';
import { COMPACTOR_TYPES, inclText, MACHINE_BASIS, MACHINE_SPECS, machineText, mobilText, VEHICLES } from '../materials';
import { machineError, machineOut } from '../machines';
import { F, Files, Num, placeText, PlacePicker, Thumb, useAct, useAgg } from './common';

const KINDS = Object.entries(VEHICLES).filter(([, v]) => v.machine);
const c = (v) => (v == null ? '' : String(v).replace('.', ','));
const blank = (p) => ({ kind: 'excavator', label: '', specs: {}, boom_m: '', place: { county: p.county, locality: p.locality, lat: p.lat, lng: p.lng }, radius_km: String(p.radius_km || 50),
  rate_ron: '', rate_basis: 'ora', mobilization_ron: '', operator_included: true, fuel_included: false, available: true, available_from: '', photos: [] });
const fromRow = (x) => ({ ...x, label: x.label || '', specs: Object.fromEntries(Object.entries(x.specs || {}).map(([k, v]) => [k, typeof v === 'number' ? c(v) : v])), boom_m: c(x.boom_m),
  place: { county: x.county, locality: x.locality, lat: x.lat, lng: x.lng, exact: x.lat != null }, radius_km: c(x.radius_km), rate_ron: c(x.rate_ron), mobilization_ron: c(x.mobilization_ron),
  rate_basis: MACHINE_BASIS.includes(x.rate_basis) ? x.rate_basis : 'ora', operator_included: !!x.operator_included, fuel_included: !!x.fuel_included, available_from: x.available_from || '', photos: x.photos || [] });

export default function Machines({ d, reload }) {
  const { dialog, me, say } = useAgg(); const [act, busy] = useAct(); const [f, setF] = useState(null);
  const list = d.vehicles.filter((x) => VEHICLES[x.kind]?.machine);
  const up = (patch) => setF((o) => ({ ...o, ...patch })), spec = (k) => (e) => setF((o) => ({ ...o, specs: { ...o.specs, [k]: e.target.value } }));
  const save = async (e) => {
    e.preventDefault(); const err = machineError(f);
    if (err) { say(err, 'err'); return; }
    if (await act('s', () => api.saveVehicle(machineOut(f)), 'Utilajul a fost salvat')) { setF(null); reload(); }
  };
  const del = async (x) => { if (await dialog.confirm({ title: 'Ștergi utilajul?', confirmLabel: 'Șterge', tone: 'danger' }) && await act('d', () => api.deleteItem('vehicul', x.id), 'Utilajul a fost șters')) reload(); };
  const toggle = async (x, on) => { if (await act('q' + x.id, () => api.saveVehicle({ ...machineOut(fromRow(x)), available: on, available_from: '' }), 'Disponibilitatea a fost actualizată')) reload(); };
  return (
    <div className="grid gap-3" data-testid="machines">
      {!f && <Button variant="primary" className="sm:justify-self-start" onClick={() => setF(blank(me.provider))}><Plus />Adaugă utilaj</Button>}
      {f && <MachineForm f={f} up={up} spec={spec} onSubmit={save} onCancel={() => setF(null)} busy={!!busy} />}
      {!list.length && !f && <Card><EmptyState title="Niciun utilaj înscris">Adaugă excavatoarele, buldozerele, macaralele sau celelalte utilaje. Primești cererile potrivite tipului lor, din raza în care lucrează.</EmptyState></Card>}
      {list.map((x) => (
        <Card key={x.id} className="flex flex-wrap gap-4 p-4" data-testid="machine-card">
          {x.photos?.[0] && <Thumb path={x.photos[0]} pub label="Fotografie utilaj" />}
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex flex-wrap items-center gap-2"><b className="font-display text-[16px] font-semibold">{x.label || VEHICLES[x.kind].label}</b>{x.label && <Badge>{VEHICLES[x.kind].label}</Badge>}{x.available ? <Badge tone="ok">Disponibil</Badge> : <Badge tone="warn">{x.available_from ? `Disponibil din ${new Date(x.available_from + 'T00:00').toLocaleDateString('ro-RO')}` : 'Indisponibil'}</Badge>}</div>
            {machineText(x) && <p className="mt-1 text-[13px] text-fg-2">{machineText(x)}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-1 text-[13px] text-muted"><MapPin className="size-3.5" aria-hidden />{placeText(x.county, x.locality)}{x.radius_km ? `, rază ${x.radius_km} km` : ''}</p>
            <p className="mt-1 text-[13px] text-muted"><b className="font-semibold text-fg tnum">{x.rate_ron ? `${lei(x.rate_ron)} ${BASIS[x.rate_basis]}` : 'tarif la cerere'}</b>{inclText(x, VEHICLES[x.kind])}{mobilText(x) && `, ${mobilText(x)}`}</p>
            {x.photos?.length > 1 && <span className="mt-2 flex flex-wrap gap-2">{x.photos.slice(1).map((y) => <Thumb key={y} path={y} pub label="Fotografie utilaj" />)}</span>}
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
            <Checkbox checked={x.available} label="Disponibil" onChange={(e) => toggle(x, e.target.checked)} />
            <span className="ml-auto flex sm:ml-0"><Button size="icon" variant="ghost" aria-label="Modifică" onClick={() => setF(fromRow(x))}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Șterge" onClick={() => del(x)}><Trash2 /></Button></span>
          </div>
        </Card>
      ))}
    </div>
  );
}

function MachineForm({ f, up, spec, onSubmit, onCancel, busy }) {
  const fields = MACHINE_SPECS[f.kind] || [];
  return (
    <Card as="form" className="grid gap-5 p-5" onSubmit={onSubmit} noValidate data-testid="machine-form">
      <fieldset><legend className="mb-2 text-[14px] font-semibold">Tip utilaj</legend>
        <div role="radiogroup" aria-label="Tip utilaj" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {KINDS.map(([k, v]) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => up({ kind: k, rate_basis: f.rate_basis })} className={cn('min-h-11 rounded-xl border px-3 text-left text-[13.5px] font-semibold', f.kind === k ? 'border-brand bg-brand-soft text-brand-fg' : 'border-line-2 hover:bg-surface-2')}>{v.label}</button>)}
        </div>
      </fieldset>
      <fieldset className="grid gap-4"><legend className="mb-1 text-[14px] font-semibold">Date tehnice</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <F label="Marcă"><Input value={f.specs.brand || ''} maxLength={40} onChange={spec('brand')} placeholder="ex. Caterpillar" /></F>
          <F label="Model"><Input value={f.specs.model || ''} maxLength={60} onChange={spec('model')} placeholder="ex. 320" /></F>
          <F label="An fabricație"><Num value={f.specs.year || ''} inputMode="numeric" maxLength={4} onChange={spec('year')} /></F>
          {fields.map(([k, l, u, req]) => <F key={k} label={`${l}, ${u}`} required={req}><Num value={k === 'boom_m' ? f.boom_m : f.specs[k] || ''} onChange={k === 'boom_m' ? (e) => up({ boom_m: e.target.value }) : spec(k)} /></F>)}
          {f.kind === 'compactor' && <F label="Tip compactor"><Select value={f.specs.compactor_type || ''} onChange={spec('compactor_type')}><option value="">nespecificat</option>{Object.entries(COMPACTOR_TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></F>}
          <F label="Denumire (opțional)" className="col-span-2 sm:col-span-3" hint="Cum îl recunoști tu, de ex. „Excavatorul galben”."><Input value={f.label} maxLength={80} onChange={(e) => up({ label: e.target.value })} /></F>
        </div>
      </fieldset>
      <fieldset className="grid gap-4"><legend className="mb-1 text-[14px] font-semibold">Tarif</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <F label="Tarif orientativ, lei" hint="Gol = la cerere."><Num value={f.rate_ron} onChange={(e) => up({ rate_ron: e.target.value })} /></F>
          <F label="Tarifare"><Select value={f.rate_basis} onChange={(e) => up({ rate_basis: e.target.value })}>{MACHINE_BASIS.map((k) => <option key={k} value={k}>{BASIS[k]}</option>)}</Select></F>
          <F label="Cost mobilizare, lei" className="col-span-2 sm:col-span-1" hint="Aducerea utilajului. 0 = inclus."><Num value={f.mobilization_ron} onChange={(e) => up({ mobilization_ron: e.target.value })} /></F>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2"><Checkbox checked={f.operator_included} onChange={(e) => up({ operator_included: e.target.checked })} label="Operator inclus" /><Checkbox checked={f.fuel_included} onChange={(e) => up({ fuel_included: e.target.checked })} label="Combustibil inclus" /></div>
      </fieldset>
      <fieldset className="grid gap-4"><legend className="mb-1 text-[14px] font-semibold">Unde lucrează</legend>
        <PlacePicker value={f.place} onChange={(place) => up({ place })} map={false} />
        <F label="Rază de lucru, km" className="max-w-[12rem]" hint="Primești cererile din această rază."><Num value={f.radius_km} onChange={(e) => up({ radius_km: e.target.value })} /></F>
      </fieldset>
      <fieldset className="grid gap-3"><legend className="mb-1 text-[14px] font-semibold">Disponibilitate</legend>
        <Checkbox checked={f.available} onChange={(e) => up({ available: e.target.checked })} label="Disponibil acum" />
        {!f.available && <F label="Disponibil din" className="max-w-[14rem]" hint="Opțional. Până atunci nu primești cereri pentru el."><span className="flex items-center gap-2"><CalendarClock className="size-4 text-muted" aria-hidden /><Input type="date" value={f.available_from} min={addDays(0)} max={addDays(366)} onChange={(e) => up({ available_from: e.target.value })} /></span></F>}
      </fieldset>
      <Files label="Fotografii (opțional, apar pe pagina firmei)" value={f.photos} onChange={(photos) => up({ photos })} max={6} pub />
      <div className="flex gap-2"><Button type="submit" variant="primary" disabled={busy}>Salvează utilajul</Button><Button onClick={onCancel}>Renunță</Button></div>
    </Card>
  );
}
