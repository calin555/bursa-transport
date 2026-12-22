import { useState } from 'react';
import { Calculator } from 'lucide-react';
import { Button, Card, Select } from '../../components/kit';
import { MATERIALS, VEHICLES } from '../materials';
import { fmtNum, num, toTonnes, tripsFor } from '../logic';
import { F, Num } from './common';

// suprafață × grosime → m³ → tone → curse. onUse(m3) apare doar în formularul de cerere.
export default function QuantityCalc({ slug, onUse, volumeOnly }) {
  const [f, setF] = useState({ l: '', w: '', h: '', m: slug || 'balast', v: 'camion_8x4' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const mat = onUse ? slug || f.m : f.m;
  const m3 = num(f.l) > 0 && num(f.w) > 0 && num(f.h) > 0 ? Math.round(num(f.l) * num(f.w) * num(f.h)) / 100 : null;   // grosimea e în cm
  const t = m3 ? toTonnes(m3, 'm3', mat) : null;
  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-display text-[17px] font-semibold"><Calculator className="size-4 text-brand" aria-hidden />Cât material îmi trebuie?</h2>
      <div className="mt-3 grid grid-cols-3 gap-2.5"><F label="Lungime, m"><Num value={f.l} onChange={set('l')} /></F><F label="Lățime, m"><Num value={f.w} onChange={set('w')} /></F><F label="Grosime, cm"><Num value={f.h} onChange={set('h')} /></F></div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 empty:hidden">
        {!(onUse && slug) && <F label="Material"><Select value={f.m} onChange={set('m')}>{MATERIALS.filter((m) => !m.section || m.slug === slug).map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}</Select></F>}
        {!volumeOnly && <F label="Vehicul"><Select value={f.v} onChange={set('v')}>{Object.entries(VEHICLES).filter(([, v]) => v.payload).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></F>}
      </div>
      <p className="mt-4 text-[14px] text-fg-2" aria-live="polite">{m3 ? <><b className="font-display text-[19px] text-fg tnum">{fmtNum(m3)} m³</b>{volumeOnly ? null : <>, circa {fmtNum(t)} t, adică {tripsFor(t, VEHICLES[f.v].payload)} {tripsFor(t, VEHICLES[f.v].payload) === 1 ? 'cursă' : 'curse'}</>}</> : <span className="text-muted">Completează dimensiunile stratului.</span>}</p>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{volumeOnly ? 'Volum geometric. Adaugă o rezervă pentru pierderi, după indicația constructorului.' : 'Estimare pentru material necompactat. La straturi compactate adaugă o rezervă, după indicația constructorului.'}</p>
      {onUse && m3 && <Button size="sm" className="mt-3" onClick={() => onUse(m3)}>Folosește {fmtNum(m3)} m³</Button>}
    </Card>
  );
}
