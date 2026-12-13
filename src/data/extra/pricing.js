// CargoExtra – calculator de tarif orientativ și împărțirea prețului (comision platformă / net transportator).
// Benzile sunt implicite; administratorul le poate suprascrie în `cargoextra_tariffs` (extra_config().tariffs).

export const DEFAULT_TARIFFS = {
  documente: [5, 10],
  pana_5kg: [10, 20],
  intre_5_15kg: [20, 35],
  intre_15_30kg: [35, 60],
  biciclete: [40, 70],
  bagaje_mari: [30, 50],
  peste_30kg_baza: 60,
  peste_30kg_pe_kg: 1.5,
  maxim: 250,
};
export const DEFAULT_COMMISSION = { pct: 10, pctFirma: 10, minEur: 1, promoZeroUntil: null };

const r2 = (x) => Math.round(x * 100) / 100;
const r0 = (x) => Math.round(x);

// Normalizează tarifele venite din setări: [min,max] sau {min,max}; ignoră valorile invalide (cad pe implicit).
const ALIAS = { pana_la_5kg: 'pana_5kg', '5_15kg': 'intre_5_15kg', '15_30kg': 'intre_15_30kg' };
const BANDS = ['documente', 'pana_5kg', 'intre_5_15kg', 'intre_15_30kg', 'biciclete', 'bagaje_mari'];
const pos = (x) => Number.isFinite(+x) && +x >= 0;
export function normalizeTariffs(raw) {
  const t = { ...DEFAULT_TARIFFS };
  if (!raw || typeof raw !== 'object') return t;
  for (const [k0, v] of Object.entries(raw)) {
    const k = ALIAS[k0] || k0;
    if (BANDS.includes(k)) {
      const r = Array.isArray(v) ? v : v && typeof v === 'object' ? [v.min, v.max] : null;
      if (r && r.length === 2 && pos(r[0]) && pos(r[1]) && +r[0] <= +r[1]) t[k] = [+r[0], +r[1]];
    } else if (k === 'peste_30kg' && v && typeof v === 'object') {
      if (pos(v.baza)) t.peste_30kg_baza = +v.baza;
      if (pos(v.eur_per_kg_peste_30)) t.peste_30kg_pe_kg = +v.eur_per_kg_peste_30;
      if (pos(v.max)) t.maxim = +v.max;
    } else if (['peste_30kg_baza', 'peste_30kg_pe_kg', 'maxim'].includes(k) && pos(v)) t[k] = +v;
  }
  return t;
}

// greutate taxabilă: max(reală, volumetrică L×l×h/5000)
export const volumetricKg = (l, w, h) => (l > 0 && w > 0 && h > 0 ? (l * w * h) / 5000 : 0);
export const chargeableKg = (p) => Math.max(Number(p.weightKg) || 0, volumetricKg(Number(p.lengthCm), Number(p.widthCm), Number(p.heightCm)));

export function distanceMultiplier(km) {
  if (!(km > 0)) return 1;
  if (km < 300) return 0.6;
  if (km < 800) return 0.8;
  if (km < 1500) return 1;
  if (km < 2500) return 1.2;
  return 1.4;
}

// banda de bază după categorie și greutate
export function baseBand(p, t = DEFAULT_TARIFFS) {
  const kg = chargeableKg(p);
  if (p.category === 'documente' && (Number(p.weightKg) || 0) <= 1) return { key: 'documente', range: t.documente };
  if (p.category === 'biciclete') return { key: 'biciclete', range: t.biciclete };
  if (p.category === 'bagaje' && kg > 15 && kg <= 30) return { key: 'bagaje_mari', range: t.bagaje_mari };
  if (kg <= 5) return { key: 'pana_5kg', range: t.pana_5kg };
  if (kg <= 15) return { key: 'intre_5_15kg', range: t.intre_5_15kg };
  if (kg <= 30) return { key: 'intre_15_30kg', range: t.intre_15_30kg };
  const v = Math.min(t.maxim, t.peste_30kg_baza + (kg - 30) * t.peste_30kg_pe_kg);
  return { key: 'peste_30kg', range: [r0(v * 0.85), r0(v * 1.15)] };
}

