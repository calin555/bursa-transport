// Curse DEMONSTRATIVE afișate DOAR vizitatorilor neautentificați (ca bursa să nu pară goală).
// Nu există în baza de date, nu au firme sau contacte în spate și poartă mereu marcajul „Date demonstrative” (demo: true).
// Datele sunt calculate față de ziua curentă, deci nu expiră. Utilizatorii autentificați nu le văd niciodată.
import { addDays, todayISO } from '../utils';
import { estimateKm } from './geo';

// [plecare, țară, destinație, țară, zile până la încărcare, zile până la închiderea licitației, greutate t, vehicul, marfă, paleți, buget €]
const ROUTES = [
  ['Cluj-Napoca', 'RO', 'Milano', 'IT', 2, 1, 22, 'prelata', 'Mobilier ambalat pe paleți', 26, 1900],
  ['București', 'RO', 'München', 'DE', 3, 2, 18, 'prelata', 'Piese auto pe paleți', 24, 2100],
  ['Timișoara', 'RO', 'Viena', 'AT', 2, 1, 12, 'prelata', 'Produse din lemn', 18, 650],
  ['Brașov', 'RO', 'Varșovia', 'PL', 4, 2, 20, 'prelata', 'Materiale de construcții', 30, 1700],
  ['Sebeș', 'RO', 'Stuttgart', 'DE', 3, 2, 23, 'prelata', 'Plăci PAL / MDF', 0, 2200],
  ['Oradea', 'RO', 'Budapesta', 'HU', 2, 1, 8, 'duba', 'Produse din plastic', 12, 420],
  ['Sibiu', 'RO', 'București', 'RO', 2, 1, 10, 'frigorific', 'Produse alimentare refrigerate', 16, 550],
  ['Dej', 'RO', 'Iași', 'RO', 3, 2, 14, 'prelata', 'Hârtie și produse din hârtie', 22, 700],
];

export const DEMO_ID_PREFIX = 'demo-vizitator-';
export const isVisitorDemo = (l) => !!l && typeof l.id === 'string' && l.id.startsWith(DEMO_ID_PREFIX);

export function visitorDemoLoads(today = todayISO()) {
  const base = new Date(today + 'T12:00:00');
  return ROUTES.map(([fromCity, fromCountry, toCity, toCountry, loadIn, closeIn, weight, vehicleType, cargo, pallets, price], i) => {
    const loadDate = addDays(loadIn, base);
    return {
      id: DEMO_ID_PREFIX + (i + 1), kind: 'load', demo: true, visitorDemo: true, readOnly: true,
      fromCity, fromCountry, toCity, toCountry, loadDate, unloadDate: '',
      weight, volume: '', pallets: pallets || '', vehicleType, distanceKm: estimateKm(fromCity, toCity),
      price, bidMode: 'licitatie', bidDeadline: addDays(closeIn, base) + 'T18:00:00',
      notes: cargo, status: 'activ', source: 'platforma', bidCount: 0, bestBid: null,
      shipperId: null, carrierId: null, ownerId: null, contactName: '', phone: '', myBid: null,
      loadType: 'complet', ldm: '', paymentTerms: '', createdAt: Date.parse(today + 'T08:00:00') - i * 36e5,
      shipperAnonymous: false, shipperVerified: false,
    };
  });
}

// Lista de anunțuri pentru afișare (anunțurile reale întâi, demonstrativele la final, marcate „D”):
//  - autentificat: anunțurile reale + cursele demonstrative publicate de admin pe server (is_demo);
//  - neautentificat: la fel, plus cursele demonstrative generate local pentru vizitatori.
export function withVisitorDemo(items, session, demos = null) {
  const list = items || [];
  const real = list.filter((l) => !l.demo);
  const serverDemo = list.filter((l) => l.demo);
  if (session?.loggedIn) return [...real, ...serverDemo];
  return [...real, ...serverDemo, ...(demos || visitorDemoLoads())];
}

// Sortare stabilă: după sortarea aleasă, demonstrativele rămân la final.
export const demoLast = (list) => [...list.filter((l) => !l.demo), ...list.filter((l) => l.demo)];
