// CargoExtra – motor de matching geografic (pur, fără rețea).
// Un colet e compatibil cu un traseu dacă preluarea și livrarea sunt aproape de traseu, în ordinea corectă,
// în fereastra de timp, iar vehiculul are capacitate liberă pe TOATE segmentele dintre preluare și livrare.
// Serverul (extra_accept_offer) reverifică ordinea, abaterea și capacitatea – aici calculăm pentru afișare și ordonare.
import { projectOnPath, pathKm, ROAD_FACTOR } from './geometry';
import { splitPrice, estimatePrice } from './pricing';
import { volumeL } from './constants';

export const DETOUR_TOLERANCE_KM = 2;     // aceeași toleranță ca pe server
export const AVG_SPEED_KMH = 60;          // pentru timpul suplimentar al abaterii
export const STOP_MIN = 15;               // minute pe oprire (preluare / livrare)
export const COST_PER_KM = { autoturism: 0.25, duba: 0.35, camion_mic: 0.45, camion: 0.6, tir: 0.8 };
export const OFF_ROUTE_STOP_EUR = 3;

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const dayStart = (d) => new Date(String(d).slice(0, 10) + 'T00:00:00');
const dayEnd = (d) => new Date(String(d).slice(0, 10) + 'T23:59:59');

/** Încărcarea maximă (greutate, volum) pe orice punct din [a, b), dată fiind lista de rezervări. */
export function peakLoad(reservations, a = 0, b = Infinity) {
  const ev = [];
  for (const r of reservations || []) {
    const s = Math.max(a, r.pickupKm), e = Math.min(b, r.dropKm);
    if (e <= s) continue;
    ev.push([s, +(r.weightKg || 0), +(r.volumeL || 0)], [e, -(r.weightKg || 0), -(r.volumeL || 0)]);
  }
  // la același km: întâi descărcăm (livrare), apoi încărcăm
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let w = 0, v = 0, mw = 0, mv = 0;
  for (const [, dw, dv] of ev) { w += dw; v += dv; mw = Math.max(mw, w); mv = Math.max(mv, v); }
  return { weightKg: r2(mw), volumeL: r1(mv) };
}

/** true dacă adăugarea `cand` la `reservations` nu depășește capacitatea pe niciun segment. */
export function fitsCapacity(route, reservations, cand) {
  const peak = peakLoad([...(reservations || []), cand], cand.pickupKm, cand.dropKm);
  return peak.weightKg <= +route.maxWeightKg + 1e-9 && peak.volumeL <= +route.maxVolumeL + 1e-9;
}

function handoverFit(mode, flexible, atAddress, atParking) {
  if (mode === 'adresa') {
    if (atAddress) return { ok: true, mode: 'adresa', exact: true };
    if (flexible && atParking) return { ok: true, mode: 'parcare', exact: false };
    return { ok: false };
  }
  if (atParking) return { ok: true, mode: 'parcare', exact: true };
  if (atAddress) return { ok: true, mode: 'adresa', exact: false };
  return { ok: false };
}

/**
 * Evaluează un colet pe un traseu.
 * route: { path, departAt, arriveAt, vehicleType, maxWeightKg, maxVolumeL, maxLengthCm, maxWidthCm, maxHeightCm,
 *          acceptedCategories, maxDetourKm, pickupAtAddress, deliveryAtAddress, meetAtParking, minPriceEur, reservations? }
 * parcel: { fromLat, fromLon, toLat, toLon, availableFrom, deliverBy, category, weightKg, lengthCm, widthCm, heightCm,
 *           fragile, budgetEur, pickupMode, deliveryMode, meetingFlexible, declaredValueEur }
 * opts: { commission, isCompany, tariffs }
 * → { compatible, score, reasons[], pickupKm, dropKm, pickupDistKm, dropDistKm, detourKm, extraMinutes,
 *     pickupEta, dropEta, revenue, commission, net, extraCost, profit, pickupMode, deliveryMode, volumeL }
 */
