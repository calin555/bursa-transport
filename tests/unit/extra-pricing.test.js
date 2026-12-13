import { describe, it, expect } from 'vitest';
import { estimatePrice, splitPrice, simulateIncome, baseBand, chargeableKg } from '../../src/data/extra/pricing';
import { validateParcel, validateRoute, forbiddenTerms, weeklyOccurrences } from '../../src/data/extra/constants';
import { orderActions, offerActions, offerPrice, TIMELINE } from '../../src/data/extra/status';

const base = { category: 'colete_personale', weightKg: 3, lengthCm: 20, widthCm: 20, heightCm: 20, pickupMode: 'parcare', deliveryMode: 'parcare' };

describe('benzi de tarif', () => {
  it.each([
    [{ ...base, category: 'documente', weightKg: 0.2 }, 'documente', [5, 10]],
    [base, 'pana_5kg', [10, 20]],
    [{ ...base, weightKg: 10 }, 'intre_5_15kg', [20, 35]],
    [{ ...base, weightKg: 25 }, 'intre_15_30kg', [35, 60]],
    [{ ...base, category: 'biciclete', weightKg: 14 }, 'biciclete', [40, 70]],
    [{ ...base, category: 'bagaje', weightKg: 23 }, 'bagaje_mari', [30, 50]],
  ])('%#: banda %s', (p, key, range) => {
    const b = baseBand(p);
    expect(b.key).toBe(key);
    expect(b.range).toEqual(range);
  });
  it('greutatea volumetrică contează pentru colete mari și ușoare', () => {
    expect(chargeableKg({ weightKg: 2, lengthCm: 100, widthCm: 50, heightCm: 50 })).toBe(50);
    expect(baseBand({ ...base, weightKg: 2, lengthCm: 100, widthCm: 50, heightCm: 50 }).key).toBe('peste_30kg');
  });
  it('tarifele pot fi suprascrise de administrator', () => {
    expect(estimatePrice(base, { km: 1000, tariffs: { pana_5kg: [12, 22] } })).toMatchObject({ min: 12, max: 22, recommended: 17 });
  });
});

describe('estimatePrice', () => {
  it('distanța medie (800–1500 km) nu modifică banda', () => {
    expect(estimatePrice(base, { km: 1000 })).toMatchObject({ min: 10, max: 20, recommended: 15 });
  });
  it('aplică distanță scurtă, fragil, valoare, urgență, abatere și predare la adresă', () => {
    const p = { ...base, fragile: true, declaredValueEur: 700, pickupMode: 'adresa', deliveryMode: 'adresa', availableFrom: '2027-01-10', deliverBy: '2027-01-11' };
    const r = estimatePrice(p, { km: 200, detourKm: 10, now: new Date('2027-01-01') });
    // (10×0,6×1,15 + 5) × 1,2 + 5 + 10 = 29,28 → 29 ; (20×0,6×1,15 + 5) × 1,2 + 5 + 10 = 37,56 → 38
    expect(r.min).toBe(29);
    expect(r.max).toBe(38);
    expect(r.factors.map((f) => f[0]).join('|')).toMatch(/Fragil.*Valoare.*Urgent.*Abatere.*adresă/);
  });
});

describe('splitPrice', () => {
  it('comision procentual cu minim, separat pentru firme, promoție zero', () => {
    expect(splitPrice(40, { pct: 10, minEur: 1 })).toEqual({ price: 40, commission: 4, net: 36, pct: 10, promo: false });
    expect(splitPrice(5, { pct: 10, minEur: 1 }).commission).toBe(1);
    expect(splitPrice(100, { pct: 10, pctFirma: 7, minEur: 1 }, { isCompany: true }).commission).toBe(7);
    expect(splitPrice(100, { pct: 10, promoZeroUntil: '2099-01-01' })).toMatchObject({ commission: 0, net: 100, promo: true });
    expect(splitPrice(0.5, { pct: 10, minEur: 1 }).net).toBe(0);
    expect(splitPrice(100, { pct: 10, promoZeroUntil: '2027-03-01' }, { now: new Date('2027-03-01T22:00:00Z') }).promo).toBe(true);
    expect(splitPrice(100, { pct: 10, promoZeroUntil: '2027-03-01' }, { now: new Date('2027-03-02T08:00:00Z') }).promo).toBe(false);
  });
  it('simulatorul: 5 colete × 25 € × 4 curse = 500 € brut', () => {
    expect(simulateIncome({ parcels: 5, avgPrice: 25, tripsPerMonth: 4, commissionPct: 10 })).toEqual({ gross: 500, commission: 50, afterCommission: 450 });
  });
});

