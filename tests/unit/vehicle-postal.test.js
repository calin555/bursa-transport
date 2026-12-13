import { describe, it, expect } from 'vitest';
import { vehicleTypesOf, vehicleLabels, hasVehicleType, toggleVehicleType, normalizePostalCode, isValidPostalCode, placeLabel } from '../../src/data/constants.js';
import { validate, normalizeFields, EMPTY_LOAD, EMPTY_TRUCK } from '../../src/validation.js';
import { groupageTruckMatches } from '../../src/data/groupage.js';

const load = (o) => ({ ...EMPTY_LOAD, fromCity: 'Huedin', toCity: 'Wegberg', toCountry: 'DE', loadDate: '2027-01-10', weight: '10', vehicleType: '', vehicleTypes: [], contactName: 'A', phone: '+40 712 345 678', bidMode: 'contact', ...o });

describe('tip vehicul multiplu', () => {
  it('lista vine din vehicleTypes; anunțurile vechi / din feed au doar vehicleType', () => {
    expect(vehicleTypesOf({ vehicleTypes: ['prelata', 'duba'], vehicleType: 'prelata' })).toEqual(['prelata', 'duba']);
    expect(vehicleTypesOf({ vehicleType: 'frigorific' })).toEqual(['frigorific']);
    expect(vehicleTypesOf({ vehicleTypes: [], vehicleType: 'duba' })).toEqual(['duba']);
    expect(vehicleTypesOf({ vehicleType: '' })).toEqual([]);
    expect(vehicleTypesOf(null)).toEqual([]);
  });
  it('elimină duplicatele și valorile necunoscute', () => {
    expect(vehicleTypesOf({ vehicleTypes: ['duba', 'duba', 'nava', 'prelata'] })).toEqual(['duba', 'prelata']);
  });
  it('etichete: toate tipurile separate cu „ · ”, „nespecificat” fără tip', () => {
    expect(vehicleLabels({ vehicleTypes: ['prelata', 'duba'] })).toBe('Prelată · Box / Dubă');
    expect(vehicleLabels({ vehicleType: 'autoutilitara' })).toBe('Autoutilitară 3.5t');
    expect(vehicleLabels({})).toBe('nespecificat');
  });
  it('filtrarea după tip găsește anunțul dacă ORICARE dintre tipuri se potrivește (nu doar primul)', () => {
    const l = { vehicleType: 'prelata', vehicleTypes: ['prelata', 'duba'] };
    expect(hasVehicleType(l, 'duba')).toBe(true);
    expect(hasVehicleType(l, 'prelata')).toBe(true);
    expect(hasVehicleType(l, 'frigorific')).toBe(false);
    expect(hasVehicleType({ vehicleType: 'duba' }, 'duba')).toBe(true);   // compatibilitate: anunț cu un singur tip
  });
  it('comutarea păstrează ordinea alegerii, vehicleType = primul', () => {
    let v = { vehicleType: '', vehicleTypes: [] };
    v = { ...v, ...toggleVehicleType(v, 'duba') };
    v = { ...v, ...toggleVehicleType(v, 'prelata') };
    expect(v).toEqual({ vehicleType: 'duba', vehicleTypes: ['duba', 'prelata'] });
    v = { ...v, ...toggleVehicleType(v, 'duba') };
    expect(v).toEqual({ vehicleType: 'prelata', vehicleTypes: ['prelata'] });
    v = { ...v, ...toggleVehicleType(v, 'prelata') };
    expect(v).toEqual({ vehicleType: '', vehicleTypes: [] });
  });
  it('validare: cel puțin un tip; vehicleType vechi singur rămâne valid', () => {
    expect(validate('load', load({})).vehicleType).toMatch(/cel puțin un tip/);
    expect(validate('load', load({ vehicleTypes: ['duba', 'prelata'] })).vehicleType).toBeUndefined();
    expect(validate('load', load({ vehicleType: 'prelata' })).vehicleType).toBeUndefined();
    const t = { ...EMPTY_TRUCK, locCity: 'Arad', availDate: '2027-01-01', capacity: '24', contactName: 'A', phone: '+40 712 345 678' };
    expect(validate('truck', t).vehicleType).toBeDefined();
    expect(validate('truck', { ...t, vehicleTypes: ['prelata', 'duba'] }).vehicleType).toBeUndefined();
  });
  it('normalizeFields: lista curată + vehicleType = primul, și pentru formulare vechi', () => {
    const n = normalizeFields('load', load({ vehicleTypes: ['duba', 'prelata', 'duba'], vehicleType: 'prelata' }));
    expect(n.vehicleTypes).toEqual(['duba', 'prelata']);
    expect(n.vehicleType).toBe('duba');
    const old = normalizeFields('load', load({ vehicleType: 'frigorific' }));
    expect(old.vehicleTypes).toEqual(['frigorific']);
    expect(old.vehicleType).toBe('frigorific');
  });
  it('grupaj: camionul se potrivește dacă are cel puțin un tip în comun cu încărcarea', () => {
    const gl = { kind: 'load', loadType: 'grupaj', fromCountry: 'RO', toCountry: 'RO', pallets: 2, vehicleTypes: ['prelata', 'duba'] };
    const t = (o) => ({ kind: 'truck', id: 1, locCountry: 'RO', destCountry: '', ...o });
    expect(groupageTruckMatches(gl, [t({ vehicleTypes: ['duba', 'frigorific'] })])).toHaveLength(1);
    expect(groupageTruckMatches(gl, [t({ vehicleType: 'prelata' })])).toHaveLength(1);
    expect(groupageTruckMatches(gl, [t({ vehicleTypes: ['frigorific'] })])).toHaveLength(0);
  });
});

