import { describe, it, expect } from 'vitest';
import { isGroupage, loadSpacePallets, truckFreePallets, truckShare, groupageTruckMatches, groupageCost } from '../../src/data/groupage.js';
import { validate, normalizeFields, EMPTY_LOAD, EMPTY_TRUCK } from '../../src/validation.js';

const gl = (o) => ({ kind: 'load', loadType: 'grupaj', fromCity: 'Timișoara', fromCountry: 'RO', toCity: 'Iași', toCountry: 'RO', vehicleType: 'prelata', pallets: 2, weight: 1, ...o });
const tr = (o) => ({ kind: 'truck', locCity: 'Arad', locCountry: 'RO', destCountry: '', vehicleType: 'prelata', ...o });

describe('grupaj – spațiu și cotă din camion', () => {
  it('paleții au prioritate; metrii se transformă în europaleți', () => {
    expect(loadSpacePallets({ pallets: 2, ldm: 5 })).toBe(2);
    expect(loadSpacePallets({ ldm: 13.6 })).toBe(33);
    expect(loadSpacePallets({})).toBeNull();
    expect(truckFreePallets({ freeLdm: 6.8 })).toBe(16.5);
    expect(truckFreePallets({})).toBeNull();
  });
  it('cota = maximul dintre spațiu și greutate, limitată la 100%', () => {
    expect(truckShare({ pallets: 2, weight: 1 })).toBeCloseTo(2 / 33);
    expect(truckShare({ pallets: 2, weight: 12 })).toBeCloseTo(0.5);
    expect(truckShare({ pallets: 2 }, { pallets: 8 })).toBeCloseTo(0.25);
    expect(truckShare({ pallets: 40 })).toBe(1);
    expect(truckShare({})).toBeNull();
  });
  it('cost alocat și preț pe palet', () => {
    const r = groupageCost(611, 2 / 33, { pallets: 2 });
    expect(r.cost).toBeCloseTo(37.03, 1);
    expect(r.perPallet).toBeCloseTo(18.5, 1);
    expect(groupageCost(0, 0.5, {})).toBeNull();
  });
});

describe('grupaj – potrivire camioane', () => {
  it('țară, destinație, tip vehicul și spațiu', () => {
    const trucks = [
      tr({ id: 1, freePallets: 10 }),
      tr({ id: 2, freePallets: 1 }),                 // prea puțin loc
      tr({ id: 3, locCountry: 'HU' }),               // altă țară
      tr({ id: 4, destCountry: 'DE' }),              // altă destinație
      tr({ id: 5, vehicleType: 'frigorific' }),      // alt tip
      tr({ id: 6, locCity: 'Timișoara' }),           // fără spațiu declarat = gol, același oraș → primul
    ];
    expect(groupageTruckMatches(gl(), trucks).map((t) => t.id)).toEqual([6, 1]);
    expect(groupageTruckMatches(gl({ loadType: 'complet' }), trucks)).toEqual([]);
    expect(isGroupage(gl())).toBe(true);
  });
});

describe('grupaj – validare', () => {
  const base = { ...EMPTY_LOAD, fromCity: 'Cluj', toCity: 'Viena', toCountry: 'AT', loadDate: '2027-01-10', weight: '1', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678', bidMode: 'contact' };
  it('grupajul cere paleți sau metri de podea', () => {
    expect(validate('load', { ...base, loadType: 'grupaj' }).pallets).toMatch(/grupaj/);
    expect(validate('load', { ...base, loadType: 'grupaj', ldm: '1.2' }).pallets).toBeUndefined();
    expect(validate('load', { ...base, loadType: 'grupaj', ldm: '14' }).ldm).toBeTruthy();
    expect(validate('load', { ...base }).pallets).toBeUndefined();
    expect(normalizeFields('load', { ...base, loadType: 'x' }).loadType).toBe('complet');
  });
  it('spațiu liber la camion: 1–40 paleți, max 13,6 m', () => {
    const t = { ...EMPTY_TRUCK, locCity: 'Arad', availDate: '2027-01-01', capacity: '24', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678' };
    expect(validate('truck', t).freePallets).toBeUndefined();
    expect(validate('truck', { ...t, freePallets: '0' }).freePallets).toBeTruthy();
    expect(validate('truck', { ...t, freePallets: '12' }).freePallets).toBeUndefined();
    expect(validate('truck', { ...t, freeLdm: '20' }).freeLdm).toBeTruthy();
  });
});
