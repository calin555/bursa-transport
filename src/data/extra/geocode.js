// Căutare de localități (orice localitate din Europa) prin Photon (date OpenStreetMap, © OpenStreetMap contributors).
// Rezultatele alese se țin minte (memorie + localStorage, max. 200) ca să poată fi folosite de placeOf fără rețea.

export const PHOTON_URL = 'https://photon.komoot.io/api/';
export const EUROPE_BBOX = '-25,34,50,72'; // minLon,minLat,maxLon,maxLat
const KINDS = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'suburb']);
const KEY = 'cx_places_v1';
const MAX = 200;

export const normName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const r5 = (x) => Math.round(x * 1e5) / 1e5;

// răspuns Photon (GeoJSON) → [{ name, country, region, lat, lon }]
export function mapPhoton(json) {
  const out = [], seen = new Set();
  for (const f of json?.features || []) {
    const p = f?.properties || {}, c = f?.geometry?.coordinates;
    const country = String(p.countrycode || '').toUpperCase();
    if (!KINDS.has(p.osm_value) || !p.name || !/^[A-Z]{2}$/.test(country) || !Array.isArray(c) || !Number.isFinite(+c[0]) || !Number.isFinite(+c[1])) continue;
    const region = p.state || p.county || '';
    const k = `${normName(p.name)}|${country}|${normName(region)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: String(p.name), country, region, lat: r5(+c[1]), lon: r5(+c[0]) });
  }
  return out;
}

export async function searchPlaces(q, { signal, fetchFn = globalThis.fetch } = {}) {
  const query = String(q || '').trim();
  if (query.length < 3) return [];
  // doar Europa (incl. Turcia, Caucaz și Islanda): fără „Venetia, Pennsylvania” în loc de Veneția
  const res = await fetchFn(`${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=8&osm_tag=place&bbox=${EUROPE_BBOX}`, { signal });
  if (!res.ok) throw new Error('Căutarea a eșuat');
  return mapPhoton(await res.json());
}

// ---- cache ----
let mem = null;
const load = () => {
  if (mem) return mem;
  mem = new Map();
  try { for (const [k, v] of JSON.parse(globalThis.localStorage?.getItem(KEY) || '[]')) mem.set(k, v); } catch { /* cache indisponibil */ }
  return mem;
};
export function rememberPlace(place) {
  if (!place?.name || !/^[A-Z]{2}$/.test(place.country || '') || !Number.isFinite(+place.lat) || !Number.isFinite(+place.lon)) return;
  const m = load(), k = normName(place.name);
  m.delete(k);
  m.set(k, { name: place.name, country: place.country, region: place.region || '', lat: +place.lat, lon: +place.lon });
  while (m.size > MAX) m.delete(m.keys().next().value);
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify([...m])); } catch { /* ignorat */ }
}
export const lookupPlace = (name) => load().get(normName(name)) || null;
export const _resetPlaceCache = () => { mem = null; };
