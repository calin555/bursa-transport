import { CITIES } from '../parser/cities.js';
import { norm } from '../utils.js';

// Coordonate aproximative (lat, lon) pentru estimarea distanței rutiere (haversine × factor rutier).
// Cu Supabase/PostGIS sau un API de rutare (OSRM) se poate înlocui cu distanța reală.
const C = {
  'București': [44.43, 26.10], 'Cluj-Napoca': [46.77, 23.59], 'Timișoara': [45.75, 21.23], 'Iași': [47.16, 27.59],
  'Constanța': [44.18, 28.63], 'Brașov': [45.65, 25.61], 'Craiova': [44.32, 23.80], 'Galați': [45.44, 28.05],
  'Ploiești': [44.94, 26.02], 'Oradea': [47.07, 21.92], 'Brăila': [45.27, 27.96], 'Arad': [46.18, 21.31],
  'Pitești': [44.86, 24.87], 'Sibiu': [45.79, 24.15], 'Bacău': [46.57, 26.91], 'Târgu Mureș': [46.54, 24.56],
  'Baia Mare': [47.66, 23.58], 'Buzău': [45.15, 26.82], 'Botoșani': [47.75, 26.67], 'Satu Mare': [47.79, 22.89],
  'Râmnicu Vâlcea': [45.10, 24.37], 'Suceava': [47.65, 26.26], 'Piatra Neamț': [46.93, 26.37],
  'Drobeta-Turnu Severin': [44.63, 22.66], 'Târgu Jiu': [45.04, 23.27], 'Târgoviște': [44.93, 25.46],
  'Focșani': [45.70, 27.18], 'Bistrița': [47.13, 24.50], 'Tulcea': [45.18, 28.80], 'Deva': [45.88, 22.90],
  'Alba Iulia': [46.07, 23.58], 'Zalău': [47.19, 23.06], 'Giurgiu': [43.90, 25.97], 'Roman': [46.92, 26.93],
  'Târgu Secuiesc': [46.00, 26.14], 'Filiași': [44.55, 23.52], 'Târgu Neamț': [47.20, 26.36],
  'Șomcuta Mare': [47.51, 23.47], 'Cliciova': [45.72, 22.03], 'Orăștie': [45.84, 23.20], 'Lugoj': [45.69, 21.90],
  'Hunedoara': [45.75, 22.90], 'Mediaș': [46.16, 24.35], 'Turda': [46.57, 23.78], 'Slatina': [44.43, 24.37],
  'Vaslui': [46.64, 27.73], 'Călărași': [44.20, 27.33], 'Alexandria': [43.97, 25.33], 'Slobozia': [44.56, 27.37],
  'Budapesta': [47.50, 19.04], 'Szeged': [46.25, 20.15], 'Debrecen': [47.53, 21.63], 'Győr': [47.69, 17.63],
  'Munchen': [48.14, 11.58], 'Berlin': [52.52, 13.40], 'Hamburg': [53.55, 9.99], 'Frankfurt': [50.11, 8.68],
  'Stuttgart': [48.78, 9.18], 'Nürnberg': [49.45, 11.08], 'Köln': [50.94, 6.96], 'Düsseldorf': [51.23, 6.78],
  'Dortmund': [51.51, 7.47], 'Leipzig': [51.34, 12.37], 'Dresda': [51.05, 13.74], 'Bremen': [53.08, 8.80],
  'Viena': [48.21, 16.37], 'Graz': [47.07, 15.44], 'Linz': [48.31, 14.29], 'Salzburg': [47.81, 13.04],
  'Milano': [45.46, 9.19], 'Torino': [45.07, 7.69], 'Verona': [45.44, 10.99], 'Bologna': [44.49, 11.34],
  'Roma': [41.90, 12.50], 'Padova': [45.41, 11.88], 'Brescia': [45.54, 10.21], 'Bergamo': [45.70, 9.67],
  'Paris': [48.86, 2.35], 'Lyon': [45.76, 4.84], 'Strasbourg': [48.57, 7.75], 'Marseille': [43.30, 5.37],
  'Madrid': [40.42, -3.70], 'Barcelona': [41.39, 2.17], 'Valencia': [39.47, -0.38], 'Zaragoza': [41.65, -0.89],
  'Motril': [36.75, -3.52], 'Granada': [37.18, -3.60], 'Lisabona': [38.72, -9.14],
  'Varșovia': [52.23, 21.01], 'Cracovia': [50.06, 19.94], 'Wrocław': [51.11, 17.03], 'Poznań': [52.41, 16.93],
  'Praga': [50.08, 14.44], 'Brno': [49.20, 16.61], 'Bratislava': [48.15, 17.11], 'Košice': [48.72, 21.26],
  'Sofia': [42.70, 23.32], 'Plovdiv': [42.14, 24.75], 'Varna': [43.21, 27.91], 'Ruse': [43.85, 25.97],
  'Atena': [37.98, 23.73], 'Salonic': [40.64, 22.94], 'Istanbul': [41.01, 28.98],
  'Rotterdam': [51.92, 4.48], 'Amsterdam': [52.37, 4.90], 'Anvers': [51.22, 4.40], 'Bruxelles': [50.85, 4.35],
  'Belgrad': [44.79, 20.45], 'Chișinău': [47.01, 28.86], 'Zagreb': [45.81, 15.98], 'Ljubljana': [46.06, 14.51],
};
const ROAD_FACTOR = 1.22;

