export const VEHICLE_TYPES = [
  { id: 'prelata', label: 'Prelată' },
  { id: 'frigorific', label: 'Frigorific' },
  { id: 'duba', label: 'Box / Dubă' },
  { id: 'cisterna', label: 'Cisternă' },
  { id: 'platforma', label: 'Platformă' },
  { id: 'basculanta', label: 'Basculantă' },
  { id: 'container', label: 'Container' },
  { id: 'autoutilitara', label: 'Autoutilitară 3.5t' },
];

export const COUNTRIES = [
  ['RO', 'România'], ['HU', 'Ungaria'], ['DE', 'Germania'], ['AT', 'Austria'],
  ['IT', 'Italia'], ['FR', 'Franța'], ['ES', 'Spania'], ['PL', 'Polonia'],
  ['CZ', 'Cehia'], ['SK', 'Slovacia'], ['BG', 'Bulgaria'], ['GR', 'Grecia'],
  ['NL', 'Olanda'], ['BE', 'Belgia'], ['TR', 'Turcia'], ['RS', 'Serbia'],
  ['HR', 'Croația'], ['SI', 'Slovenia'], ['MD', 'Moldova'], ['UA', 'Ucraina'],
  ['DK', 'Danemarca'], ['SE', 'Suedia'], ['GB', 'Marea Britanie'], ['CH', 'Elveția'],
  ['PT', 'Portugalia'],
];

// ---- tipuri de vehicul multiple: anunțul păstrează vehicleType (primul, compatibilitate) + vehicleTypes (lista completă) ----
const VEHICLE_IDS = VEHICLE_TYPES.map((v) => v.id);
/** Lista tipurilor unui anunț: vehicleTypes dacă există, altfel [vehicleType] (anunțuri vechi / din feed); fără duplicate și fără valori necunoscute. */
export function vehicleTypesOf(l) {
  const raw = Array.isArray(l?.vehicleTypes) && l.vehicleTypes.length ? l.vehicleTypes : (l?.vehicleType ? [l.vehicleType] : []);
  return [...new Set(raw.filter((id) => VEHICLE_IDS.includes(id)))];
}
export const hasVehicleType = (l, id) => vehicleTypesOf(l).includes(id);
/** Comută un tip în listă (păstrează ordinea alegerii) și întoarce { vehicleTypes, vehicleType: primul }. */
export function toggleVehicleType(l, id) {
  const cur = vehicleTypesOf(l);
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  return { vehicleTypes: next, vehicleType: next[0] || '' };
}

// ---- coduri poștale (RO 6 cifre, DE/FR/IT 5, NL „1011 AB", UK „SW1A 1AA", PT „2000-123" ...) ----
export const POSTAL_MAX = 16;
export const normalizePostalCode = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
/** Gol = valid (câmp opțional); altfel 3–16 caractere: litere, cifre, spațiu sau cratimă. */
export function isValidPostalCode(v) {
  const s = normalizePostalCode(v);
  return !s || (s.length >= 3 && s.length <= POSTAL_MAX && /^[A-Z0-9][A-Z0-9 -]*[A-Z0-9]$/.test(s));
}
/** „Cluj-Napoca (400001)" — formatul unic pentru oraș + cod poștal; fără cod, doar orașul. */
export const placeLabel = (city, postal) => {
  const p = normalizePostalCode(postal), c = String(city ?? '').trim();
  return p ? (c ? `${c} (${p})` : p) : c;
};

export const vehicleLabel = (id) => VEHICLE_TYPES.find((v) => v.id === id)?.label || (id ? id : 'nespecificat');
/** Etichetele tuturor tipurilor unui anunț, ex. „Prelată · Box / Dubă". */
export const vehicleLabels = (l, sep = ' · ') => {
  const ids = vehicleTypesOf(l);
  return ids.length ? ids.map(vehicleLabel).join(sep) : (l?.vehicleType ? vehicleLabel(l.vehicleType) : 'nespecificat');
};
export const countryName = (code) => COUNTRIES.find((c) => c[0] === code)?.[1] || code || '';
