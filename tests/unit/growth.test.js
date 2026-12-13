import { describe, it, expect } from 'vitest';
import { feedQuality } from '../../src/parser/quality.js';
import { parseFacebookPost } from '../../src/parser/facebookParser.js';
import { classifyPost } from '../../src/parser/relevance.js';
import { parseFeed } from '../../src/data/feed.js';
import { routePath, utmFrom, referrerHost, BOT_UA } from '../../src/data/route-path.js';
import { realLoads } from '../../src/components/Landing.jsx';

const route = (t) => { const r = parseFacebookPost(t, { kind: 'load' }).fields; return [r.fromCity || r.fromCountry, r.toCity || r.toCountry]; };

describe('feed Facebook: filtru de calitate', () => {
  const T = 'Caut transport pentru o mașină, detalii în privat.';
  it('elimină „Încărcare ? → Arad” (lipsește plecarea)', () => {
    expect(feedQuality({ type: 'load', text: T, fromCity: '', fromCountry: '', toCity: 'Arad', toCountry: 'RO' })).toEqual({ ok: false, reason: 'lipsește locul de încărcare' });
  });
  it('elimină destinația lipsă, aceeași localitate și „țară → oraș din aceeași țară”', () => {
    expect(feedQuality({ type: 'load', text: T, fromCity: 'Cluj-Napoca', fromCountry: 'RO' }).ok).toBe(false);
    expect(feedQuality({ type: 'load', text: T, fromCity: 'Arad', fromCountry: 'RO', toCity: 'Arad', toCountry: 'RO' }).ok).toBe(false);
    expect(feedQuality({ type: 'load', text: T, fromCountry: 'RO', toCity: 'Arad', toCountry: 'RO' }).ok).toBe(false);
    expect(feedQuality({ type: 'load', text: T, fromCountry: 'DE', toCountry: 'DE' }).ok).toBe(false);
  });
  it('păstrează rutele clare (oraș/țară la ambele capete)', () => {
    expect(feedQuality({ type: 'load', text: T, fromCity: 'Brașov', fromCountry: 'RO', toCity: 'Constanța', toCountry: 'RO' }).ok).toBe(true);
    expect(feedQuality({ type: 'load', text: T, fromCountry: 'PL', toCity: 'Brașov', toCountry: 'RO' }).ok).toBe(true);
    expect(feedQuality({ type: 'truck', text: T, locCity: 'Cluj-Napoca', locCountry: 'RO' }).ok).toBe(true);
    expect(feedQuality({ type: 'truck', text: T }).ok).toBe(false);
  });
  it('feed-ul afișat în site ascunde intrările incomplete', () => {
    const list = parseFeed([
      { id: 'fb-a', type: 'load', text: T, toCity: 'Arad', toCountry: 'RO' },
      { id: 'fb-b', type: 'load', text: T, fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Arad', toCountry: 'RO' },
    ]);
    expect(list.map((l) => l.id)).toEqual(['fb-b']);
  });
});

describe('parser: direcția rutei', () => {
  it('țara scrisă înaintea orașului e plecarea', () => {
    expect(route('Salutare ! Caut transport platformă din Polonia - Brașov')).toEqual(['PL', 'Brașov']);
    expect(route('Medeni Poleani, Bulgaria- Bucuresti un scuter de transportat')).toEqual(['BG', 'București']);
  });
  it('doar țări: prima e plecarea, a doua destinația', () => {
    expect(route('CAUT TRANSPORT DUBA CU PRELATA SI REMORCA,,,ELVEȚIA/ROMÂNIA,,SAPTAMANAL')).toEqual(['CH', 'RO']);
  });
  it('marcajele explicite rămân valabile', () => {
    expect(route('Am de dus un Bmw X6 din Bucuresti in Germania in Berlin')).toEqual(['București', 'Berlin']);
    expect(route('Caut platformă pentru buldozer 15t de la Târgu Neamț la Braila')).toEqual(['Târgu Neamț', 'Brăila']);
  });
  it('anunțurile cu locuri pentru persoane nu sunt marfă', () => {
    expect(classifyPost('Germania – România. Plecare pe 16 decembrie. Mașină cu trailer dublu. 2 locuri libere pentru persoane').relevant).toBe(false);
  });
});

describe('măsurare trafic: căi curate și surse', () => {
  it('rutele cu # devin căi; identificatorii devin :id', () => {
    expect(routePath('')).toBe('/');
    expect(routePath('#/')).toBe('/');
    expect(routePath('#/incarcaturi')).toBe('/incarcaturi');
    expect(routePath('#/incarcare/3f2a9c1e-1111-2222-3333-444455556666')).toBe('/incarcare/:id');
    expect(routePath('#/firma/abc?x=1')).toBe('/firma/:id');
    expect(routePath('#/<script>')).toBe('/necunoscut');
  });
  it('UTM: doar valori simple, litere mici', () => {
    expect(utmFrom('?utm_source=Email&utm_campaign=expeditori-cluj')).toEqual({ source: 'email', campaign: 'expeditori-cluj' });
    expect(utmFrom('?utm_source=<b>')).toEqual({ source: '', campaign: '' });
  });
  it('referrer: doar domeniul, fără propriul site', () => {
    expect(referrerHost('https://mail.google.com/mail/u/0/#inbox/abc', 'cargobursa.ro')).toBe('mail.google.com');
    expect(referrerHost('https://cargobursa.ro/#/panou', 'cargobursa.ro')).toBe('');
    expect(referrerHost('', 'cargobursa.ro')).toBe('');
  });
  it('roboții nu sunt numărați', () => {
    expect(BOT_UA.test('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(BOT_UA.test('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe(false);
  });
});

describe('prima pagină: doar curse reale', () => {
  it('fără anunțuri demonstrative, închise sau incomplete', () => {
    const base = { kind: 'load', status: 'activ', fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT', createdAt: 1 };
    const out = realLoads([
      { ...base, id: 'real' }, { ...base, id: 'demo', demo: true }, { ...base, id: 'closed', status: 'atribuit' },
      { ...base, id: 'nofrom', fromCity: '', fromCountry: '' }, { ...base, id: 'truck', kind: 'truck' },
    ]);
    expect(out.map((l) => l.id)).toEqual(['real']);
  });
});