export const hasCoords = (city) => !!C[city];
// orașele cu coordonate cunoscute (CargoExtra: matching geografic doar pe acestea)
export const KNOWN_CITIES = Object.keys(C);

export function estimateKm(fromCity, toCity) {
  const a = C[fromCity], b = C[toCity];
  if (!a || !b) return null;
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h)) * ROAD_FACTOR;
  return Math.max(10, Math.round(km / 10) * 10);
}

// Centrul aproximativ al țării – folosit pe hartă doar când orașul nu e în dicționar (marcat „aproximativ”).
const COUNTRY_CENTER = {
  RO: [45.9, 24.9], HU: [47.2, 19.5], DE: [51.1, 10.4], AT: [47.6, 14.1], IT: [42.8, 12.6], FR: [46.6, 2.4],
  ES: [40.2, -3.6], PL: [52.1, 19.4], CZ: [49.8, 15.5], SK: [48.7, 19.7], BG: [42.7, 25.5], GR: [39.1, 22.0],
  NL: [52.2, 5.3], BE: [50.6, 4.6], TR: [39.0, 35.2], RS: [44.0, 20.9], HR: [45.1, 15.2], SI: [46.1, 14.8],
  MD: [47.2, 28.5], UA: [49.0, 31.4], DK: [56.0, 9.5], SE: [62.0, 15.0], GB: [53.0, -1.5], CH: [46.8, 8.2], PT: [39.6, -8.0],
};
// { pos: [lat, lon], exact: bool } sau null
export function coordsOf(city, country) {
  if (C[city]) return { pos: C[city], exact: true };
  if (COUNTRY_CENTER[country]) return { pos: COUNTRY_CENTER[country], exact: false };
  return null;
}

// Țara unui oraș din dicționar (după numele afișat sau un alias, fără diacritice). null = oraș necunoscut.
const CITY_COUNTRY = new Map();
for (const [display, country, ...aliases] of CITIES) {
  for (const k of [norm(display), ...aliases]) if (!CITY_COUNTRY.has(k)) CITY_COUNTRY.set(k, country);
}
export const countryOfCity = (city) => (city ? CITY_COUNTRY.get(norm(city).replace(/\s+/g, ' ')) || null : null);

// true dacă orașul e cunoscut și NU e în țara aleasă (ex. Iași + Grecia). Orașele necunoscute sau țara goală trec.
export const cityCountryMismatch = (city, country) => {
  const c = countryOfCity(city);
  return !!(c && country && c !== country);
};
