import { describe, expect, it } from 'vitest';
import { inclText } from '../../src/agregate/materials';
import { earned, isActiveOrder, isCarrierWork, isEquipmentWork, isSupplierWork, NEEDS, pickRole, roleByPath, ROLES, rolesOf } from '../../src/agregate/roles';

describe('rolurile Agregate', () => {
  it('folosește rolurile trimise de server', () => {
    expect(rolesOf({ roles: ['CARRIER', 'BUYER'] })).toEqual(['BUYER', 'CARRIER']);
    expect(rolesOf(null)).toEqual([]);
  });
  it('deduce rolurile din datele contului când serverul nu le trimite', () => {
    expect(rolesOf({ member: { is_client_pf: true }, provider: null })).toEqual(['BUYER']);
    expect(rolesOf({ member: { is_client_pj: true, suspended: true } })).toEqual([]);
    expect(rolesOf({ member: {}, provider: { active: true, is_supplier: true, is_transporter: true, services: [] } })).toEqual(['SUPPLIER', 'CARRIER']);
    expect(rolesOf({ provider: { active: true, is_supplier: false, is_transporter: false, services: ['pompare'] } })).toEqual(['EQUIPMENT']);
    expect(rolesOf({ provider: { active: true, is_transporter: true, services: ['utilaje'] } })).toEqual(['CARRIER', 'EQUIPMENT']);
    expect(rolesOf({ provider: { active: false, is_supplier: true, services: [] } })).toEqual([]);
  });
  it('alege rolul activ: rută, apoi salvat, apoi primul', () => {
    expect(pickRole(['BUYER', 'SUPPLIER'], 'BUYER', 'SUPPLIER')).toBe('SUPPLIER');
    expect(pickRole(['BUYER'], 'BUYER', 'CARRIER')).toBe('BUYER');
    expect(pickRole(['SUPPLIER', 'CARRIER'], 'CARRIER', null)).toBe('CARRIER');
    expect(pickRole(['SUPPLIER'], 'BUYER', null)).toBe('SUPPLIER');
    expect(pickRole([], 'BUYER', 'BUYER')).toBe(null);
  });
  it('rutele panourilor', () => {
    expect(roleByPath('transportator')).toBe('CARRIER');
    expect(roleByPath('x')).toBe(null);
    expect(ROLES.SUPPLIER.items.map((i) => i[1])).toEqual(['Cereri disponibile', 'Oferte trimise', 'Catalog produse', 'Prețuri și stocuri', 'Puncte de lucru', 'Vânzări']);
  });
  it('împarte comenzile pe roluri și adună încasările', () => {
    expect(isCarrierWork(['material', 'transport'])).toBe(true);
    expect(isCarrierWork(['material'])).toBe(false);
    expect(isCarrierWork(['utilaje'])).toBe(false);
    expect(isEquipmentWork(['utilaje'])).toBe(true);
    expect(isEquipmentWork(['material', 'pompare'])).toBe(true);
    expect(NEEDS.CARRIER).toEqual(['transport']);
    expect(roleByPath('utilaje')).toBe('EQUIPMENT');
    expect(isSupplierWork(['material'])).toBe(true);
    expect(isActiveOrder({ status: 'in_transport' })).toBe(true);
    expect(isActiveOrder({ status: 'finalizat' })).toBe(false);
    expect(earned([{ status: 'finalizat', total_ron: 100.1 }, { status: 'livrat', total_ron: '50.2' }, { status: 'anulat', total_ron: 999 }])).toBe(150.3);
  });
});

describe('ce include tariful utilajului', () => {
  it('afișează doar ce e precizat', () => {
    expect(inclText({ operator_included: true, fuel_included: false }, { machine: true })).toBe(', cu operator, fără motorină');
    expect(inclText({ operator_included: true, fuel_included: null }, {})).toBe(', cu șofer');
    expect(inclText({ operator_included: null, fuel_included: null }, { machine: true })).toBe('');
  });
});

import { machineError, machineOut } from '../../src/agregate/machines';
import { machineText, secOf } from '../../src/agregate/materials';
describe('utilaje', () => {
  const f = { kind: 'excavator', label: '', specs: { brand: 'Caterpillar', model: '320', weight_t: '21,5', blade_m: '3', lift_t: '' }, boom_m: '', place: { county: 'CJ', locality: 'Huedin', lat: 46.87, lng: 23.03 },
    radius_km: '30', rate_ron: '220', rate_basis: 'ora', mobilization_ron: '0', operator_included: true, fuel_included: false, available: true, available_from: '2027-01-10', photos: [] };
  it('trimite doar câmpurile tipului ales', () => {
    const o = machineOut(f);
    expect(o.specs).toEqual({ brand: 'Caterpillar', model: '320', weight_t: 21.5 });
    expect(o).toMatchObject({ kind: 'excavator', boom_m: null, radius_km: 30, rate_ron: 220, mobilization_ron: 0, available_from: '', county: 'CJ', lat: 46.87 });
    expect(machineOut({ ...f, kind: 'macara', specs: { lift_t: '40', weight_t: '9' } }).specs).toEqual({ lift_t: 40 });
  });
  it('verifică câmpurile obligatorii ale tipului', () => {
    expect(machineError(f)).toBeNull();
    expect(machineError({ ...f, specs: {} })).toMatch(/Greutate operațională/);
    expect(machineError({ ...f, kind: 'pompa', specs: {} })).toMatch(/Lungime braț/);
    expect(machineError({ ...f, kind: 'pompa', specs: {}, boom_m: '36' })).toBeNull();
    expect(machineError({ ...f, radius_km: '900' })).toMatch(/Raza/);
  });
  it('rezumatul utilajului și secțiunea lucrărilor', () => {
    expect(machineText({ kind: 'excavator', specs: { brand: 'Caterpillar', model: '320', weight_t: 21.5, dig_depth_m: 6.5 } })).toBe('Caterpillar 320, greutate operațională 21,5 t, adâncime de săpare 6,5 m');
    expect(machineText({ kind: 'pompa', boom_m: 36, specs: {} })).toBe('lungime braț 36 m');
    expect(secOf({ section: 'utilaje', service: 'lucrare' })).toBe('lucrari');
    expect(secOf({ section: 'utilaje', service: 'inchiriere' })).toBe('utilaje');
  });
});
