// CargoExtra – conversia rândurilor/JSON-ului de pe server (snake_case) în obiecte pentru UI (camelCase) și invers.
const toCamel = (k) => k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const toSnake = (k) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
// valori ale căror chei sunt date (statusuri, benzi de tarif, condiții) – nu le convertim
const RAW = new Set(['path', 'criteria', 'tariffs', 'orders_by_status', 'terms_snapshot']);

export function camel(v) {
  if (Array.isArray(v)) return v.map(camel);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[toCamel(k)] = RAW.has(k) ? x : camel(x);
    return o;
  }
  return v;
}
export function snake(v) {
  if (Array.isArray(v)) return v.map(snake);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[toSnake(k)] = k === 'path' ? x : snake(x);
    return o;
  }
  return v;
}
// rezervările unui traseu (pentru capacitatea pe segmente în matching) din comenzile active
export const reservationsOf = (orders, routeId) => (orders || [])
  .filter((o) => o.routeId === routeId && !['anulat', 'livrat'].includes(o.status) && o.pickupKm != null)
  .map((o) => ({ pickupKm: +o.pickupKm, dropKm: +o.dropKm, weightKg: +o.weightKg, volumeL: +o.volumeL }));
