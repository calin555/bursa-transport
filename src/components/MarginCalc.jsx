// Calculator de marjă pentru transportator – ESTIMARE din valorile introduse de utilizator, nu ofertă și nu date de piață.
import { useEffect, useState } from 'react';
import { Calculator } from 'lucide-react';
import { money } from './ui';
import { isGroupage, truckShare, groupageCost, loadSpacePallets, STD_PALLETS, STD_TONS } from '../data/groupage';

const KEY = 'bt:calc';
const DEF = { costKm: '0.55', cons: '30', fuel: '1.45', tolls: '', empty: '', capPallets: String(STD_PALLETS), capTons: String(STD_TONS) };
const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

export default function MarginCalc({ km, load, revenue: rev0, revenueLabel }) {
  const grp = isGroupage(load);
  const [v, setV] = useState(() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEF; } });
  const [revenue, setRevenue] = useState(rev0 ? String(rev0) : '');
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* */ } }, [v]);
  useEffect(() => { if (rev0 && !revenue) setRevenue(String(rev0)); }, [rev0]); // eslint-disable-line
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value.replace(/[^\d.,]/g, '') });
  const total = (km || 0) + num(v.empty);
  const fuel = (total * num(v.cons) / 100) * num(v.fuel);
  const fixed = total * num(v.costKm);
  const tripCost = fuel + fixed + num(v.tolls);
  // Grupaj: încărcătura suportă doar cota ei din cursă (spațiu sau greutate, care e mai mare).
  const share = grp ? truckShare(load, { pallets: v.capPallets, tons: v.capTons }) : null;
  const alloc = grp ? groupageCost(tripCost, share, load) : null;
  const cost = alloc ? alloc.cost : tripCost;
  const r = num(revenue);
  const margin = r - cost;
  const pct = r ? (margin / r) * 100 : 0;
  const be = km ? cost / km : 0;
  const space = grp ? loadSpacePallets(load) : null;
  return (
    <div className="card calc">
      <div className="card-head"><Calculator className="ico" aria-hidden /><h2>Calculator marjă</h2><span className="badge" title="Calcul din valorile tale">Estimare</span></div>
      <div className="form-grid">
        <label className="field"><span className="field-label">Preț cursă (EUR)</span><input inputMode="decimal" value={revenue} onChange={(e) => setRevenue(e.target.value.replace(/[^\d.,]/g, ''))} aria-describedby="calc-rev" /></label>
        <label className="field"><span className="field-label">Km goi până la încărcare</span><input inputMode="decimal" value={v.empty} onChange={set('empty')} placeholder="0" /></label>
        <label className="field"><span className="field-label">Cost fix / km (EUR)</span><input inputMode="decimal" value={v.costKm} onChange={set('costKm')} /></label>
        <label className="field"><span className="field-label">Consum (l / 100 km)</span><input inputMode="decimal" value={v.cons} onChange={set('cons')} /></label>
        <label className="field"><span className="field-label">Motorină (EUR / l)</span><input inputMode="decimal" value={v.fuel} onChange={set('fuel')} /></label>
        <label className="field"><span className="field-label">Taxe drum total (EUR)</span><input inputMode="decimal" value={v.tolls} onChange={set('tolls')} placeholder="0" /></label>
        {grp && <label className="field"><span className="field-label">Capacitate camion (paleți)</span><input inputMode="numeric" value={v.capPallets} onChange={set('capPallets')} /></label>}
        {grp && <label className="field"><span className="field-label">Sarcină utilă (t)</span><input inputMode="decimal" value={v.capTons} onChange={set('capTons')} /></label>}
      </div>
      <p id="calc-rev" className="hint" style={{ margin: 0 }}>{revenueLabel}</p>
      <div className="result" aria-live="polite">
        <div><span>Distanță calculată</span><b>{total.toLocaleString('ro-RO')} km</b></div>
        <div><span>Combustibil</span><b>{money(Math.round(fuel))}</b></div>
        <div><span>Cost fix (șofer, leasing, asigurări)</span><b>{money(Math.round(fixed))}</b></div>
        {grp ? (<>
          <div><span>Cost cursă întreagă</span><b>{money(Math.round(tripCost))}</b></div>
          <div><span>Cota grupajului din camion</span><b>{share != null ? `${Math.round(share * 100)}%` : 'nespecificat'}</b></div>
          <div><span>Cost alocat grupajului</span><b>{alloc ? money(Math.round(cost)) : 'nespecificat'}</b></div>
          {alloc?.perPallet ? <div><span>Cost pe palet</span><b>{money(Math.round(alloc.perPallet))}</b></div> : null}
        </>) : <div><span>Cost total estimat</span><b>{money(Math.round(cost))}</b></div>}
        <div><span>Marjă estimată</span><b className={margin >= 0 ? 'ok-text' : 'bad-text'}>{r ? `${money(Math.round(margin))} (${pct.toFixed(1)}%)` : '—'}</b></div>
        <div><span>Prag de rentabilitate</span><b>{be && (!grp || alloc) ? `${be.toFixed(2)} €/km${space && alloc ? ` · ${money(Math.round(cost / space))}/palet` : ''}` : '—'}</b></div>
      </div>
      {grp && <p className="hint" style={{ margin: 0 }}>Grupaj: costul cursei se împarte după spațiul ocupat sau după greutate (care e mai mare). Restul camionului îl poți umple cu alte mărfuri.{space == null && !load?.weight ? ' Lipsesc paleții, metrii și greutatea – cota nu se poate calcula.' : ''}</p>}
      <p className="hint" style={{ margin: 0 }}>Estimare orientativă din valorile introduse de tine (salvate doar în acest browser). Nu include TVA, ADR, staționări sau alte costuri neprevăzute.</p>
    </div>
  );
}
