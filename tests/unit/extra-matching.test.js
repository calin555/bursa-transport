import { describe, it, expect } from 'vitest';
import { projectOnPath, densify, simplify, pathKm, haversineKm } from '../../src/data/extra/geometry';
import { evaluateMatch, matchParcels, matchRoutes, bestCombination, peakLoad, fitsCapacity, routeSummaryText } from '../../src/data/extra/matching';
import { buildRoutePath } from '../../src/data/extra/routing';

const P = { cluj: [46.77, 23.59], oradea: [47.07, 21.92], budapesta: [47.50, 19.04], viena: [48.21, 16.37], munchen: [48.14, 11.58], iasi: [47.16, 27.59], gyor: [47.69, 17.63] };
const path = densify([P.cluj, P.budapesta, P.viena, P.munchen], 25);
const route = {
  path, departAt: '2027-01-10T06:00:00', arriveAt: '2027-01-11T08:00:00', vehicleType: 'duba',
  maxWeightKg: 100, maxVolumeL: 1000, maxLengthCm: 200, maxWidthCm: 120, maxHeightCm: 120,
  acceptedCategories: [], maxDetourKm: 20, pickupAtAddress: true, deliveryAtAddress: true, meetAtParking: true, minPriceEur: 0, reservations: [],
};
const parcel = (from, to, extra = {}) => ({
  fromLat: from[0], fromLon: from[1], toLat: to[0], toLon: to[1], availableFrom: '2027-01-09', deliverBy: '2027-01-15',
  category: 'colete_personale', weightKg: 10, lengthCm: 40, widthCm: 30, heightCm: 30, fragile: false, budgetEur: 40,
  pickupMode: 'adresa', deliveryMode: 'adresa', meetingFlexible: false, ...extra,
});

describe('geometrie', () => {
  it('proiecția pe polilinie dă km de-a lungul traseului și distanța laterală', () => {
    const pr = projectOnPath(path, P.viena);
    expect(pr.distKm).toBeLessThan(1);
    expect(pr.kmAlong).toBeGreaterThan(pathKm(path) * 0.5);
    expect(pr.kmAlong).toBeLessThan(pathKm(path));
    expect(projectOnPath(path, P.iasi).distKm).toBeGreaterThan(200);
  });
  it('densify păstrează capetele, simplify respectă limita de puncte', () => {
    expect(path[0]).toEqual(P.cluj);
    expect(path.at(-1)).toEqual(P.munchen);
    expect(haversineKm(path[0], path[1])).toBeLessThanOrEqual(26);
    const long = densify([P.cluj, P.munchen], 0.5);
    expect(long.length).toBeGreaterThan(600);
    expect(simplify(long, 600).length).toBeLessThanOrEqual(600);
  });
});

describe('matching pe segmente (exemplul Cluj–Budapesta–Viena–München)', () => {
  it.each([
    ['Cluj–Viena', P.cluj, P.viena],
    ['Oradea–München', P.oradea, P.munchen],
    ['Budapesta–Viena', P.budapesta, P.viena],
    ['Viena–München', P.viena, P.munchen],
  ])('%s este compatibil', (_, a, b) => {
    const m = evaluateMatch(route, parcel(a, b));
    expect(m.reasons).toEqual([]);
    expect(m.compatible).toBe(true);
    expect(m.score).toBeGreaterThan(0);
    expect(m.score).toBeLessThanOrEqual(100);
    expect(m.dropKm).toBeGreaterThan(m.pickupKm);
  });
  it('Oradea e aproape de traseu: abaterea e mică dar nenulă la preluarea de la adresă', () => {
    const m = evaluateMatch(route, parcel(P.oradea, P.munchen));
    expect(m.pickupDistKm).toBeLessThan(20);
    expect(m.detourKm).toBeGreaterThanOrEqual(0);
    expect(m.extraMinutes).toBeGreaterThanOrEqual(30);
  });
  it('sensul invers și punctele departe de traseu sunt respinse cu motiv', () => {
    const inv = evaluateMatch(route, parcel(P.viena, P.cluj));
    expect(inv.compatible).toBe(false);
    expect(inv.reasons.join(' ')).toMatch(/sens invers/);
    const far = evaluateMatch(route, parcel(P.iasi, P.viena));
    expect(far.compatible).toBe(false);
    expect(far.score).toBe(0);
  });
  it('parcare + întâlnire flexibilă → abatere zero pentru șofer', () => {
    const m = evaluateMatch(route, parcel(P.oradea, P.munchen, { pickupMode: 'parcare', deliveryMode: 'parcare', meetingFlexible: true }));
    expect(m.detourKm).toBe(0);
  });
  it('respectă categoria, dimensiunile, greutatea, termenul și tariful minim', () => {
    expect(evaluateMatch({ ...route, acceptedCategories: ['documente'] }, parcel(P.cluj, P.viena)).compatible).toBe(false);
    expect(evaluateMatch(route, parcel(P.cluj, P.viena, { lengthCm: 300 })).compatible).toBe(false);
    // rotirea e permisă: 110×190×40 intră în 200×120×120
    expect(evaluateMatch(route, parcel(P.cluj, P.viena, { lengthCm: 110, widthCm: 190, heightCm: 40 })).compatible).toBe(true);
    expect(evaluateMatch(route, parcel(P.cluj, P.viena, { weightKg: 150 })).compatible).toBe(false);
    expect(evaluateMatch(route, parcel(P.cluj, P.munchen, { deliverBy: '2027-01-10' })).compatible).toBe(false);
    expect(evaluateMatch(route, parcel(P.cluj, P.viena, { availableFrom: '2027-01-20', deliverBy: '2027-01-25' })).compatible).toBe(false);
    expect(evaluateMatch({ ...route, minPriceEur: 50 }, parcel(P.cluj, P.viena)).compatible).toBe(false);
  });
  it('venit, comision, cost și profit sunt coerente', () => {
    const m = evaluateMatch(route, parcel(P.cluj, P.viena, { budgetEur: 50 }), { commission: { pct: 10, minEur: 1 } });
    expect(m.revenue).toBe(50);
    expect(m.commission).toBe(5);
    expect(m.net).toBe(45);
    expect(m.profit).toBeCloseTo(45 - m.extraCost, 2);
  });
  it('fără buget folosește tariful recomandat', () => {
    const m = evaluateMatch(route, parcel(P.cluj, P.viena, { budgetEur: 0 }));
    expect(m.revenue).toBeGreaterThan(0);
  });
  it('matchParcels pune compatibilele primele; matchRoutes întoarce doar compatibile', () => {
    const list = matchParcels(route, [parcel(P.iasi, P.viena), parcel(P.cluj, P.viena)]);
    expect(list[0].m.compatible).toBe(true);
    expect(list[1].m.compatible).toBe(false);
    expect(matchRoutes(parcel(P.cluj, P.viena), [route, { ...route, maxWeightKg: 1 }])).toHaveLength(1);
  });
});

