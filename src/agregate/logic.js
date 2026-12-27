// Logică pură a modulului Agregate (fără rețea, testată în tests/unit/agregate.test.js).
// Totalurile oficiale se calculează pe server (agg_submit_offer); aici doar previzualizăm aceeași formulă în formular.
import { avgDensity } from './materials.js';

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const num = (v) => { const n = Number(String(v ?? '').trim().replace(',', '.')); return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n; };
export const lei = (n) => (n == null || n === '' ? 'nespecificat' : `${Number(n).toLocaleString('ro-RO', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })} lei`);
export const fmtNum = (n) => Number(n).toLocaleString('ro-RO', { maximumFractionDigits: 2 });
export const kmText = (km) => (km == null ? 'nespecificat' : km < 1 ? 'sub 1 km' : `circa ${km} km`);
const UNIT = { t: ['tonă', 'tone'], m3: ['metru cub', 'metri cubi'], curse: ['cursă', 'curse'], cursa: ['cursă', 'curse'], km: ['km', 'km'], tona: ['tonă', 'tone'], ora: ['oră', 'ore'], ore: ['oră', 'ore'], zile: ['zi', 'zile'], zi: ['zi', 'zile'], mc: ['metru cub', 'metri cubi'], m2: ['metru pătrat', 'metri pătrați'], lucrare: ['lucrare', 'lucrări'] };
export const UNIT_SHORT = { t: 't', m3: 'm³', curse: 'curse', cursa: 'cursă', km: 'km', tona: 't', ora: 'oră', ore: 'ore', zile: 'zile', mc: 'm³', zi: 'zi', m2: 'm²', lucrare: 'lucrare' };
export function qtyText(q, unit) {
  if (q == null) return 'nespecificat';
  const n = Number(q), u = UNIT[unit] || ['', ''], h = n % 100;
  if (n === 1) return `1 ${u[0]}`;
  return `${fmtNum(n)} ${Number.isInteger(n) && n >= 20 && (h === 0 || h > 19) && unit !== 'km' ? 'de ' : ''}${u[1]}`;
}

export const MODES = { material_transport: 'Material cu transport inclus', material: 'Doar material', transport: 'Doar transport', executie: 'Asfaltare completă, cu manoperă și utilaje', utilaje: 'Utilaje sau lucrare' };
// variantele oferite clientului, pe secțiuni (textul poate diferi de cel general)
export const MODES_BY = {
  agregate: [['material_transport', 'Material cu transport inclus'], ['material', 'Doar material'], ['transport', 'Doar transport']],
  beton: [['material_transport', 'Material cu transport inclus'], ['material', 'Doar material', 'Îl ridici de la stație'], ['transport', 'Doar transport', 'Cu autobetoniera']],
  asfalt: [['material_transport', 'Mixtură și transport'], ['material', 'Doar mixtură'], ['executie', 'Asfaltare completă', 'Cu manoperă și utilaje']],
  utilaje: [['utilaje', 'Închiriere utilaj']],
  lucrari: [['utilaje', 'Executare lucrare']],
};
export const sortLabel = (section) => ({ beton: 'Clasa betonului', asfalt: 'Tipul mixturii' }[section] || 'Granulație');
export const COVER = { material: 'material', transport: 'transport', pompare: 'pompare', manopera: 'manoperă', utilaje: 'utilaje' };
export const coverText = (l) => (l || []).map((k) => COVER[k] || k).join(', ');
export const SERVICES = { pompare: 'Pompare beton', asfaltare: 'Asfaltare', utilaje: 'Închiriere utilaje și lucrări' };
export const VAT = { inclus: 'TVA inclus', exclus: 'TVA exclus', neplatitor: 'Neplătitor de TVA' };
export const BASIS = { cursa: 'pe cursă', km: 'pe kilometru', tona: 'pe tonă', mc: 'pe metru cub', ora: 'pe oră', zi: 'pe zi', m2: 'pe metru pătrat', lucrare: 'pe lucrare' };
export const STOCK = { in_stoc: 'În stoc', limitat: 'Stoc limitat', la_comanda: 'La comandă', epuizat: 'Epuizat' };
export const KINDS = { balastiera: 'Balastieră', cariera: 'Carieră', depozit: 'Depozit', statie_betoane: 'Stație de betoane', statie_asfalt: 'Stație de asfalt' };
export const MAP_KINDS = { balastiera: ['Balastiere', '#b45309'], cariera: ['Cariere', '#64748b'], statie_betoane: ['Stații de betoane', '#2563eb'], statie_asfalt: ['Stații de asfalt', '#111827'], depozit: ['Depozite', '#0d9488'], transportator: ['Transportatori', '#f97316'], pompa: ['Pompe de beton', '#7c3aed'], asfaltare: ['Firme de asfaltare', '#be123c'], utilaje: ['Utilaje', '#65a30d'] };
export const REQ_STATUS = { publicata: ['Cerere publicată', 'info'], oferte_primite: ['Oferte primite', 'brand'], acceptata: ['Ofertă acceptată', 'ok'], anulata: ['Anulată', 'neutral'], expirata: ['Expirată', 'neutral'] };
export const OFFER_STATUS = { activa: ['Activă', 'info'], acceptata: ['Acceptată', 'ok'], neacceptata: ['Neacceptată', 'neutral'], respinsa: ['Respinsă', 'bad'], retrasa: ['Retrasă', 'neutral'] };
export const ORDER_STATUS = {
  oferta_acceptata: ['Ofertă acceptată', 'brand'], confirmata: ['Comandă confirmată', 'info'], incarcare: ['Încărcare', 'info'], in_transport: ['În transport', 'info'],
  in_executie: ['În execuție', 'info'], livrat: ['Livrat', 'ok'], finalizat: ['Finalizat', 'ok'], anulat: ['Anulat', 'neutral'], in_disputa: ['În dispută', 'bad'],
};
const FLOWS = { livrare: ['oferta_acceptata', 'confirmata', 'incarcare', 'in_transport', 'livrat', 'finalizat'], ridicare: ['oferta_acceptata', 'confirmata', 'incarcare', 'livrat', 'finalizat'], lucrare: ['oferta_acceptata', 'confirmata', 'in_executie', 'livrat', 'finalizat'] };
// pașii afișați: cei doi ai cererii + cei ai comenzii, după tipul ei (livrare / ridicare / lucrare)
export function orderSteps(status, flow, before) {
  const FLOW = FLOWS[flow] || FLOWS.livrare;
  const cur = FLOW.indexOf(status === 'in_disputa' ? before : status);
  return [{ label: 'Cerere publicată', done: true }, { label: 'Oferte primite', done: true },
    ...FLOW.map((s) => ({ label: flow === 'lucrare' && s === 'livrat' ? 'Executat' : ORDER_STATUS[s][0], done: status !== 'anulat' && FLOW.indexOf(s) <= cur, now: s === FLOW[cur] && status !== 'anulat' }))];
}

