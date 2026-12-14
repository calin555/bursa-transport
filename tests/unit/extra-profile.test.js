import { describe, expect, it } from 'vitest';
import { estimateDurationMin, fmtDuration } from '../../src/data/extra/geometry';
import { EXTRA_VEHICLES, VEHICLE_PRESETS, applyVehiclePreset, categoryHue, departPreset, firstStepOfRouteErrors, joinDepart, localDT, nextFullHour, splitDepart, validateRoute, vehiclePresetOf, DATE_PRESETS, LANGUAGES, SIZE_PRESETS, addDays, datePreset, defaultDeliverBy, firstStepOfErrors, sizePresetOf, isParcelExpired, languageLabel, validateRepost } from '../../src/data/extra/constants';

describe('estimateDurationMin', () => {
  it('70 km/h fără pauză sub 4,5 h', () => {
    expect(estimateDurationMin(70)).toBe(60);
    expect(estimateDurationMin(0)).toBe(0);
  });
  it('adaugă 45 min la fiecare 4,5 h complete', () => {
    expect(estimateDurationMin(315)).toBe(270 + 45); // exact 4,5 h
    expect(estimateDurationMin(734)).toBe(Math.round((734 / 70) * 60) + 2 * 45);
    expect(estimateDurationMin(700)).toBe(600 + 2 * 45);
  });
  it('null pentru valori invalide', () => {
    for (const v of [null, undefined, '', 'abc', -5, NaN, Infinity]) expect(estimateDurationMin(v)).toBeNull();
  });
});

describe('fmtDuration', () => {
  it('formatează ore și minute', () => {
    expect(fmtDuration(598)).toBe('~9 h 58 min');
    expect(fmtDuration(45)).toBe('~45 min');
    expect(fmtDuration(60)).toBe('~1 h 0 min');
  });
  it('nespecificat pentru invalid', () => { expect(fmtDuration(null)).toBe('nespecificat'); });
});

describe('limbi', () => {
  it('23 de coduri unice cu etichetă', () => {
    expect(new Set(LANGUAGES.map((l) => l[0])).size).toBe(23);
    expect(languageLabel('ro')).toBe('Română');
    expect(languageLabel('xx')).toBe('nespecificat');
  });
});

describe('repostare', () => {
  const today = '2026-12-14';
  it('validează datele', () => {
    expect(validateRepost('2026-12-15', '2026-12-20', today)).toBeNull();
    expect(validateRepost('', '2026-12-20', today)).toMatch(/ambele/);
    expect(validateRepost('2026-12-01', '2026-12-20', today)).toMatch(/trecut/);
    expect(validateRepost('2026-12-20', '2026-12-15', today)).toMatch(/înainte/);
  });
  it('detectează cererea expirată', () => {
    expect(isParcelExpired({ status: 'publicat', deliverBy: '2026-12-10' }, today)).toBe(true);
    expect(isParcelExpired({ status: 'publicat', deliverBy: '2026-12-14' }, today)).toBe(false);
    expect(isParcelExpired({ status: 'rezervat', deliverBy: '2026-12-10' }, today)).toBe(false);
  });
});

describe('asistent colet', () => {
  it('date prestabilite', () => {
    expect(datePreset('asap', '2026-12-14')).toBe('2026-12-14');
    expect(datePreset('maine', '2026-12-31')).toBe('2027-01-01');
    expect(datePreset('alta', '2026-12-14')).toBeNull();
    expect(addDays('2026-12-14', 7)).toBe('2026-12-21');
    expect(defaultDeliverBy('2026-12-14')).toBe('2026-12-21');
    expect(defaultDeliverBy('')).toBe('');
    expect(DATE_PRESETS).toHaveLength(3);
  });
  it('dimensiuni prestabilite', () => {
    expect(sizePresetOf({ lengthCm: '60', widthCm: 40, heightCm: '40' }).id).toBe('mediu');
    expect(sizePresetOf({ lengthCm: '61', widthCm: 40, heightCm: 40 })).toBeNull();
    expect(sizePresetOf({ lengthCm: '', widthCm: '', heightCm: '' })).toBeNull();
    expect(SIZE_PRESETS.map((x) => x.id)).toEqual(['plic', 'mic', 'mediu', 'mare']);
  });
  it('pasul cu erori', () => {
    expect(firstStepOfErrors({ toCity: 'x', weightKg: 'y' })).toBe(1);
    expect(firstStepOfErrors({ weightKg: 'y' })).toBe(2);
  });
});