describe('validare', () => {
  const ok = {
    fromCity: 'Cluj-Napoca', toCity: 'Viena', availableFrom: '2027-01-10', deliverBy: '2027-01-15', category: 'haine',
    description: 'Două geci de iarnă și o pereche de ghete, ambalate în cutie.', weightKg: 4, lengthCm: 50, widthCm: 40, heightCm: 30,
    declaredValueEur: 150, budgetEur: 25, pickupMode: 'adresa', deliveryMode: 'parcare', pickupAddress: 'Str. Exemplu 1', recipientName: 'Ana',
    recipientPhone: '+43 660 123 4567', contentDeclared: true,
  };
  it('colet valid', () => expect(validateParcel(ok)).toEqual({}));
  it('respinge conținut interzis, nedeclarat sau necunoscut', () => {
    expect(validateParcel({ ...ok, description: 'Cutie cu artificii pentru Revelion, 2 kg.' }).description).toMatch(/artificii/);
    expect(validateParcel({ ...ok, description: 'Nu știu ce conține, mi-a dat un prieten.' }).description).toMatch(/nu stiu ce contine/);
    expect(validateParcel({ ...ok, contentDeclared: false }).contentDeclared).toBeTruthy();
    expect(forbiddenTerms('Acte și documente originale')).toEqual([]);
    expect(forbiddenTerms('Piese pentru armă')).toEqual(['arma']);
  });
  it('alte erori de colet', () => {
    const e = validateParcel({ ...ok, deliverBy: '2027-01-01', weightKg: 0, recipientPhone: 'abc', pickupAddress: '' });
    expect(Object.keys(e).sort()).toEqual(['deliverBy', 'pickupAddress', 'recipientPhone', 'weightKg']);
  });
  it('traseu valid și invalid', () => {
    const now = new Date('2027-01-01T00:00:00');
    const r = {
      waypoints: [{ name: 'Cluj-Napoca', lat: 46.77, lon: 23.59 }, { name: 'Viena', lat: 48.21, lon: 16.37 }],
      departAt: '2027-01-10T06:00', arriveAt: '2027-01-11T06:00', vehicleType: 'duba', maxWeightKg: 200, maxVolumeL: 2000,
      maxLengthCm: 200, maxWidthCm: 150, maxHeightCm: 150, acceptedCategories: ['haine'], maxDetourKm: 10, pickupAtAddress: true, meetAtParking: false, minPriceEur: 10,
    };
    expect(validateRoute(r, now)).toEqual({});
    const e = validateRoute({ ...r, arriveAt: '2027-01-09T00:00', maxDetourKm: 7, acceptedCategories: [], pickupAtAddress: false }, now);
    expect(Object.keys(e).sort()).toEqual(['acceptedCategories', 'arriveAt', 'maxDetourKm', 'meetAtParking']);
  });
  it('curse recurente săptămânale', () => {
    const o = weeklyOccurrences('2027-01-04T06:00:00Z', '2027-01-05T10:00:00Z', 3, '2027-01-19');
    expect(o.map((x) => x.departAt.slice(0, 10))).toEqual(['2027-01-11', '2027-01-18']);
    expect(new Date(o[0].arriveAt) - new Date(o[0].departAt)).toBe(28 * 3600e3);
  });
});