// previzualizarea ofertei; vatRate = cota din configurare
export function offerTotals(f, vatRate) {
  const on = (k) => !f.covers || f.covers.includes(k), n = (k) => r2(num(f[k]) || 0);
  const lump = f.lump ? n('lump_ron') : 0;
  const material = f.lump || !on('material') ? 0 : r2((num(f.material_unit_ron) || 0) * (num(f.qty) || 0));
  const transport = f.lump || !on('transport') ? 0 : r2((num(f.transport_rate_ron) || 0) * (num(f.transport_units) || 0));
  const extra = f.lump ? { lump } : { ...(f.covers && on('transport') ? { standby: n('standby_ron') } : {}), ...(f.covers && on('pompare') ? { pump: n('pump_ron') } : {}), ...(f.covers && on('manopera') ? { labor: n('labor_ron') } : {}), ...(f.covers && on('utilaje') ? { equipment: n('equipment_ron') } : {}) };
  const net = r2(Object.values(extra).reduce((a, b) => a + b, material + transport));
  const total = f.vat_mode === 'exclus' ? r2(net * (1 + vatRate / 100)) : net;
  return { material, transport, ...extra, net, vat: r2(total - net), total };
}

// conversie orientativă în tone; null când unitatea nu permite (curse) sau lipsesc datele
export function toTonnes(qty, unit, slug) {
  const q = num(qty); if (!q) return null;
  if (unit === 't') return q;
  const d = avgDensity(slug);
  return unit === 'm3' && d ? Math.round(q * d * 10) / 10 : null;
}
// asfalt: suprafață (m²) × grosime (cm) × densitate (t/m³)
export const asphaltTonnes = (area, cm, density) => { const a = num(area), h = num(cm), d = num(density); return a > 0 && h > 0 && d > 0 ? Math.round(a * h / 100 * d * 10) / 10 : null; };
// estimarea serverului (private.agg_minutes): linie dreaptă × factor de drum, la viteza medie din configurare
export const travelMinutes = (km, meta) => (km == null ? null : Math.max(5, Math.ceil(km * (Number(meta?.road_factor) || 1.35) / (Number(meta?.truck_speed_kmh) || 45) * 60)));
// componentele cerute pe care oferta nu le acoperă
export const missing = (needs, covers) => (needs || []).filter((n) => !(covers || []).includes(n));
export const tripsFor = (tonnes, payload) => (tonnes > 0 && payload > 0 ? Math.ceil(tonnes / payload - 1e-9) : null);

export function sortOffers(list, key) {
  const v = { total: (o) => Number(o.total_ron), distanta: (o) => o.distance_km ?? Infinity, termen: (o) => Date.parse(o.delivery_date), calificativ: (o) => -(o.provider?.rating?.avg ?? 0) }[key];
  const dead = (o) => (o.status === 'activa' || o.status === 'acceptata') && !o.expired ? 0 : 1;
  return [...list].sort((a, b) => dead(a) - dead(b) || v(a) - v(b) || Number(a.total_ron) - Number(b.total_ron));
}
export function paymentAllowed(m, clientKind, total) {
  if (m.only_companies && clientKind !== 'pj') return 'doar pentru firme';
  const lim = clientKind === 'pj' ? m.max_pj : m.max_pf;
  return lim != null && Number(total) > Number(lim) ? `peste plafonul legal de ${lei(lim)}` : null;
}
export const RECALC = (o) => (o.recalc_mode === 'fix' ? 'Preț fix: totalul nu se schimbă.'
  : `Se plătește cantitatea livrată efectiv. Dacă depășește comanda cu mai mult de ${fmtNum(o.tolerance_pct)}%, plătești diferența doar dacă o accepți.`);