/**
 * Tarif orientativ. p: { category, weightKg, lengthCm, widthCm, heightCm, fragile, declaredValueEur,
 *   pickupMode, deliveryMode, availableFrom, deliverBy }, opts: { km, detourKm, tariffs, now }
 * → { min, max, recommended, factors: [[etichetă, efect]], band }
 */
export function estimatePrice(p, { km = null, detourKm = 0, tariffs = DEFAULT_TARIFFS, now = new Date() } = {}) {
  const t = normalizeTariffs(tariffs);
  const band = baseBand(p, t);
  let [lo, hi] = band.range;
  const factors = [];
  const dm = distanceMultiplier(km);
  if (dm !== 1) { lo *= dm; hi *= dm; factors.push([`Distanță ${km ? Math.round(km) + ' km' : ''}`.trim(), `×${dm}`]); }
  if (p.fragile) { lo *= 1.15; hi *= 1.15; factors.push(['Fragil', '+15%']); }
  const v = Number(p.declaredValueEur) || 0;
  if (v > 200) { const add = (v - 200) * 0.01; lo += add; hi += add; factors.push(['Valoare declarată (manipulare)', `+${r2(add)} €`]); }
  if (p.availableFrom && p.deliverBy) {
    const days = (new Date(p.deliverBy) - new Date(p.availableFrom > toDay(now) ? p.availableFrom : toDay(now))) / 86400e3;
    if (days <= 3) { lo *= 1.2; hi *= 1.2; factors.push(['Urgent (≤ 3 zile)', '+20%']); }
  }
  if (detourKm > 0) { const add = detourKm * 0.5; lo += add; hi += add; factors.push([`Abatere ${Math.round(detourKm)} km`, `+${r2(add)} €`]); }
  const addr = (p.pickupMode === 'adresa' ? 5 : 0) + (p.deliveryMode === 'adresa' ? 5 : 0);
  if (addr) { lo += addr; hi += addr; factors.push(['Preluare/predare la adresă', `+${addr} €`]); }
  lo = Math.max(1, r0(lo)); hi = Math.max(lo, r0(hi));
  return { min: lo, max: hi, recommended: r0((lo + hi) / 2), factors, band: band.key };
}
const toDay = (d) => new Date(d).toISOString().slice(0, 10);

/**
 * Împărțirea prețului: { price, commission, net, pct, promo }
 * c: { pct, pctFirma, minEur, promoZeroUntil }, isCompany: transportatorul este firmă
 */
export function splitPrice(price, c = DEFAULT_COMMISSION, { isCompany = false, now = new Date() } = {}) {
  const cfg = { ...DEFAULT_COMMISSION, ...(c || {}) };
  const p = r2(Number(price) || 0);
  // ca pe server: promoția e valabilă inclusiv în ziua de final (data >= azi)
  const promo = !!(cfg.promoZeroUntil && String(cfg.promoZeroUntil).slice(0, 10) >= new Date(now).toISOString().slice(0, 10));
  const pct = promo ? 0 : Number(isCompany ? cfg.pctFirma : cfg.pct) || 0;
  let commission = promo ? 0 : Math.max(r2((p * pct) / 100), Number(cfg.minEur) || 0);
  commission = Math.min(commission, p);
  return { price: p, commission: r2(commission), net: r2(p - commission), pct, promo };
}

// Simulator de venit suplimentar: colete × preț mediu × curse pe lună (brut, înainte de comisioane, taxe, cheltuieli)
export function simulateIncome({ parcels = 5, avgPrice = 25, tripsPerMonth = 4, commissionPct = 10 } = {}) {
  const gross = Math.max(0, parcels) * Math.max(0, avgPrice) * Math.max(0, tripsPerMonth);
  const commission = r2((gross * Math.max(0, commissionPct)) / 100);
  return { gross: r2(gross), commission, afterCommission: r2(gross - commission) };
}