export function evaluateMatch(route, parcel, opts = {}) {
  const reasons = [];
  const path = route.path || [];
  const vol = parcel.volumeL ?? volumeL(+parcel.lengthCm, +parcel.widthCm, +parcel.heightCm);
  const res = { compatible: false, score: 0, reasons, volumeL: vol };
  const pu = projectOnPath(path, [+parcel.fromLat, +parcel.fromLon]);
  const dr = projectOnPath(path, [+parcel.toLat, +parcel.toLon]);
  if (!pu || !dr) { reasons.push('Traseu sau coordonate lipsă.'); return res; }
  Object.assign(res, { pickupKm: r1(pu.kmAlong), dropKm: r1(dr.kmAlong), pickupDistKm: r1(pu.distKm), dropDistKm: r1(dr.distKm) });

  const lim = (+route.maxDetourKm || 0) + DETOUR_TOLERANCE_KM;
  if (pu.distKm > lim) reasons.push(`Preluarea e la ${Math.round(pu.distKm)} km de traseu (max. ${route.maxDetourKm} km).`);
  if (dr.distKm > lim) reasons.push(`Livrarea e la ${Math.round(dr.distKm)} km de traseu (max. ${route.maxDetourKm} km).`);
  if (!(dr.kmAlong > pu.kmAlong + 1)) reasons.push('Coletul merge în sens invers față de traseu.');

  const cats = route.acceptedCategories || [];
  if (cats.length && !cats.includes(parcel.category)) reasons.push('Categoria nu e acceptată de șofer.');

  const pm = handoverFit(parcel.pickupMode, parcel.meetingFlexible, route.pickupAtAddress, route.meetAtParking);
  const dm = handoverFit(parcel.deliveryMode, parcel.meetingFlexible, route.deliveryAtAddress, route.meetAtParking);
  if (!pm.ok) reasons.push('Modul de preluare nu e compatibil cu opțiunile șoferului.');
  if (!dm.ok) reasons.push('Modul de livrare nu e compatibil cu opțiunile șoferului.');
  res.pickupMode = pm.mode || parcel.pickupMode; res.deliveryMode = dm.mode || parcel.deliveryMode;

  // dimensiuni (permitem rotirea: comparăm dimensiunile sortate)
  const pd = [+parcel.lengthCm, +parcel.widthCm, +parcel.heightCm].sort((a, b) => b - a);
  const rd = [+route.maxLengthCm || Infinity, +route.maxWidthCm || Infinity, +route.maxHeightCm || Infinity].sort((a, b) => b - a);
  if (pd.some((d, i) => d > rd[i])) reasons.push('Coletul depășește dimensiunile maxime acceptate.');

  // capacitate pe segmente
  const cand = { pickupKm: pu.kmAlong, dropKm: dr.kmAlong, weightKg: +parcel.weightKg, volumeL: vol };
  if (+parcel.weightKg > +route.maxWeightKg) reasons.push('Coletul depășește greutatea maximă a vehiculului.');
  else if (vol > +route.maxVolumeL) reasons.push('Coletul depășește volumul disponibil.');
  else if (cand.dropKm > cand.pickupKm && !fitsCapacity(route, route.reservations, cand)) reasons.push('Nu mai e loc pe o porțiune a traseului (capacitate rezervată).');

  // abatere și timp
  const detourLeg = (dist, fit) => (fit.mode === 'parcare' && parcel.meetingFlexible ? 0 : 2 * dist * ROAD_FACTOR);
  const detour = (pm.ok ? detourLeg(pu.distKm, pm) : 0) + (dm.ok ? detourLeg(dr.distKm, dm) : 0);
  res.detourKm = r1(detour);
  res.extraMinutes = Math.round((detour / AVG_SPEED_KMH) * 60 + 2 * STOP_MIN);

  // program: ora estimată la preluare/livrare (interpolare liniară pe km)
  const total = pathKm(path) || 1;
  const dep = new Date(route.departAt), arr = new Date(route.arriveAt);
  const at = (km) => new Date(+dep + ((arr - dep) * Math.min(1, km / total)) + res.extraMinutes * 30e3);
  const pEta = at(pu.kmAlong), dEta = at(dr.kmAlong);
  res.pickupEta = pEta.toISOString(); res.dropEta = dEta.toISOString();
  let slackH = 48;
  if (parcel.availableFrom && pEta < new Date(+dayStart(parcel.availableFrom) - 12 * 3600e3)) reasons.push('Șoferul trece înainte ca coletul să fie disponibil.');
  if (parcel.deliverBy) {
    slackH = (dayEnd(parcel.deliverBy) - dEta) / 3600e3;
    if (slackH < 0) reasons.push('Livrarea ar fi după termenul maxim.');
  }

  // bani
  const km = Math.max(0, dr.kmAlong - pu.kmAlong);
  const revenue = +parcel.budgetEur > 0 ? +parcel.budgetEur : estimatePrice(parcel, { km, detourKm: detour, tariffs: opts.tariffs }).recommended;
  const sp = splitPrice(revenue, opts.commission, { isCompany: !!opts.isCompany });
  const offStops = (pm.mode === 'adresa' ? 1 : 0) + (dm.mode === 'adresa' ? 1 : 0);
  const extraCost = r2(detour * (COST_PER_KM[route.vehicleType] ?? 0.35) + offStops * OFF_ROUTE_STOP_EUR);
  Object.assign(res, { segmentKm: r1(km), revenue: sp.price, commission: sp.commission, net: sp.net, extraCost, profit: r2(sp.net - extraCost) });
  if (+route.minPriceEur > 0 && revenue < +route.minPriceEur) reasons.push(`Bugetul (${revenue} €) e sub tariful minim al șoferului (${route.minPriceEur} €).`);

  res.compatible = reasons.length === 0;
  if (res.compatible) {
    const used = peakLoad([...(route.reservations || []), cand], cand.pickupKm, cand.dropKm);
    const capFree = 1 - Math.max(used.weightKg / (+route.maxWeightKg || 1), used.volumeL / (+route.maxVolumeL || 1));
    const s = 35 * clamp01(1 - detour / 100) + 30 * clamp01(res.profit / 50) + 15 * clamp01(slackH / 48)
      + 10 * (0.5 + 0.5 * clamp01(capFree)) + (pm.exact && dm.exact ? 10 : 5);
    res.score = Math.max(1, Math.min(100, Math.round(s)));
  }
  return res;
}

