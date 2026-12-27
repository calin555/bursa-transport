import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { asphaltTonnes, missing, MODES_BY, offerTotals, travelMinutes, orderSteps, paymentAllowed, qtyText, sortOffers, toTonnes, tripsFor } from '../../src/agregate/logic.js';
import { COUNTIES, PLACES, countyOf, findPlace, kmBetween } from '../../src/agregate/geo.js';
import { MATERIALS } from '../../src/agregate/materials.js';
import { findSeoPage, renderSeoHtml, seoBlocks, seoPages, staticBody } from '../../src/agregate/seo.js';
import { BRAND } from '../../src/agregate/site.js';

describe('agregate: prețuri și cantități', () => {
  it('calculează totalul ca serverul (TVA exclus / inclus / neplătitor)', () => {
    const f = { material_unit_ron: '40', qty: '20', transport_rate_ron: '300', transport_units: '1' };
    expect(offerTotals({ ...f, vat_mode: 'exclus' }, 21)).toEqual({ material: 800, transport: 300, net: 1100, vat: 231, total: 1331 });
    expect(offerTotals({ ...f, vat_mode: 'inclus' }, 21).total).toBe(1100);
    expect(offerTotals({ material_unit_ron: '42,5', qty: '21,4', vat_mode: 'neplatitor' }, 21).total).toBe(909.5);
  });
  it('numeralul românesc: „de” de la 20 în sus', () => {
    expect(qtyText(1, 't')).toBe('1 tonă'); expect(qtyText(19, 't')).toBe('19 tone'); expect(qtyText(20, 't')).toBe('20 de tone');
    expect(qtyText(105, 'm3')).toBe('105 metri cubi'); expect(qtyText(120, 'curse')).toBe('120 de curse'); expect(qtyText(2.5, 't')).toBe('2,5 tone');
  });
  it('tone și curse', () => {
    expect(toTonnes('10', 't', 'nisip')).toBe(10); expect(toTonnes('10', 'curse', 'nisip')).toBe(null);
    expect(toTonnes('10', 'm3', 'balast')).toBe(18.5); expect(tripsFor(40, 20)).toBe(2); expect(tripsFor(41, 20)).toBe(3);
  });
  it('ordonează ofertele; cele expirate rămân la final', () => {
    const o = (id, total_ron, distance_km, delivery_date, avg, extra) => ({ id, total_ron, distance_km, delivery_date, status: 'activa', provider: { rating: { avg } }, ...extra });
    const l = [o('a', 900, 50, '2027-01-05', 4), o('b', 1000, 5, '2027-01-02', 5), o('c', 100, 1, '2027-01-01', 5, { expired: true })];
    expect(sortOffers(l, 'total').map((x) => x.id)).toEqual(['a', 'b', 'c']); expect(sortOffers(l, 'distanta')[0].id).toBe('b');
    expect(sortOffers(l, 'termen')[0].id).toBe('b'); expect(sortOffers(l, 'calificativ')[0].id).toBe('b');
  });
  it('metode de plată: plafon de numerar și plata la termen', () => {
    const cash = { max_pf: 10000, max_pj: 5000 };
    expect(paymentAllowed(cash, 'pf', 9000)).toBe(null); expect(paymentAllowed(cash, 'pj', 9000)).toMatch(/plafon/);
    expect(paymentAllowed({ only_companies: true }, 'pf', 1)).toMatch(/firme/);
  });
  it('pașii comenzii: fără transport la „doar material”; disputa păstrează stadiul', () => {
    expect(orderSteps('incarcare', 'ridicare').map((s) => s.label)).not.toContain('În transport');
    expect(orderSteps('in_disputa', 'livrare', 'livrat').find((s) => s.now).label).toBe('Livrat');
    expect(orderSteps('in_executie', 'lucrare').map((s) => s.label)).toEqual(['Cerere publicată', 'Oferte primite', 'Ofertă acceptată', 'Comandă confirmată', 'În execuție', 'Executat', 'Finalizat']);
  });
  it('ofertă pe componente: totalul include doar ce e bifat, plus staționarea', () => {
    const f = { covers: ['material', 'transport'], material_unit_ron: '480', qty: '24', transport_rate_ron: '40', transport_units: '24', standby_ron: '100', pump_ron: '999', vat_mode: 'exclus' };
    expect(offerTotals(f, 21).total).toBe(15221.8); expect(offerTotals({ ...f, covers: ['pompare'] }, 21).net).toBe(999);
    expect(offerTotals({ ...f, lump: true, lump_ron: '60000' }, 21).total).toBe(72600); expect(missing(['material', 'transport', 'pompare'], f.covers)).toEqual(['pompare']);
  });
  it('asfalt: tone din suprafață, grosime și densitate; timp estimat ca pe server', () => {
    expect(asphaltTonnes('500', '5', '2,35')).toBe(58.8); expect(asphaltTonnes('', '5', '2.35')).toBe(null);
    expect(travelMinutes(20, { road_factor: 1.35, truck_speed_kmh: 45 })).toBe(36); expect(travelMinutes(0)).toBe(5);
    expect(MODES_BY.asfalt.map(([k]) => k)).toEqual(['material_transport', 'material', 'executie']);
  });
});

