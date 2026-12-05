import { addDays } from '../utils';
import { estimateKm } from './geo';
import { marketRatePerKm, roundTo } from './market';

// Date DEMO: toate anunțurile de aici sunt fictive (contacte inventate), generate relativ la data de azi.
const D = (n) => addDays(n);

const load = (i, o) => ({
  id: `demo-l${i}`, kind: 'load', demo: true, ownerId: 'demo', createdAt: Date.now() - i * 3600e3 * 5,
  price: null, volume: '', pallets: '', notes: '', ...o,
});
const truck = (i, o) => ({
  id: `demo-t${i}`, kind: 'truck', demo: true, ownerId: 'demo', createdAt: Date.now() - i * 3600e3 * 7,
  destCity: '', destCountry: '', volume: '', pallets: '', notes: '', ...o,
});

function buildBaseListings() {
  const loads = [
    load(1, { fromCity: 'București', fromCountry: 'RO', toCity: 'Budapesta', toCountry: 'HU', loadDate: D(1), unloadDate: D(3), weight: 22, pallets: 33, vehicleType: 'prelata', price: 950, contactName: 'Andrei Popescu', phone: '+40 700 000 101', notes: 'Marfă paletizată, încărcare cu ramplă.' }),
    load(2, { fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Munchen', toCountry: 'DE', loadDate: D(2), unloadDate: D(5), weight: 18, pallets: 26, vehicleType: 'prelata', price: 1350, contactName: 'Mihai Ionescu', phone: '+40 700 000 102', notes: 'Mobilă ambalată. Fără ADR.' }),
    load(3, { fromCity: 'Constanța', fromCountry: 'RO', toCity: 'Sofia', toCountry: 'BG', loadDate: D(1), unloadDate: D(2), weight: 24, vehicleType: 'container', price: 700, contactName: 'Elena Dumitrescu', phone: '+40 700 000 103', notes: 'Container 40 ft din port, necesită șasiu.' }),
    load(4, { fromCity: 'Timișoara', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT', loadDate: D(3), unloadDate: D(4), weight: 12, pallets: 18, vehicleType: 'frigorific', price: 1100, contactName: 'Radu Marin', phone: '+40 700 000 104', notes: 'Produse lactate, temperatură +2/+6°C.' }),
    load(5, { fromCity: 'Iași', fromCountry: 'RO', toCity: 'Varșovia', toCountry: 'PL', loadDate: D(4), unloadDate: D(6), weight: 20, pallets: 30, vehicleType: 'prelata', price: null, contactName: 'Ioana Stan', phone: '+40 700 000 105', notes: 'Preț negociabil. Frecvență săptămânală.' }),
    load(6, { fromCity: 'Brașov', fromCountry: 'RO', toCity: 'Torino', toCountry: 'IT', loadDate: D(5), unloadDate: D(8), weight: 15, pallets: 22, vehicleType: 'duba', price: 1500, contactName: 'Vlad Georgescu', phone: '+40 700 000 106', notes: 'Piese auto, descărcare lateral.' }),
    load(7, { fromCity: 'Oradea', fromCountry: 'RO', toCity: 'Hamburg', toCountry: 'DE', loadDate: D(2), unloadDate: D(5), weight: 23, pallets: 33, vehicleType: 'prelata', price: 1600, contactName: 'Cristina Toma', phone: '+40 700 000 107' }),
    load(8, { fromCity: 'Craiova', fromCountry: 'RO', toCity: 'Atena', toCountry: 'GR', loadDate: D(6), unloadDate: D(9), weight: 10, pallets: 14, vehicleType: 'duba', price: 1250, contactName: 'George Neagu', phone: '+40 700 000 108', notes: 'Electrocasnice.' }),
    load(9, { fromCity: 'Sibiu', fromCountry: 'RO', toCity: 'Lyon', toCountry: 'FR', loadDate: D(7), unloadDate: D(10), weight: 21, pallets: 32, vehicleType: 'prelata', price: 1900, contactName: 'Alina Radu', phone: '+40 700 000 109' }),
    load(10, { fromCity: 'Galați', fromCountry: 'RO', toCity: 'Ploiești', toCountry: 'RO', loadDate: D(1), unloadDate: D(1), weight: 26, vehicleType: 'basculanta', price: 450, contactName: 'Sorin Barbu', phone: '+40 700 000 110', notes: 'Agregate, 2 curse.' }),
    load(11, { fromCity: 'Pitești', fromCountry: 'RO', toCity: 'Praga', toCountry: 'CZ', loadDate: D(3), unloadDate: D(6), weight: 8, pallets: 12, vehicleType: 'autoutilitara', price: 800, contactName: 'Dan Lupu', phone: '+40 700 000 111', notes: 'Colete, livrare la ușă.' }),
    load(12, { fromCity: 'Arad', fromCountry: 'RO', toCity: 'Milano', toCountry: 'IT', loadDate: D(2), unloadDate: D(4), weight: 19, pallets: 28, vehicleType: 'frigorific', price: 1650, contactName: 'Monica Ene', phone: '+40 700 000 112', notes: 'Fructe și legume, +4°C.' }),
    load(13, { fromCity: 'Ploiești', fromCountry: 'RO', toCity: 'Istanbul', toCountry: 'TR', loadDate: D(4), unloadDate: D(7), weight: 24, vehicleType: 'cisterna', price: 1400, contactName: 'Bogdan Preda', phone: '+40 700 000 113', notes: 'Ulei alimentar, cisternă inox.' }),
    load(14, { fromCity: 'Bacău', fromCountry: 'RO', toCity: 'Bratislava', toCountry: 'SK', loadDate: D(5), unloadDate: D(7), weight: 16, pallets: 24, vehicleType: 'prelata', price: null, contactName: 'Paula Matei', phone: '+40 700 000 114' }),
    load(15, { fromCity: 'Suceava', fromCountry: 'RO', toCity: 'Berlin', toCountry: 'DE', loadDate: D(3), unloadDate: D(6), weight: 22, pallets: 33, vehicleType: 'platforma', price: 1700, contactName: 'Florin Cojocaru', phone: '+40 700 000 115', notes: 'Utilaj industrial, 2 axe, prindere cu chingi.' }),
    load(16, { fromCity: 'Deva', fromCountry: 'RO', toCity: 'Szeged', toCountry: 'HU', loadDate: D(1), unloadDate: D(2), weight: 5, pallets: 8, vehicleType: 'autoutilitara', price: 350, contactName: 'Adriana Pop', phone: '+40 700 000 116' }),
    load(17, { fromCity: 'Rotterdam', fromCountry: 'NL', toCity: 'București', toCountry: 'RO', loadDate: D(6), unloadDate: D(10), weight: 20, vehicleType: 'container', price: 1800, contactName: 'Tudor Vasile', phone: '+40 700 000 117', notes: 'Retur din Olanda.' }),
    load(18, { fromCity: 'Madrid', fromCountry: 'ES', toCity: 'Cluj-Napoca', toCountry: 'RO', loadDate: D(8), unloadDate: D(12), weight: 18, pallets: 26, vehicleType: 'frigorific', price: 2400, contactName: 'Camelia Rusu', phone: '+40 700 000 118' }),
    load(19, { fromCity: 'Satu Mare', fromCountry: 'RO', toCity: 'Cracovia', toCountry: 'PL', loadDate: D(4), unloadDate: D(5), weight: 14, pallets: 20, vehicleType: 'duba', price: 750, contactName: 'Lucian Dobre', phone: '+40 700 000 119' }),
    load(20, { fromCity: 'Giurgiu', fromCountry: 'RO', toCity: 'Salonic', toCountry: 'GR', loadDate: D(2), unloadDate: D(4), weight: 22, pallets: 32, vehicleType: 'prelata', price: 900, contactName: 'Nicoleta Sima', phone: '+40 700 000 120', notes: 'Materiale de construcții.' }),
  ];

  const trucks = [
    truck(1, { locCity: 'București', locCountry: 'RO', destCity: 'Germania', destCountry: 'DE', availDate: D(1), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Transport Ardeal SRL', phone: '+40 700 000 201', notes: 'Disponibil imediat, 2 șoferi.' }),
    truck(2, { locCity: 'Cluj-Napoca', locCountry: 'RO', destCity: 'Italia', destCountry: 'IT', availDate: D(2), vehicleType: 'frigorific', capacity: 22, pallets: 33, contactName: 'Marius Cristea', phone: '+40 700 000 202', notes: 'Frigo Thermo King, ATP valabil.' }),
    truck(3, { locCity: 'Timișoara', locCountry: 'RO', destCity: 'Austria', destCountry: 'AT', availDate: D(3), vehicleType: 'duba', capacity: 3, pallets: 8, contactName: 'Dacian Tudor', phone: '+40 700 000 203' }),
    truck(4, { locCity: 'Budapesta', locCountry: 'HU', destCity: 'București', destCountry: 'RO', availDate: D(2), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Szabo Laszlo', phone: '+36 70 000 0204', notes: 'Retur gol spre România.' }),
    truck(5, { locCity: 'Constanța', locCountry: 'RO', destCity: '', destCountry: '', availDate: D(1), vehicleType: 'container', capacity: 28, contactName: 'Port Trans SRL', phone: '+40 700 000 205', notes: 'Șasiu 40 ft, orice destinație în România.' }),
    truck(6, { locCity: 'Iași', locCountry: 'RO', destCity: 'Polonia', destCountry: 'PL', availDate: D(4), vehicleType: 'prelata', capacity: 24, pallets: 33, contactName: 'Ștefan Hanganu', phone: '+40 700 000 206' }),
    truck(7, { locCity: 'Munchen', locCountry: 'DE', destCity: 'România', destCountry: 'RO', availDate: D(3), vehicleType: 'platforma', capacity: 25, contactName: 'Karl Weber', phone: '+49 151 0000 0207', notes: 'Platformă extensibilă, transport agabaritic.' }),
    truck(8, { locCity: 'Brașov', locCountry: 'RO', destCity: 'Franța', destCountry: 'FR', availDate: D(5), vehicleType: 'autoutilitara', capacity: 1.2, pallets: 4, contactName: 'Raluca Dinu', phone: '+40 700 000 208', notes: 'Colete, transport rapid.' }),
    truck(9, { locCity: 'Craiova', locCountry: 'RO', destCity: 'Bulgaria', destCountry: 'BG', availDate: D(2), vehicleType: 'basculanta', capacity: 20, contactName: 'Nelu Constantin', phone: '+40 700 000 209' }),
    truck(10, { locCity: 'Viena', locCountry: 'AT', destCity: 'Timișoara', destCountry: 'RO', availDate: D(4), vehicleType: 'frigorific', capacity: 20, pallets: 33, contactName: 'Anton Gruber', phone: '+43 660 000 0210' }),
    truck(11, { locCity: 'Ploiești', locCountry: 'RO', destCity: 'Turcia', destCountry: 'TR', availDate: D(6), vehicleType: 'cisterna', capacity: 25, contactName: 'Petrol Trans SRL', phone: '+40 700 000 211', notes: 'Cisternă alimentară, spălată.' }),
    truck(12, { locCity: 'Oradea', locCountry: 'RO', destCity: 'Olanda', destCountry: 'NL', availDate: D(7), vehicleType: 'duba', capacity: 12, pallets: 18, contactName: 'Cosmin Bota', phone: '+40 700 000 212' }),
  ];
  return [...loads, ...trucks];
}

// ======================================================================
// MODEL LICITAȚIE (stil american: DAT / Truckstop / uShip) – date DEMO
// ======================================================================
export const ME_SHIPPER = 'c-me-shipper';
export const ME_CARRIER = 'c-me-carrier';

// Firme demo (fictive). Verificări adaptate RO/UE: CUI (ANAF), licență de transport (ARR / licență comunitară),
// asigurare CMR, în locul MC/DOT + asigurare cargo din SUA. daysToPay / creditScore ~ Ansonia/DAT.
export const COMPANIES = [
  { id: ME_SHIPPER, name: 'Firma Mea Logistic SRL', type: 'shipper', city: 'Cluj-Napoca', cui: 'RO40000001', cuiVerified: true, memberSince: '2026-12-01', daysToPay: 21, creditScore: 92, completed: 14, phone: '+40 700 000 501', contactName: 'Calin (expeditor)', me: true },
  { id: 'c-agro', name: 'Agro Prod Banat SRL', type: 'shipper', city: 'Timișoara', cui: 'RO40000002', cuiVerified: true, memberSince: '2023-03-14', daysToPay: 18, creditScore: 95, completed: 212, phone: '+40 700 000 502', contactName: 'Radu Marin' },
  { id: 'c-mobila', name: 'Mobila Ardeal SA', type: 'shipper', city: 'Cluj-Napoca', cui: 'RO40000003', cuiVerified: true, memberSince: '2022-09-02', daysToPay: 34, creditScore: 84, completed: 486, phone: '+40 700 000 503', contactName: 'Mihai Ionescu' },
  { id: 'c-parts', name: 'Auto Parts Argeș SRL', type: 'shipper', city: 'Pitești', cui: 'RO40000004', cuiVerified: true, memberSince: '2024-01-20', daysToPay: 45, creditScore: 71, completed: 98, phone: '+40 700 000 504', contactName: 'Dan Lupu' },
  { id: 'c-lactate', name: 'Lactate Carpați SRL', type: 'shipper', city: 'Brașov', cui: 'RO40000005', cuiVerified: false, memberSince: '2025-11-10', daysToPay: 30, creditScore: null, completed: 7, phone: '+40 700 000 505', contactName: 'Monica Ene' },
  { id: ME_CARRIER, name: 'Firma Mea Trans SRL', type: 'carrier', city: 'Cluj-Napoca', cui: 'RO40000011', cuiVerified: true, license: 'Licență comunitară RO-0000011', licenseVerified: true, cmrInsurance: { amount: 100000, validUntil: '2027-06-30' }, fleet: 4, onTimePct: 96, completed: 31, memberSince: '2026-12-01', phone: '+40 700 000 511', contactName: 'Calin (transportator)', me: true },
  { id: 'c-ardeal', name: 'Trans Ardeal SRL', type: 'carrier', city: 'Sibiu', cui: 'RO40000012', cuiVerified: true, license: 'Licență comunitară RO-0000012', licenseVerified: true, cmrInsurance: { amount: 200000, validUntil: '2027-03-31' }, fleet: 18, onTimePct: 98, completed: 1240, memberSince: '2021-05-11', phone: '+40 700 000 512', contactName: 'Ovidiu Pop' },
  { id: 'c-moldova', name: 'Rapid Cargo Moldova SRL', type: 'carrier', city: 'Iași', cui: 'RO40000013', cuiVerified: true, license: 'Licență comunitară RO-0000013', licenseVerified: true, cmrInsurance: { amount: 150000, validUntil: '2027-01-15' }, fleet: 9, onTimePct: 93, completed: 610, memberSince: '2022-02-08', phone: '+40 700 000 513', contactName: 'Ștefan Hanganu' },
  { id: 'c-frigo', name: 'EuroFrigo Logistics SRL', type: 'carrier', city: 'Arad', cui: 'RO40000014', cuiVerified: true, license: 'Licență comunitară RO-0000014', licenseVerified: true, cmrInsurance: { amount: 250000, validUntil: '2027-09-30' }, fleet: 26, onTimePct: 97, completed: 2030, memberSince: '2020-07-19', phone: '+40 700 000 514', contactName: 'Marius Cristea' },
  { id: 'c-grele', name: 'Platforme Grele SRL', type: 'carrier', city: 'Ploiești', cui: 'RO40000015', cuiVerified: true, license: 'Licență transport ARR 0000015', licenseVerified: true, cmrInsurance: { amount: 300000, validUntil: '2026-12-20' }, fleet: 6, onTimePct: 91, completed: 344, memberSince: '2023-06-01', phone: '+40 700 000 515', contactName: 'Catalin Dulea' },
  { id: 'c-sud', name: 'Sud Express Transport SRL', type: 'carrier', city: 'Craiova', cui: 'RO40000016', cuiVerified: true, license: 'Licență comunitară RO-0000016', licenseVerified: false, cmrInsurance: null, fleet: 3, onTimePct: 88, completed: 57, memberSince: '2025-08-22', phone: '+40 700 000 516', contactName: 'Nelu Constantin' },
  { id: 'c-duba', name: 'Duba Rapidă PFA', type: 'carrier', city: 'Brașov', cui: '40000017', cuiVerified: false, license: null, licenseVerified: false, cmrInsurance: { amount: 50000, validUntil: '2027-02-28' }, fleet: 1, onTimePct: 90, completed: 12, memberSince: '2026-10-03', phone: '+40 700 000 517', contactName: 'Raluca Dinu' },
];
const CARRIERS = COMPANIES.filter((c) => c.type === 'carrier' && !c.me).map((c) => c.id);
const SHIPPERS = COMPANIES.filter((c) => c.type === 'shipper' && !c.me).map((c) => c.id);

// generator pseudo-aleator determinist (aceleași date demo la fiecare reset)
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; };
}

// Istoric curse finalizate (pentru media pe rută) – ~90 de curse demo pe rutele din platformă
export function buildHistory() {
  const r = rng(7);
  const lanes = [
    ['București', 'RO', 'Budapesta', 'HU'], ['Cluj-Napoca', 'RO', 'Munchen', 'DE'], ['Constanța', 'RO', 'Sofia', 'BG'],
    ['Timișoara', 'RO', 'Viena', 'AT'], ['Iași', 'RO', 'Varșovia', 'PL'], ['Brașov', 'RO', 'Torino', 'IT'],
    ['Oradea', 'RO', 'Hamburg', 'DE'], ['Craiova', 'RO', 'Atena', 'GR'], ['Sibiu', 'RO', 'Lyon', 'FR'],
    ['Galați', 'RO', 'Ploiești', 'RO'], ['Pitești', 'RO', 'Praga', 'CZ'], ['Arad', 'RO', 'Milano', 'IT'],
    ['Ploiești', 'RO', 'Istanbul', 'TR'], ['Bacău', 'RO', 'Bratislava', 'SK'], ['Suceava', 'RO', 'Berlin', 'DE'],
    ['Deva', 'RO', 'Szeged', 'HU'], ['Rotterdam', 'NL', 'București', 'RO'], ['Madrid', 'ES', 'Cluj-Napoca', 'RO'],
    ['Satu Mare', 'RO', 'Cracovia', 'PL'], ['Giurgiu', 'RO', 'Salonic', 'GR'], ['Cluj-Napoca', 'RO', 'București', 'RO'],
    ['Timișoara', 'RO', 'Stuttgart', 'DE'], ['Brașov', 'RO', 'Constanța', 'RO'], ['Târgu Neamț', 'RO', 'Brăila', 'RO'],
    ['Barcelona', 'ES', 'Râmnicu Vâlcea', 'RO'], ['Motril', 'ES', 'Sibiu', 'RO'], ['Ploiești', 'RO', 'Roman', 'RO'],
  ];
  const types = ['prelata', 'prelata', 'prelata', 'frigorific', 'duba', 'platforma', 'container', 'autoutilitara'];
  const out = [];
  lanes.forEach(([fc, fC, tc, tC], i) => {
    const km = estimateKm(fc, tc);
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const vehicleType = k === 0 ? (i % 4 === 3 ? 'frigorific' : 'prelata') : types[Math.floor(r() * types.length)];
      const price = roundTo(marketRatePerKm(vehicleType, km) * km * (0.88 + r() * 0.24));
      out.push({ fromCity: fc, fromCountry: fC, toCity: tc, toCountry: tC, vehicleType, distanceKm: km, price, date: addDays(-1 - Math.floor(r() * 28)) });
    }
  });
  return out;
}

const REVIEW_TEXT = {
  carrier: [
    [5, 'Marfă livrată la timp, șofer comunicativ. Recomand.'], [5, 'Foarte profesioniști, documente CMR în regulă.'],
    [4, 'Totul ok, o mică întârziere la încărcare anunțată din timp.'], [5, 'Colaborare excelentă, revenim cu siguranță.'],
    [3, 'Livrare corectă, dar comunicare greoaie pe drum.'], [4, 'Preț corect, camion curat, prelata în stare bună.'],
  ],
  shipper: [
    [5, 'Plată în 15 zile, cum s-a promis. Încărcare rapidă.'], [4, 'Documente pregătite, așteptare scurtă la rampă.'],
    [5, 'Expeditor serios, recomand colaborarea.'], [3, 'Plata a venit după 40 de zile în loc de 30.'],
    [4, 'Comunicare bună, adrese și ferestre orare clare.'], [2, 'Am așteptat 6 ore la încărcare fără compensație.'],
  ],
};

export function buildSeed(uid) {
  const r = rng(42);
  const now = Date.now();
  const H = 3600e3;
  const base = buildBaseListings();
  const loads = base.filter((l) => l.kind === 'load');
  const trucks = base.filter((l) => l.kind === 'truck');
  const bids = [];
  const ratings = [];
  const messages = [];
  let bidSeq = 0;

  // cine postează fiecare încărcare + mod de atribuire
  const plan = {
    1: { shipperId: ME_SHIPPER, mode: 'licitatie_fix', deadlineH: 20, nBids: 4 },
    4: { shipperId: ME_SHIPPER, mode: 'licitatie', deadlineH: -3, nBids: 3 }, // licitație închisă – expeditorul alege
    7: { shipperId: ME_SHIPPER, mode: 'licitatie', status: 'atribuit', winner: 'c-ardeal', nBids: 3 },
    12: { shipperId: ME_SHIPPER, mode: 'licitatie_fix', status: 'livrat', winner: 'c-frigo', nBids: 2 },
    9: { shipperId: 'c-mobila', mode: 'licitatie', status: 'in_tranzit', winner: ME_CARRIER, nBids: 3 },
    2: { shipperId: 'c-mobila', mode: 'licitatie', deadlineH: 30, nBids: 3, myBid: true },
    5: { shipperId: 'c-moldova-ship', mode: 'licitatie', deadlineH: 52, nBids: 2, myBid: true },
    10: { mode: 'fix' }, 16: { mode: 'fix' }, 11: { mode: 'fix' },
    3: { mode: 'licitatie', deadlineH: 6, nBids: 5 }, 6: { mode: 'licitatie_fix', deadlineH: 40, nBids: 1 },
    8: { mode: 'licitatie', deadlineH: 70, nBids: 0 }, 13: { mode: 'licitatie_fix', deadlineH: 26, nBids: 2 },
    14: { mode: 'licitatie', deadlineH: 44, nBids: 3 }, 15: { mode: 'licitatie', deadlineH: 12, nBids: 4 },
    17: { mode: 'licitatie_fix', deadlineH: 90, nBids: 2 }, 18: { mode: 'contact' }, 19: { mode: 'licitatie', deadlineH: 2, nBids: 2 },
    20: { mode: 'licitatie_fix', deadlineH: 33, nBids: 3 },
  };

  loads.forEach((l, idx) => {
    const n = idx + 1;
    const pl = plan[n] || { mode: 'licitatie', deadlineH: 24, nBids: 1 };
    const shipperId = pl.shipperId && pl.shipperId !== 'c-moldova-ship' ? pl.shipperId : SHIPPERS[idx % SHIPPERS.length];
    const km = estimateKm(l.fromCity, l.toCity);
    const market = marketRatePerKm(l.vehicleType, km) * km;
    l.shipperId = shipperId;
    if (shipperId === ME_SHIPPER) { l.ownerId = uid; l.demo = true; }
    l.distanceKm = km;
    l.bidMode = pl.mode;
    l.paymentTerms = [30, 15, 45, 30, 7][idx % 5];
    l.loadWindow = ['08:00–14:00', '07:00–12:00', '10:00–18:00', '06:00–10:00'][idx % 4];
    l.unloadWindow = ['08:00–16:00', 'oricând (24h)', '09:00–15:00'][idx % 3];
    l.price = pl.mode === 'contact' ? l.price : roundTo(market * 1.08); // buget orientativ
    l.bookNowPrice = pl.mode.includes('fix') ? roundTo(market * (1.02 + r() * 0.08)) : null;
    l.bidDeadline = pl.mode.includes('licitatie') && pl.deadlineH != null ? new Date(now + pl.deadlineH * H).toISOString() : (pl.mode.includes('licitatie') ? new Date(now - 30 * H).toISOString() : null);
    l.status = pl.status || 'activ';
    l.statusHistory = [{ status: 'activ', at: new Date(l.createdAt).toISOString() }];
    const pool = CARRIERS.slice().sort(() => r() - 0.5);
    const bidders = pool.slice(0, pl.nBids || 0);
    if (pl.winner && !bidders.includes(pl.winner)) bidders[0] = pl.winner;
    bidders.forEach((carrierId, k) => {
      const price = roundTo(market * (0.9 + r() * 0.2));
      bids.push({ id: `demo-b${++bidSeq}`, loadId: l.id, carrierId, price, note: ['Camion disponibil, pot încărca la data cerută.', 'Preț final, plata la 30 zile.', 'Am retur pe zona asta, încărcare și mai devreme.', ''][k % 4], status: 'activa', counterPrice: null, createdAt: new Date(now - (k + 1) * 2.5 * H).toISOString() });
    });
    if (pl.myBid) {
      bids.push({ id: `demo-b${++bidSeq}`, loadId: l.id, carrierId: ME_CARRIER, price: roundTo(market * 1.0), note: 'Oferta mea demo.', status: n === 2 ? 'contraoferta' : 'activa', counterPrice: n === 2 ? roundTo(market * 0.95) : null, createdAt: new Date(now - H).toISOString() });
    }
    if (pl.winner) {
      const win = bids.find((b) => b.loadId === l.id && b.carrierId === pl.winner);
      bids.filter((b) => b.loadId === l.id).forEach((b) => { b.status = b === win ? 'acceptata' : 'respinsa'; });
      l.carrierId = pl.winner; l.finalPrice = win.price; l.awardedBidId = win.id;
      l.awardedAt = new Date(now - 20 * H).toISOString();
      l.bidDeadline = new Date(now - 22 * H).toISOString();
      l.statusHistory.push({ status: 'atribuit', at: l.awardedAt });
      if (l.status === 'in_tranzit' || l.status === 'livrat') {
        l.loadDate = addDays(-2); l.unloadDate = addDays(l.status === 'livrat' ? -1 : 1);
        l.statusHistory.push({ status: 'in_tranzit', at: new Date(now - 30 * H).toISOString() });
      }
      if (l.status === 'livrat') l.statusHistory.push({ status: 'livrat', at: new Date(now - 6 * H).toISOString() });
    }
  });

  messages.push(
    { id: 'demo-m1', loadId: 'demo-l1', companyId: 'c-ardeal', text: 'Se poate încărca și cu o zi mai devreme?', createdAt: new Date(now - 5 * H).toISOString() },
    { id: 'demo-m2', loadId: 'demo-l1', companyId: ME_SHIPPER, text: 'Da, de la ora 10:00, cu programare.', createdAt: new Date(now - 4.5 * H).toISOString() },
    { id: 'demo-m3', loadId: 'demo-l3', companyId: 'c-grele', text: 'Containerul e 40 HC sau standard?', createdAt: new Date(now - 2 * H).toISOString() },
  );

  // recenzii demo între firme
  for (const c of COMPANIES) {
    const pool = c.type === 'carrier' ? REVIEW_TEXT.carrier : REVIEW_TEXT.shipper;
    const authors = c.type === 'carrier' ? SHIPPERS : CARRIERS;
    const n = c.me ? 3 : 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const [stars, comment] = pool[(k + c.id.length) % pool.length];
      ratings.push({ id: `demo-r${ratings.length + 1}`, companyId: c.id, byCompanyId: authors[k % authors.length], loadId: null, stars, comment, createdAt: new Date(now - (k + 1) * 86400e3 * 3).toISOString() });
    }
  }

  // camioane: aparțin transportatorilor
  trucks.forEach((t, i) => {
    t.carrierId = i === 0 ? ME_CARRIER : CARRIERS[i % CARRIERS.length];
    if (t.carrierId === ME_CARRIER) t.ownerId = uid;
  });

  return { listings: [...loads, ...trucks], bids, ratings, messages };
}
