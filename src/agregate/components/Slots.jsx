// Program de livrări pe zile și intervale orare. value = [{ date, from, to, qty, vehicle? }] (texte, ca în formular).
import { Copy, Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '../../components/kit';
import { addDays } from '../../utils';
import { fmtNum, num } from '../logic';
import { Num } from './common';

export const slotsOut = (l) => l.map((x) => ({ date: x.date, from: x.from || '', to: x.to || '', qty: num(x.qty), ...(x.vehicle ? { vehicle: x.vehicle } : {}) }));
const next = (d) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); };
export default function Slots({ value, onChange, unit, total, vehicle, max = 60 }) {
  const set = (i, k) => (e) => onChange(value.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
  const sum = value.reduce((a, x) => a + (num(x.qty) || 0), 0), diff = total != null && value.length ? Math.round((total - sum) * 100) / 100 : 0;
  return (
    <div className="grid gap-3">
      {value.map((x, i) => (
        <div key={i} role="group" aria-label={`Livrarea ${i + 1}`} className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2 p-3 sm:flex sm:items-end">
          <label className="col-span-2 text-[12px] text-muted sm:flex-1">Ziua<Input type="date" className="mt-1" value={x.date} min={addDays(0)} max={addDays(180)} onChange={set(i, 'date')} /></label>
          <label className="text-[12px] text-muted">De la<Input type="time" className="mt-1" value={x.from || ''} onChange={set(i, 'from')} /></label>
          <label className="text-[12px] text-muted">Până la<Input type="time" className="mt-1" value={x.to || ''} onChange={set(i, 'to')} /></label>
          <label className="text-[12px] text-muted sm:w-24">Cantitate, {unit}<Num className="mt-1" value={x.qty ?? ''} onChange={set(i, 'qty')} /></label>
          {vehicle && <label className="text-[12px] text-muted sm:w-32">Vehicul<Input className="mt-1" maxLength={60} value={x.vehicle || ''} onChange={set(i, 'vehicle')} /></label>}
          <span className="col-span-2 flex justify-end"><Button size="icon" variant="ghost" aria-label="Copiază în ziua următoare" onClick={() => value.length < max && onChange([...value, { ...x, date: next(x.date) }])}><Copy /></Button><Button size="icon" variant="ghost" aria-label="Șterge livrarea" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 /></Button></span>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3"><Button size="sm" disabled={value.length >= max} onClick={() => onChange([...value, { ...(value.at(-1) || { date: addDays(3), from: '08:00', to: '' }), qty: diff > 0 ? String(diff).replace('.', ',') : '' }])}><Plus />Adaugă o livrare</Button>
        {value.length > 0 && <span className="text-[13px] text-muted" aria-live="polite">Programat: {fmtNum(sum)} {unit}{diff > 0 ? `, mai rămân ${fmtNum(diff)} ${unit}` : diff < 0 ? `, cu ${fmtNum(-diff)} ${unit} peste comandă` : ''}</span>}</div>
    </div>
  );
}