describe('agregate: geografie și pagini locale', () => {
  it('42 de județe; localitățile sunt lângă reședința județului lor', () => {
    expect(COUNTIES.length).toBe(42);
    for (const p of PLACES) expect(kmBetween(countyOf(p.county), p), p.name).toBeLessThan(110);
    expect(findPlace('huedin', 'CJ').name).toBe('Huedin'); expect(findPlace('Huedin', 'TM')).toBe(null);
  });
  it('adrese unice, linkuri interne valide, titluri diferite', () => {
    const pages = seoPages(), set = new Set(pages.map((p) => p.path));
    expect(set.size).toBe(pages.length); expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    for (const p of pages) for (const b of seoBlocks(p)) for (const [, href] of b.links || []) expect(set.has(href), `${p.path} → ${href}`).toBe(true);
    for (const path of ['nisip/cluj', 'balast/huedin', 'pietris/bucuresti', 'transport-basculanta', 'piatra-sparta', 'agregate-de-constructii-cu-transport', 'beton/cluj', 'asfalt-la-cald', 'asfaltare', 'pompe-de-beton']) expect(findSeoPage(path), path).toBeTruthy();
  });
  it('HTML-ul static are titlu, canonical și conținut propriu', () => {
    const tpl = readFileSync(new URL('../../agregate/index.html', import.meta.url), 'utf8'), pg = findSeoPage('balast/huedin/');
    const html = renderSeoHtml(tpl, pg, 'https://cargobursa.ro/agregate/').replace('<!--agg-static-->', () => staticBody(pg, '/agregate/'));
    expect(html).toContain(`<title>Balast cu livrare Huedin | ${BRAND}</title>`); expect(html).toContain('rel="canonical" href="https://cargobursa.ro/agregate/balast/huedin/"');
    expect(html).toContain('<h1>Balast cu livrare în Huedin</h1>'); expect(html).toContain('BreadcrumbList');
  });
  it('fiecare material are ilustrație', () => { for (const m of MATERIALS) expect(readFileSync(new URL(`../../public/agregate/mat/${m.slug}.webp`, import.meta.url)).length).toBeGreaterThan(5000); });
});

describe('agregate: izolare de platformă', () => {
  it('aplicația principală nu conține niciun link către /agregate', () => {
    for (const f of ['src/App.jsx', 'src/components/Landing.jsx', 'src/components/Dashboard.jsx', 'index.html']) expect(readFileSync(new URL('../../' + f, import.meta.url), 'utf8')).not.toMatch(/agregate/i);
  });
});
