import { describe, expect, it } from 'vitest';
import { canBidOnLoad, canPublish, capabilities, companyTypeLabel, isLoadOwner, typeCanBid } from '../../src/data/permissions';

const TYPES = ['carrier', 'shipper', 'both', 'forwarder'];
const sess = (over = {}) => ({ loggedIn: true, companyId: 'c1', blocked: false, canBid: false, ...over });

describe('publicare: orice tip de firmă poate publica ȘI încărcări, ȘI camioane', () => {
  for (const type of TYPES) {
    it(`firmă de tip ${type}: marfă + camion`, () => {
      const caps = capabilities({ companyId: 'c1', type });
      expect(caps.canPublishLoad).toBe(true);
      expect(caps.canPublishTruck).toBe(true);
      expect(canPublish(sess(), 'load')).toBe(true);
      expect(canPublish(sess(), 'truck')).toBe(true);
    });
  }
  it('transportatorul publică marfă și camion', () => {
    const c = capabilities({ companyId: 'c1', type: 'carrier' });
    expect([c.canPublishLoad, c.canPublishTruck]).toEqual([true, true]);
  });
  it('expeditorul publică camion și marfă', () => {
    const c = capabilities({ companyId: 'c1', type: 'shipper' });
    expect([c.canPublishLoad, c.canPublishTruck]).toEqual([true, true]);
  });
  it('administratorul publică marfă, camion și poate licita', () => {
    for (const type of TYPES) {
      const c = capabilities({ companyId: 'c1', type, isAdmin: true });
      expect(c).toEqual({ canPublishLoad: true, canPublishTruck: true, canBid: true });
    }
  });
  it('rămân refuzate: fără cont, fără firmă, firmă blocată', () => {
    expect(canPublish({ loggedIn: false }, 'load')).toBe(false);
    expect(canPublish(sess({ companyId: null }), 'truck')).toBe(false);
    expect(canPublish(sess({ blocked: true }), 'load')).toBe(false);
    expect(canPublish(sess({ blocked: true }), 'truck')).toBe(false);
    expect(capabilities({ companyId: 'c1', type: 'carrier', blocked: true })).toEqual({ canPublishLoad: false, canPublishTruck: false, canBid: false });
    expect(capabilities({ type: 'carrier', isAdmin: true }).canPublishLoad).toBe(false);
    expect(canPublish(sess(), 'altceva')).toBe(false);
  });
});

describe('licitare: garda „propria încărcare" rămâne', () => {
  it('doar transportatorii, casele de expediții și administratorii pot licita', () => {
    expect(typeCanBid('carrier')).toBe(true);
    expect(typeCanBid('both')).toBe(true);
    expect(typeCanBid('forwarder')).toBe(true);
    expect(typeCanBid('shipper')).toBe(false);
    expect(typeCanBid('shipper', true)).toBe(true);
  });
  it('nimeni nu poate licita la propria încărcare (nici administratorul, nici casa de expediții)', () => {
    const own = { shipperId: 'c1' };
    expect(canBidOnLoad(sess({ canBid: true }), own)).toBe(false);
    expect(canBidOnLoad(sess({ canBid: true, isAdmin: true }), own)).toBe(false);
    expect(canBidOnLoad(sess({ canBid: true }), { shipperId: 'c2' })).toBe(true);
    expect(canBidOnLoad(sess({ canBid: false }), { shipperId: 'c2' })).toBe(false);
    expect(canBidOnLoad(sess({ canBid: true, companyId: null }), { shipperId: 'c2' })).toBe(false);
  });
  it('proprietarul încărcării e stabilit după firmă, nu după tipul firmei', () => {
    expect(isLoadOwner(sess(), { shipperId: 'c1' })).toBe(true);
    expect(isLoadOwner(sess(), { shipperId: 'c2' })).toBe(false);
    expect(isLoadOwner(sess({ companyId: null }), { shipperId: null })).toBe(false);
  });
});

describe('etichete de tip', () => {
  it('etichetele rămân corecte', () => {
    expect(companyTypeLabel('carrier')).toBe('Transportator');
    expect(companyTypeLabel('shipper')).toBe('Expeditor');
    expect(companyTypeLabel('forwarder')).toBe('Casă de expediții');
    expect(companyTypeLabel('both')).toBe('Casă de expediții');
    expect(companyTypeLabel('carrier', true)).toBe('Admin');
    expect(companyTypeLabel(null)).toBe('');
  });
});

describe('cod sursă: fără restricții pe tipul firmei la publicare', () => {
  it('App.jsx și api-remote.js nu mai blochează publicarea după rol', async () => {
    const { readFileSync } = await import('node:fs');
    const app = readFileSync('src/App.jsx', 'utf8');
    const api = readFileSync('src/data/api-remote.js', 'utf8');
    for (const src of [app, api]) {
      expect(src).not.toMatch(/Doar expeditorii publică/);
      expect(src).not.toMatch(/Doar transportatorii publică/);
    }
    expect(app).toMatch(/Publică marfă/);
    expect(app).toMatch(/Publică camion/);
    expect(app).not.toMatch(/session\.role === 'shipper' \? \[\['add-load'/);
    const createListing = api.slice(api.indexOf('export async function createListing'), api.indexOf('export async function createListings'));
    expect(createListing).not.toMatch(/S\.role/);
  });
});