describe('capacitate pe segmente', () => {
  it('încărcarea maximă ține cont de suprapuneri, nu de sumă', () => {
    const res = [{ pickupKm: 0, dropKm: 100, weightKg: 60, volumeL: 10 }, { pickupKm: 100, dropKm: 200, weightKg: 60, volumeL: 10 }];
    expect(peakLoad(res).weightKg).toBe(60); // la km 100 se descarcă înainte să se încarce
    expect(fitsCapacity({ maxWeightKg: 100, maxVolumeL: 100 }, res, { pickupKm: 50, dropKm: 150, weightKg: 50, volumeL: 1 })).toBe(false);
    expect(fitsCapacity({ maxWeightKg: 100, maxVolumeL: 100 }, res, { pickupKm: 150, dropKm: 250, weightKg: 40, volumeL: 1 })).toBe(true);
  });
  it('rezervările existente blochează coletul care s-ar suprapune peste capacitate', () => {
    const full = { ...route, reservations: [{ pickupKm: 0, dropKm: 2000, weightKg: 95, volumeL: 10 }] };
    const m = evaluateMatch(full, parcel(P.budapesta, P.viena));
    expect(m.compatible).toBe(false);
    expect(m.reasons.join(' ')).toMatch(/capacitate/);
  });
});

describe('combinația optimă', () => {
  it('alege setul care maximizează profitul fără depășirea capacității', () => {
    const r = { ...route, maxWeightKg: 50 };
    const ps = [
      parcel(P.cluj, P.munchen, { weightKg: 40, budgetEur: 60 }),        // ocupă tot traseul
      parcel(P.cluj, P.budapesta, { weightKg: 30, budgetEur: 40 }),
      parcel(P.budapesta, P.munchen, { weightKg: 30, budgetEur: 45 }),   // disjunct față de precedentul
    ];
    const combo = bestCombination(r, matchParcels(r, ps));
    expect(combo.exact).toBe(true);
    expect(combo.picked).toHaveLength(2); // 40+45 > 60
    expect(combo.picked.map((x) => x.parcel.budgetEur).sort()).toEqual([40, 45]);
    expect(routeSummaryText('Cluj–München', combo)).toMatch(/Ai 2 colete disponibile pe traseul Cluj–München\. Venit suplimentar estimat: \d+ euro\. Abatere totală estimată: \d+ km\./);
  });
  it('greedy peste limită și text pentru zero colete', () => {
    const ps = Array.from({ length: 25 }, () => parcel(P.cluj, P.viena, { weightKg: 10, budgetEur: 20 }));
    const combo = bestCombination(route, matchParcels(route, ps));
    expect(combo.exact).toBe(false);
    expect(combo.picked).toHaveLength(10); // 100 kg / 10 kg
    expect(routeSummaryText('X', { picked: [] })).toMatch(/nu sunt colete/);
  });
});

describe('rutare', () => {
  it('fără OSRM: traseu estimat densificat', async () => {
    const r = await buildRoutePath([{ lat: P.cluj[0], lon: P.cluj[1] }, { lat: P.viena[0], lon: P.viena[1] }], { osrmUrl: '' });
    expect(r.source).toBe('estimat');
    expect(r.path.length).toBeGreaterThan(10);
    expect(r.km).toBeGreaterThan(600);
  });
  it('cu OSRM: folosește geometria reală; la eroare cade pe estimare', async () => {
    const fetchFn = async () => ({ ok: true, json: async () => ({ routes: [{ distance: 812345, geometry: { coordinates: [[23.59, 46.77], [20, 47.3], [16.37, 48.21]] } }] }) });
    const r = await buildRoutePath([{ lat: 46.77, lon: 23.59 }, { lat: 48.21, lon: 16.37 }], { osrmUrl: 'https://osrm.example', fetchFn });
    expect(r.source).toBe('osrm');
    expect(r.km).toBe(812.3);
    expect(r.path[1]).toEqual([47.3, 20]);
    const bad = await buildRoutePath([{ lat: 46.77, lon: 23.59 }, { lat: 48.21, lon: 16.37 }], { osrmUrl: 'https://osrm.example', fetchFn: async () => { throw new Error('x'); } });
    expect(bad.source).toBe('estimat');
  });
});