describe('coduri poștale', () => {
  it('normalizare: spații, litere mari', () => {
    expect(normalizePostalCode('  sw1a   1aa ')).toBe('SW1A 1AA');
    expect(normalizePostalCode('1011 ab')).toBe('1011 AB');
    expect(normalizePostalCode(null)).toBe('');
  });
  it('acceptă formatele RO / DE / NL / UK / PT și gol (opțional)', () => {
    for (const ok of ['', '   ', '405400', '41844', 'SW1A 1AA', '1011 AB', '2000-123', 'sw1a 1aa']) expect(isValidPostalCode(ok), ok).toBe(true);
  });
  it('respinge prea scurt, prea lung (>16) și caractere nepermise', () => {
    for (const bad of ['12', '12345678901234567', '<script>', '12;34', '-1234', '1234-']) expect(isValidPostalCode(bad), bad).toBe(false);
  });
  it('format unic „Oraș (cod)”; fără cod doar orașul', () => {
    expect(placeLabel('Cluj-Napoca', '400001')).toBe('Cluj-Napoca (400001)');
    expect(placeLabel('Wegberg', ' 41844 ')).toBe('Wegberg (41844)');
    expect(placeLabel('Cluj-Napoca', '')).toBe('Cluj-Napoca');
    expect(placeLabel('Cluj-Napoca')).toBe('Cluj-Napoca');
  });
  it('validate: cod poștal invalid dă eroare pe câmp, gol/valid trece (încărcare și camion)', () => {
    const base = load({ vehicleTypes: ['prelata'] });
    expect(validate('load', { ...base, fromPostalCode: '405400', toPostalCode: '41844' })).toEqual({});
    expect(validate('load', { ...base, fromPostalCode: '1' }).fromPostalCode).toMatch(/Cod poștal invalid/);
    expect(validate('load', { ...base, toPostalCode: 'x'.repeat(17) }).toPostalCode).toMatch(/Cod poștal invalid/);
    const t = { ...EMPTY_TRUCK, locCity: 'Arad', availDate: '2027-01-01', capacity: '24', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678' };
    expect(validate('truck', { ...t, locPostalCode: '310000', destPostalCode: 'SW1A 1AA' })).toEqual({});
    expect(validate('truck', { ...t, destPostalCode: '<b>' }).destPostalCode).toBeDefined();
  });
  it('normalizeFields curăță codurile poștale', () => {
    const n = normalizeFields('load', load({ vehicleTypes: ['prelata'], fromPostalCode: ' 405400 ', toPostalCode: '1011  ab' }));
    expect(n.fromPostalCode).toBe('405400');
    expect(n.toPostalCode).toBe('1011 AB');
    const t = normalizeFields('truck', { ...EMPTY_TRUCK, vehicleType: 'duba', locPostalCode: 'sw1a 1aa' });
    expect(t.locPostalCode).toBe('SW1A 1AA');
    expect(t.vehicleTypes).toEqual(['duba']);
  });
  it('compatibilitate: formularele / anunțurile fără câmpurile noi rămân valide', () => {
    const old = { ...EMPTY_LOAD, fromCity: 'Cluj', toCity: 'Viena', toCountry: 'AT', loadDate: '2027-01-10', weight: '10', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678', bidMode: 'contact' };
    delete old.fromPostalCode; delete old.toPostalCode; delete old.vehicleTypes;
    expect(validate('load', old)).toEqual({});
  });
});
