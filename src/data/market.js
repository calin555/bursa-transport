/**
 * Model de tarife și „insight-uri” pe rută (în stilul DAT RateView / Truckstop Rate Insights).
 * Pe localStorage folosim un istoric demo generat determinist; în Supabase devine view-ul `lane_rates`
 * calculat din cursele finalizate (bookings) din ultimele 30 de zile.
 */
export const BASE_EUR_KM = {
  prelata: 1.15, frigorific: 1.35, duba: 1.05, cisterna: 1.4, platforma: 1.3, basculanta: 1.5, container: 1.25, autoutilitara: 0.65,
};

// cursele scurte se plătesc mai bine pe km (încărcare/descărcare, drum gol)
export function distanceFactor(km) {
  if (!km) return 1;
  if (km < 150) return 1.8;
  if (km < 300) return 1.4;
  if (km < 600) return 1.15;
  return 1;
}

export const marketRatePerKm = (vehicleType, km) => (BASE_EUR_KM[vehicleType] || 1.15) * distanceFactor(km);
export const roundTo = (n, step = 10) => Math.round(n / step) * step;
export const perKm = (price, km) => (price && km ? Math.round((price / km) * 100) / 100 : null);

const band = (km) => (km < 300 ? 's' : km < 900 ? 'm' : 'l');

/**
 * @param history  [{fromCity,toCity,fromCountry,toCountry,vehicleType,distanceKm,price,date}]
 * @param q        {fromCity,toCity,fromCountry,toCountry,vehicleType,distanceKm}
 */
export function computeLaneInsights(history, q) {
  if (!q || !q.distanceKm) return null;
  const valid = history.filter((h) => h.price && h.distanceKm);
  const tiers = [
    ['aceeași rută', (h) => h.fromCity === q.fromCity && h.toCity === q.toCity],
    ['aceleași țări și tip de vehicul', (h) => h.fromCountry === q.fromCountry && h.toCountry === q.toCountry && h.vehicleType === q.vehicleType],
    ['aceleași țări', (h) => h.fromCountry === q.fromCountry && h.toCountry === q.toCountry],
    ['același tip de vehicul și distanță similară', (h) => h.vehicleType === q.vehicleType && band(h.distanceKm) === band(q.distanceKm)],
  ];
  for (const [basis, fn] of tiers) {
    const rows = valid.filter(fn);
    if (rows.length >= 3) {
      const rates = rows.map((h) => h.price / h.distanceKm).sort((a, b) => a - b);
      const avg = rates.reduce((s, x) => s + x, 0) / rates.length;
      // corectăm pentru diferența de distanță dacă nu e aceeași rută
      const adj = basis === 'aceeași rută' ? 1 : distanceFactor(q.distanceKm) / (rows.reduce((s, h) => s + distanceFactor(h.distanceKm), 0) / rows.length);
      const r2 = (x) => Math.round(x * adj * 100) / 100;
      return {
        basis, n: rows.length,
        avgPerKm: r2(avg), minPerKm: r2(rates[0]), maxPerKm: r2(rates[rates.length - 1]),
        p25PerKm: r2(rates[Math.floor(rates.length * 0.25)]), p75PerKm: r2(rates[Math.floor(rates.length * 0.75)]),
        suggested: roundTo(avg * adj * q.distanceKm),
      };
    }
  }
  const est = marketRatePerKm(q.vehicleType, q.distanceKm);
  return { basis: 'estimare model', n: 0, avgPerKm: Math.round(est * 100) / 100, minPerKm: Math.round(est * 0.85 * 100) / 100, maxPerKm: Math.round(est * 1.15 * 100) / 100, suggested: roundTo(est * q.distanceKm) };
}

/** Cum se compară un preț cu piața: 'sub' | 'in' | 'peste' */
export function compareToMarket(price, km, ins) {
  const r = perKm(price, km);
  if (!r || !ins) return null;
  if (r < ins.avgPerKm * 0.9) return 'sub';
  if (r > ins.avgPerKm * 1.1) return 'peste';
  return 'in';
}
