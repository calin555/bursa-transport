import { describe, it, expect, beforeEach } from 'vitest';
import { computeOffset, syncClock, serverNow, setOffset, getOffset } from '../../src/data/clock.js';
import { biddingOpen, canBookNow, maxAllowedBid } from '../../src/data/rules.js';

describe('ceas sincronizat cu serverul', () => {
  beforeEach(() => setOffset(0));
  it('offset = ora server − mijlocul cererii', () => {
    expect(computeOffset('2026-12-05T10:00:10.000Z', Date.parse('2026-12-05T10:00:00.000Z'), Date.parse('2026-12-05T10:00:00.200Z'))).toBe(9900);
  });
  it('ignoră răspunsuri invalide', () => {
    expect(computeOffset('nu-e-dată', 0, 10)).toBe(0);
    expect(computeOffset('2026-12-05T10:00:00Z', 10, 5)).toBe(0);
  });
  it('syncClock alege proba cu latența cea mai mică și aplică offsetul', async () => {
    const skew = 120000; // dispozitivul e cu 2 minute în urmă
    let i = 0;
    const r = await syncClock(async () => { i++; await new Promise((res) => setTimeout(res, i === 2 ? 1 : 30)); return new Date(Date.now() + skew).toISOString(); }, 3);
    expect(r).toBeTruthy();
    expect(Math.abs(getOffset() - skew)).toBeLessThan(60);
    expect(Math.abs(serverNow() - (Date.now() + skew))).toBeLessThan(60);
  });
  it('erori de rețea → offset neschimbat', async () => {
    setOffset(500);
    await syncClock(async () => { throw new Error('offline'); }, 2);
    expect(getOffset()).toBe(500);
  });
});

describe('reguli licitație (afișare)', () => {
  const base = { status: 'activ', bidMode: 'licitatie', bidDeadline: '2026-12-05T12:00:00Z' };
  it('deschisă/închisă după ora serverului, nu a dispozitivului', () => {
    expect(biddingOpen(base, Date.parse('2026-12-05T11:59:59Z'))).toBe(true);
    expect(biddingOpen(base, Date.parse('2026-12-05T12:00:00Z'))).toBe(false);
    expect(biddingOpen({ ...base, status: 'atribuit' }, 0)).toBe(false);
    expect(biddingOpen({ ...base, bidMode: 'contact' }, 0)).toBe(false);
  });
  it('Rezervă acum doar cu preț fix > 0', () => {
    expect(canBookNow({ status: 'activ', bidMode: 'licitatie_fix', bookNowPrice: 900 })).toBe(true);
    expect(canBookNow({ status: 'activ', bidMode: 'licitatie', bookNowPrice: 900 })).toBe(false);
    expect(canBookNow({ status: 'atribuit', bidMode: 'fix', bookNowPrice: 900 })).toBe(false);
  });
  it('pragul următoarei oferte = cea mai bună − pas; ascuns la licitația confidențială', () => {
    expect(maxAllowedBid({ bestBid: 1000, minDecrement: 25 })).toBe(975);
    expect(maxAllowedBid({ bestBid: 1000 })).toBe(990);
    expect(maxAllowedBid({ bestBid: 1000, auctionVisibility: 'sealed' })).toBe(null);
    expect(maxAllowedBid({ bestBid: null })).toBe(null);
  });
});

import { listedAuction } from '../../src/data/rules.js';
import { validate as validateLoad, EMPTY_LOAD as EMPTY } from '../../src/validation.js';
describe('licitații numărate în meniu = licitații din listă', () => {
  const now = Date.parse('2026-12-07T08:00:00Z');
  const a = (o) => ({ kind: 'load', status: 'activ', bidMode: 'licitatie', bidDeadline: '2026-12-07T19:00:00Z', loadDate: '2099-01-01', ...o });
  it('licitația cu data încărcării trecută nu se numără', () => {
    expect(listedAuction(a(), now)).toBe(true);
    expect(listedAuction(a({ loadDate: '2000-01-01' }), now)).toBe(false);
    expect(listedAuction(a({ bidDeadline: '2026-12-07T07:00:00Z' }), now)).toBe(false);
  });
  it('termenul licitației nu poate depăși ziua încărcării', () => {
    const iso = (d) => d.toISOString().slice(0, 16);
    const in3 = new Date(Date.now() + 3 * 86400e3), in5 = new Date(Date.now() + 5 * 86400e3);
    const day = (d) => d.toISOString().slice(0, 10);
    const base = { ...EMPTY, fromCity: 'Cluj', toCity: 'Viena', toCountry: 'AT', weight: '10', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678', bidMode: 'licitatie' };
    expect(validateLoad('load', { ...base, loadDate: day(in3), bidDeadline: iso(in5) }).bidDeadline).toMatch(/ziua încărcării/);
    expect(validateLoad('load', { ...base, loadDate: day(in5), bidDeadline: iso(in3) }).bidDeadline).toBeUndefined();
  });
});

import { shipperAnonymousToCarriers } from '../../src/data/rules.js';
describe('expeditor anonim până la atribuire', () => {
  const l = (o) => ({ kind: 'load', source: 'platforma', bidMode: 'licitatie', carrierId: null, ...o });
  it('licitațiile și „Rezervă acum” sunt anonime până la atribuire', () => {
    expect(shipperAnonymousToCarriers(l())).toBe(true);
    expect(shipperAnonymousToCarriers(l({ bidMode: 'fix' }))).toBe(true);
    expect(shipperAnonymousToCarriers(l({ carrierId: 'c1' }))).toBe(false);
  });
  it('„doar contact” și Facebook nu sunt anonime', () => {
    expect(shipperAnonymousToCarriers(l({ bidMode: 'contact' }))).toBe(false);
    expect(shipperAnonymousToCarriers(l({ source: 'facebook' }))).toBe(false);
    expect(shipperAnonymousToCarriers({ kind: 'truck' })).toBe(false);
  });
});