/** Toate coletele evaluate pe un traseu, compatibilele primele, ordonate după scor. */
export function matchParcels(route, parcels, opts) {
  return (parcels || []).map((p) => ({ parcel: p, m: evaluateMatch(route, p, opts) }))
    .sort((a, b) => (b.m.compatible - a.m.compatible) || b.m.score - a.m.score);
}

/** Traseele compatibile cu un colet (perspectiva clientului). */
export function matchRoutes(parcel, routes, opts) {
  return (routes || []).map((r) => ({ route: r, m: evaluateMatch(r, parcel, opts) }))
    .filter((x) => x.m.compatible).sort((a, b) => b.m.score - a.m.score);
}

/**
 * Combinația optimă de colete pentru un traseu: maximizează Σ profit − λ·Σ abatere,
 * cu capacitatea respectată pe fiecare segment. Exact (branch & bound) până la `exactLimit` candidați, apoi greedy.
 * matches: [{ parcel, m }] (doar compatibile) → { picked: [...], profit, revenue, net, detourKm, exact }
 */
export function bestCombination(route, matches, { lambda = 0.1, exactLimit = 18 } = {}) {
  const items = (matches || []).filter((x) => x.m.compatible)
    .map((x) => ({ x, v: x.m.profit - lambda * x.m.detourKm, r: { pickupKm: x.m.pickupKm, dropKm: x.m.dropKm, weightKg: +x.parcel.weightKg, volumeL: x.m.volumeL } }))
    .filter((it) => it.v > 0)
    .sort((a, b) => b.v - a.v);
  const base = route.reservations || [];
  let best = { val: 0, set: [] };
  const exact = items.length <= exactLimit;
  if (exact) {
    const suffix = items.map((_, i) => items.slice(i).reduce((s, it) => s + it.v, 0));
    const chosen = [];
    const dfs = (i, val, res) => {
      if (val > best.val) best = { val, set: [...chosen] };
      if (i >= items.length || val + suffix[i] <= best.val) return;
      const it = items[i];
      if (fitsCapacity(route, res, it.r)) { chosen.push(it); dfs(i + 1, val + it.v, [...res, it.r]); chosen.pop(); }
      dfs(i + 1, val, res);
    };
    dfs(0, 0, base);
  } else {
    let res = base;
    for (const it of items) if (fitsCapacity(route, res, it.r)) { best.set.push(it); best.val += it.v; res = [...res, it.r]; }
  }
  const picked = best.set.map((it) => it.x);
  const sum = (k) => r2(picked.reduce((s, x) => s + (x.m[k] || 0), 0));
  return { picked, profit: sum('profit'), revenue: sum('revenue'), net: sum('net'), detourKm: r1(sum('detourKm')), exact };
}

/** Textul notificării de rezumat (ex. „Ai 4 colete disponibile pe traseul Cluj–München…”). */
export function routeSummaryText(routeLabel, combo) {
  const n = combo.picked.length;
  if (!n) return `Momentan nu sunt colete compatibile pe traseul ${routeLabel}.`;
  return `Ai ${n} ${n === 1 ? 'colet disponibil' : 'colete disponibile'} pe traseul ${routeLabel}. Venit suplimentar estimat: ${Math.round(combo.revenue)} euro. Abatere totală estimată: ${Math.round(combo.detourKm)} km.`;
}
