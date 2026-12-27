import { describe, expect, it } from 'vitest';
import { earned, isActiveOrder, isCarrierWork, isSupplierWork, pickRole, roleByPath, ROLES, rolesOf } from '../../src/agregate/roles';

describe('rolurile Agregate', () => {
  it('folosește rolurile trimise de server', () => {
    expect(rolesOf({ roles: ['CARRIER', 'BUYER'] })).toEqual(['BUYER', 'CARRIER']);
    expect(rolesOf(null)).toEqual([]);
  });
  it('deduce rolurile din datele contului când serverul nu le trimite', () => {
    expect(rolesOf({ member: { is_client_pf: true }, provider: null })).toEqual(['BUYER']);
    expect(rolesOf({ member: { is_client_pj: true, suspended: true } })).toEqual([]);
    expect(rolesOf({ member: {}, provider: { active: true, is_supplier: true, is_transporter: true, services: [] } })).toEqual(['SUPPLIER', 'CARRIER']);
    expect(rolesOf({ provider: { active: true, is_supplier: false, is_transporter: false, services: ['pompare'] } })).toEqual(['CARRIER']);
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
    expect(isSupplierWork(['material'])).toBe(true);
    expect(isActiveOrder({ status: 'in_transport' })).toBe(true);
    expect(isActiveOrder({ status: 'finalizat' })).toBe(false);
    expect(earned([{ status: 'finalizat', total_ron: 100.1 }, { status: 'livrat', total_ron: '50.2' }, { status: 'anulat', total_ron: 999 }])).toBe(150.3);
  });
});

import { inclText } from '../../src/agregate/components/ProviderSetup';
describe('ce include tariful utilajului', () => {
  it('afișează doar ce e precizat', () => {
    expect(inclText({ operator_included: true, fuel_included: false }, { machine: true })).toBe(', cu operator, fără motorină');
    expect(inclText({ operator_included: true, fuel_included: null }, {})).toBe(', cu șofer');
    expect(inclText({ operator_included: null, fuel_included: null }, { machine: true })).toBe('');
  });
});
