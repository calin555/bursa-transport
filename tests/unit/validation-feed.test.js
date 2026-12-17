import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { validate, normalizeFields, EMPTY_LOAD } from '../../src/validation.js';
import { parseFeed } from '../../src/data/feed.js';
import { parseFacebookPost } from '../../src/parser/facebookParser.js';
import { classifyPost } from '../../src/parser/relevance.js';
import { SAMPLE_FB_TEXTS } from '../../src/parser/samples.js';
import { perKm, compareToMarket } from '../../src/data/market.js';

const load = (o) => ({ ...EMPTY_LOAD, fromCity: 'Cluj', toCity: 'Viena', loadDate: '2027-01-10', weight: '10', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678', ...o });

describe('validare formular încărcare', () => {
  it('termen licitație: minim 2 minute, maxim 60 zile', () => {
    const iso = (ms) => new Date(Date.now() + ms).toISOString();
    expect(validate('load', load({ bidDeadline: iso(30e3) })).bidDeadline).toBeTruthy();
    expect(validate('load', load({ bidDeadline: iso(61 * 86400e3) })).bidDeadline).toBeTruthy();
    expect(validate('load', load({ bidDeadline: iso(3600e3) })).bidDeadline).toBeUndefined();
  });
  it('pas minim 1–1000 EUR', () => {
    const dl = new Date(Date.now() + 3600e3).toISOString();
    expect(validate('load', load({ bidDeadline: dl, minDecrement: '0' })).minDecrement).toBeTruthy();
    expect(validate('load', load({ bidDeadline: dl, minDecrement: '5000' })).minDecrement).toBeTruthy();
    expect(validate('load', load({ bidDeadline: dl, minDecrement: '25' })).minDecrement).toBeUndefined();
  });
  it('normalizează opțiunile licitației', () => {
    const o = normalizeFields('load', load({ bidDeadline: '2027-01-01T10:00', minDecrement: '', auctionVisibility: 'sealed', autoAward: true }));
    expect(o.minDecrement).toBe(10); expect(o.auctionVisibility).toBe('sealed'); expect(o.autoAward).toBe(true);
    expect(normalizeFields('load', load({ auctionVisibility: '<script>' })).auctionVisibility).toBe('public');
  });
  it('telefon obligatoriu și valid', () => {
    expect(validate('load', load({ phone: 'abc' })).phone).toBeTruthy();
  });
});

describe('feed Facebook (public/data/facebook-posts.json)', () => {
  const raw = JSON.parse(fs.readFileSync('public/data/facebook-posts.json', 'utf8'));
  it('fișierul are formatul așteptat de import:fb', () => {
    expect(Array.isArray(raw)).toBe(true);
    for (const e of raw) { expect(e.id).toBeTruthy(); expect(['load', 'truck']).toContain(e.type); expect(e).toHaveProperty('postUrl'); }
  });
  it('se transformă în anunțuri read-only, fără licitație', () => {
    const list = parseFeed(raw);
    // parseFeed deduplică din nou la citire. Dacă fișierul conține duplicate apropiate, ele sunt scoase la citire,
    // deci nu cerem list.length === raw.length (asta a blocat publicarea pe 17.12); cerem ca tot ce e în listă să vină
    // din fișier, fără duplicate, și ca fișierul să fie deja deduplicat (import:fb aplică și deduplicarea site-ului).
    const ids = new Set(raw.map((e) => e && e.id));
    expect(list.length).toBeLessThanOrEqual(raw.length);
    for (const l of list) expect(ids.has(l.id)).toBe(true);
    expect(new Set(list.map((l) => l.id)).size).toBe(list.length);
    const dropped = raw.filter((e) => e && e.id && !list.some((l) => l.id === e.id)).map((e) => e.id);
    expect(dropped, 'intrări din feed eliminate la citire (duplicate sau invalide)').toEqual([]);
    for (const l of list) { expect(l.readOnly).toBe(true); expect(l.bidMode).toBe('contact'); expect(l.source).toBe('facebook'); }
    expect(parseFeed(null)).toEqual([]);
    expect(parseFeed([{ id: 'x', type: 'spam' }])).toEqual([]);
  });
});

describe('parser postări', () => {
  it('extrage ruta, greutatea, vehiculul și telefonul', () => {
    const r = parseFacebookPost('Caut transport Cluj-Napoca - Munchen, 12 tone, prelata, tel 0740123456');
    expect(r.kind).toBe('load');
    expect(r.fields).toMatchObject({ fromCity: 'Cluj-Napoca', toCountry: 'DE', weight: 12, vehicleType: 'prelata', phone: '0740123456' });
  });
  it('toate exemplele sunt clasificate relevante', () => {
    for (const t of SAMPLE_FB_TEXTS) expect(classifyPost(t).relevant).toBe(true);
  });
});

describe('piață', () => {
  it('€/km și comparația cu media', () => {
    expect(perKm(1000, 400)).toBe(2.5);
    expect(perKm(null, 400)).toBe(null);
    expect(compareToMarket(1000, null, null)).toBeFalsy();
  });
});

import { countryOfCity, cityCountryMismatch } from '../../src/data/geo.js';
describe('oraș ↔ țară', () => {
  it('găsește țara după nume sau alias, fără diacritice', () => {
    expect(countryOfCity('Iași')).toBe('RO');
    expect(countryOfCity('iasi')).toBe('RO');
    expect(countryOfCity('Viena')).toBe('AT');
    expect(countryOfCity('Satu Necunoscut')).toBeNull();
  });
  it('semnalează doar orașe cunoscute în țara greșită', () => {
    expect(cityCountryMismatch('Iași', 'GR')).toBe(true);
    expect(cityCountryMismatch('Iași', 'RO')).toBe(false);
    expect(cityCountryMismatch('Satu Necunoscut', 'GR')).toBe(false);
    expect(cityCountryMismatch('Iași', '')).toBe(false);
  });
  it('validarea blochează „Iași, Grecia” la încărcări și camioane', () => {
    expect(validate('load', load({ toCity: 'Iași', toCountry: 'GR' })).toCity).toMatch(/Iași este în România, nu în Grecia/);
    expect(validate('load', load({ toCity: 'Iași', toCountry: 'RO' })).toCity).toBeUndefined();
    expect(validate('load', load({ fromCity: 'Cluj', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT' })).fromCity).toBeUndefined();
    expect(validate('truck', { locCity: 'Iași', locCountry: 'GR', availDate: '2027-01-01', capacity: '20', vehicleType: 'prelata', contactName: 'A', phone: '+40 712 345 678' }).locCity).toMatch(/România/);
  });
});

describe('oraș ↔ țară: lista din baza de date e sincronizată cu cities.js', () => {
  it('fiecare oraș/alias din cities.js are un insert în private.city_countries', async () => {
    const { CITIES } = await import('../../src/parser/cities.js');
    const { norm } = await import('../../src/utils.js');
    const dir = 'supabase/migrations';
    const sql = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
    const missing = [];
    for (const [d, c, ...a] of CITIES) for (const k of [norm(d).replace(/\s+/g, ' '), ...a]) {
      if (!sql.includes(`('${k.replace(/'/g, "''")}', '`)) missing.push(`${k} (${c})`);
    }
    expect(missing, 'adaugă-le într-o migrație nouă: insert into private.city_countries').toEqual([]);
  });
});