describe('asistent traseu', () => {
  const now = new Date(2026, 11, 14, 10, 25); // 14 dec 2026, 10:25 local
  it('ora de plecare', () => {
    expect(departPreset('azi', now)).toBe('2026-12-14T11:00');
    expect(departPreset('azi', now, '15:30')).toBe('2026-12-14T15:30');
    expect(departPreset('maine', now)).toBe('2026-12-15T08:00');
    expect(departPreset('maine', now, '06:15')).toBe('2026-12-15T06:15');
    expect(departPreset('alta', now)).toBeNull();
    expect(localDT(nextFullHour(new Date(2026, 11, 14, 23, 10)))).toBe('2026-12-15T00:00');
    expect(splitDepart('2026-12-14T11:00')).toEqual({ date: '2026-12-14', time: '11:00' });
    expect(joinDepart('2026-12-20', '')).toBe('2026-12-20T08:00');
    expect(joinDepart('', '10:00')).toBe('');
  });
  it('capacitățile prestabilite sunt valide pentru server', () => {
    expect(Object.keys(VEHICLE_PRESETS).sort()).toEqual(EXTRA_VEHICLES.map((v) => v[0]).sort());
    for (const [vehicleType, list] of Object.entries(VEHICLE_PRESETS)) {
      for (const x of list) {
        const f = { vehicleType, ...applyVehiclePreset(x), maxDetourKm: 10, acceptedCategories: ['documente'], pickupAtAddress: true, waypoints: [{ name: 'A', lat: 1, lon: 1 }, { name: 'B', lat: 2, lon: 2 }], departAt: '2099-01-01T08:00', arriveAt: '2099-01-01T12:00' };
        expect(validateRoute(f), `${vehicleType}/${x.id}`).toEqual({});
        expect(vehiclePresetOf(f)?.id).toBe(x.id);
      }
    }
  });
  it('pasul cu erori și culori', () => {
    expect(firstStepOfRouteErrors({ departAt: 'x', maxWeightKg: 'y' })).toBe(1);
    expect(firstStepOfRouteErrors({ arriveAt: 'x' })).toBe(2);
    expect(categoryHue('documente')).not.toBe(categoryHue('haine'));
    expect(categoryHue('necunoscut')).toBe(215);
  });
});

import { routesInWindow, validateParcel as vp } from '../../src/data/extra/constants.js';
describe('routesInWindow și valoare declarată opțională', () => {
  const rs = [
    { id: 'a', status: 'activ', driverUser: 'u1', departAt: '2026-12-20T08:00:00Z', arriveAt: '2026-12-21T08:00:00Z' },
    { id: 'b', status: 'activ', driverUser: 'u2', departAt: '2027-01-10T08:00:00Z', arriveAt: '2027-01-11T08:00:00Z' },
    { id: 'c', status: 'anulat', driverUser: 'u3', departAt: '2026-12-20T08:00:00Z' },
    { id: 'd', status: 'activ', driverUser: 'me', departAt: '2026-12-20T08:00:00Z' },
  ];
  it('păstrează doar traseele active din fereastra de date, fără ale mele', () => {
    expect(routesInWindow(rs, { availableFrom: '2026-12-15', deliverBy: '2026-12-22', excludeUser: 'me' }).map((r) => r.id)).toEqual(['a']);
  });
  it('fără date → toate cele active', () => { expect(routesInWindow(rs, {}).map((r) => r.id)).toEqual(['a', 'b', 'd']); });
  it('valoarea declarată goală nu e eroare', () => {
    expect(vp({ declaredValueEur: '' }).declaredValueEur).toBeUndefined();
    expect(vp({ declaredValueEur: '-5' }).declaredValueEur).toBeTruthy();
  });
});

import { buildRoutePath } from '../../src/data/extra/routing.js';
describe('buildRoutePath cu serviciu de rutare', () => {
  const wps = [{ lat: 44.43, lon: 26.1 }, { lat: 51.5, lon: -0.13 }];
  it('folosește traseul pe drum când serviciul răspunde', async () => {
    const remote = async () => ({ path: [[44.43, 26.1], [47.5, 19.04], [48.2, 16.37], [51.5, -0.13]], km: 2550 });
    const g = await buildRoutePath(wps, { remote, osrmUrl: '' });
    expect(g.source).toBe('osrm'); expect(g.km).toBe(2550); expect(g.path).toContainEqual([47.5, 19.04]);
  });
  it('cade pe estimare când serviciul eșuează', async () => {
    const g = await buildRoutePath(wps, { remote: async () => { throw new Error('x'); }, osrmUrl: '' });
    expect(g.source).toBe('estimat'); expect(g.path.length).toBeGreaterThan(2);
  });
});
