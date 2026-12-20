// Calculator de marjă pentru transportator – ESTIMARE din valorile introduse de utilizator, nu ofertă și nu date de piață.
import { useEffect, useState } from 'react';
import { Calculator } from 'lucide-react';
import { money } from './ui';
import { Badge, Card, CardHeader, Input, cn } from './kit';
import { isGroupage, truckShare, groupageCost, loadSpacePallets, STD_PALLETS, STD_TONS } from '../data/groupage';

const KEY = 'bt:calc';
const DEF = { costKm: '0.55', cons: '30', fuel: '1.45', tolls: '', empty: '', capPallets: String(STD_PALLETS), capTons: String(STD_TONS) };
const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

export default function MarginCalc({ km, load, revenue: rev0, revenueLabel, onCost }) {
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
  const costR = Math.round(cost);
  useEffect(() => { if (onCost) onCost(costR > 0 ? costR : null); }, [costR, onCost]);
  const r = num(revenue);
  const margin = r - cost;
  const pct = r ? (margin / r) * 100 : 0;
  const be = km ? cost / km : 0;
  const space = grp ? loadSpacePallets(load) : null;
  return (
    <Card className="calc">
      <CardHeader icon={Calculator} title="Calculator marjă" action={<Badge title="Calcul din valorile tale">Estimare</Badge>} />
      <div className="form-grid grid gap-3.5 p-5 sm:grid-cols-2">
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Preț cursă (EUR)</span><Input className="font-mono tnum" inputMode="decimal" value={revenue} onChange={(e) => setRevenue(e.target.value.replace(/[^\d.,]/g, ''))} aria-describedby="calc-rev" /></label>
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Km goi până la încărcare</span><Input className="font-mono tnum" inputMode="decimal" value={v.empty} onChange={set('empty')} placeholder="0" /></label>
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Cost fix / km (EUR)</span><Input className="font-mono tnum" inputMode="decimal" value={v.costKm} onChange={set('costKm')} /></label>
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Consum (l / 100 km)</span><Input className="font-mono tnum" inputMode="decimal" value={v.cons} onChange={set('cons')} /></label>
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Motorină (EUR / l)</span><Input className="font-mono tnum" inputMode="decimal" value={v.fuel} onChange={set('fuel')} /></label>
        <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Taxe drum total (EUR)</span><Input className="font-mono tnum" inputMode="decimal" value={v.tolls} onChange={set('tolls')} placeholder="0" /></label>
        {grp && <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Capacitate camion (paleți)</span><Input className="font-mono tnum" inputMode="numeric" value={v.capPallets} onChange={set('capPallets')} /></label>}
        {grp && <label className="field block min-w-0"><span className="mb-1.5 block text-[12.5px] font-medium text-fg-2">Sarcină utilă (t)</span><Input className="font-mono tnum" inputMode="decimal" value={v.capTons} onChange={set('capTons')} /></label>}
      </div>
      {revenueLabel && <p id="calc-rev" className="hint px-5 pb-4 text-[12px] text-muted">{revenueLabel}</p>}
      <div className="result mx-5 mb-4 divide-y divide-white/10 overflow-hidden rounded-xl bg-midnight px-4 py-1 text-white dark:border dark:border-line" aria-live="polite">
        <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Distanță calculată</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{total.toLocaleString('ro-RO')} km</b></div>
        <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Combustibil</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{money(Math.round(fuel))}</b></div>
        <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cost fix (șofer, leasing, asigurări)</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{money(Math.round(fixed))}</b></div>
        {grp ? (<>
          <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cost cursă întreagă</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{money(Math.round(tripCost))}</b></div>
          <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cota grupajului din camion</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{share != null ? `${Math.round(share * 100)}%` : 'nespecificat'}</b></div>
          <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cost alocat grupajului</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{alloc ? money(Math.round(cost)) : 'nespecificat'}</b></div>
          {alloc?.perPallet ? <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cost pe palet</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{money(Math.round(alloc.perPallet))}</b></div> : null}
        </>) : <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Cost total estimat</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{money(Math.round(cost))}</b></div>}
        <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Marjă estimată</span><b className={cn('text-right font-mono text-[15px] font-semibold tnum', margin >= 0 ? 'ok-text text-emerald' : 'bad-text text-red-400')}>{r ? `${money(Math.round(margin))} (${pct.toFixed(1)}%)` : '—'}</b></div>
        <div className="flex items-baseline justify-between gap-4 py-2.5"><span className="text-[12.5px] text-white/60">Prag de rentabilitate</span><b className="text-right font-mono text-[13.5px] font-semibold tnum">{be && (!grp || alloc) ? `${be.toFixed(2)} €/km${space && alloc ? ` · ${money(Math.round(cost / space))}/palet` : ''}` : '—'}</b></div>
      </div>
      {grp && <p className="hint px-5 pb-3 text-[12px] text-muted">Grupaj: costul cursei se împarte după spațiul ocupat sau după greutate (care e mai mare). Restul camionului îl poți umple cu alte mărfuri.{space == null && !load?.weight ? ' Lipsesc paleții, metrii și greutatea – cota nu se poate calcula.' : ''}</p>}
      <p className="hint px-5 pb-5 text-[12px] text-muted">Estimare orientativă din valorile introduse de tine (salvate doar în acest browser). Nu include TVA, ADR, staționări sau alte costuri neprevăzute.</p>
    </Card>
  );
}