describe('statusuri și acțiuni', () => {
  it('linia de timp are ordinea corectă', () => {
    expect(TIMELINE[0]).toBe('rezervat');
    expect(TIMELINE.at(-1)).toBe('livrat');
  });
  it('șoferul confirmă preluarea cu PIN, nu poate anula după preluare', () => {
    expect(orderActions({ status: 'confirmat' }, 'sofer')).toEqual(expect.arrayContaining(['status:asteapta_preluarea', 'preluare', 'anuleaza']));
    expect(orderActions({ status: 'in_tranzit' }, 'sofer')).not.toContain('anuleaza');
    expect(orderActions({ status: 'in_tranzit' }, 'client')).toEqual(['incident']);
    expect(orderActions({ status: 'rezervat', confirmedBySender: true }, 'client')).not.toContain('confirma');
    expect(orderActions({ status: 'livrat' }, 'client')).toContain('evalueaza');
  });
  it('la ofertă răspunde partea care nu a făcut ultima propunere', () => {
    const o = { status: 'activa', direction: 'sofer_oferta', priceEur: 30 };
    expect(offerActions(o, 'client')).toEqual(['accepta', 'contraoferta', 'refuza']);
    expect(offerActions(o, 'sofer')).toEqual(['retrage']);
    const c = { ...o, status: 'contraoferta', counteredBy: 'client', counterPriceEur: 25 };
    expect(offerActions(c, 'sofer')).toContain('accepta');
    expect(offerPrice(c)).toBe(25);
    expect(offerActions({ ...o, status: 'acceptata' }, 'client')).toEqual([]);
  });
});

import { camel, snake, reservationsOf } from '../../src/data/extra/rows';
describe('conversie rânduri', () => {
  it('camel/snake în adâncime, fără a atinge path/criteria', () => {
    const r = camel({ max_weight_kg: 5, path: [[1, 2]], waypoints: [{ lat_x: 1 }], criteria: { stare_colet: 5 } });
    expect(r).toEqual({ maxWeightKg: 5, path: [[1, 2]], waypoints: [{ latX: 1 }], criteria: { stare_colet: 5 } });
    expect(snake({ maxWeightKg: 5, skip: undefined, acceptedCategories: ['a'] })).toEqual({ max_weight_kg: 5, accepted_categories: ['a'] });
  });
  it('rezervările exclud comenzile anulate/livrate și alte trasee', () => {
    const o = [{ routeId: 'r', status: 'confirmat', pickupKm: 1, dropKm: 5, weightKg: 2, volumeL: 3 }, { routeId: 'r', status: 'anulat', pickupKm: 1, dropKm: 5 }, { routeId: 'x', status: 'confirmat', pickupKm: 1, dropKm: 2 }];
    expect(reservationsOf(o, 'r')).toEqual([{ pickupKm: 1, dropKm: 5, weightKg: 2, volumeL: 3 }]);
  });
});

import { normalizeTariffs } from '../../src/data/extra/pricing';
describe('tarife din setări', () => {
  it('acceptă forma serverului veche ({min,max}, chei alias) și pe cea nouă; ignoră valorile invalide', () => {
    const old = { documente: { min: 6, max: 11 }, pana_la_5kg: { min: 9, max: 19 }, '5_15kg': { min: 21, max: 36 }, peste_30kg: { baza: 70, eur_per_kg_peste_30: 2, max: 300 } };
    const t = normalizeTariffs(old);
    expect(t.documente).toEqual([6, 11]);
    expect(t.pana_5kg).toEqual([9, 19]);
    expect(t.intre_5_15kg).toEqual([21, 36]);
    expect([t.peste_30kg_baza, t.peste_30kg_pe_kg, t.maxim]).toEqual([70, 2, 300]);
    expect(normalizeTariffs({ documente: 'x', biciclete: [50, 40] })).toEqual(normalizeTariffs(null));
    expect(() => estimatePrice({ category: 'documente', weightKg: 0.2 }, { km: 1000, tariffs: old })).not.toThrow();
    expect(estimatePrice({ category: 'documente', weightKg: 0.2 }, { km: 1000, tariffs: old })).toMatchObject({ min: 6, max: 11 });
  });
});
