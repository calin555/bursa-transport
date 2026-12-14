// CargoExtra – geometria traseului. Ordinea: (1) `remote` = Edge Function `extra-route` (OpenRouteService, cheia stă pe server),
// (2) VITE_OSRM_URL (server OSRM propriu), (3) linia între localitățile intermediare, densificată și marcată „estimat”.
// Serverul demo public OSRM nu e destinat producției – nu îl folosim implicit.
import { densify, simplify, pathKm, ROAD_FACTOR } from './geometry';

const OSRM = (import.meta.env?.VITE_OSRM_URL || '').replace(/\/+$/, '');
export const routingConfigured = !!OSRM;

/** waypoints: [{ lat, lon }] → { path: [[lat,lon]], km, source: 'osrm' | 'estimat' } */
export async function buildRoutePath(waypoints, { fetchFn = globalThis.fetch, osrmUrl = OSRM, remote = null } = {}) {
  const pts = (waypoints || []).filter((w) => Number.isFinite(w?.lat) && Number.isFinite(w?.lon)).map((w) => [w.lat, w.lon]);
  if (pts.length < 2) return { path: pts, km: 0, source: 'estimat' };
  if (remote) {
    try {
      const g = await remote(pts.map(([lat, lon]) => ({ lat, lon })));
      const line = (g?.path || []).filter((p) => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map(([la, lo]) => [+la, +lo]);
      if (line.length > 1) return { path: simplify(line, 600), km: Number(g.km) > 0 ? Math.round(+g.km) : Math.round(pathKm(line)), source: 'osrm' };
    } catch { /* cădem pe OSRM sau pe estimare */ }
  }
  if (osrmUrl && fetchFn) {
    try {
      const coords = pts.map(([la, lo]) => `${lo.toFixed(5)},${la.toFixed(5)}`).join(';');
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctl ? setTimeout(() => ctl.abort(), 8000) : null;
      const r = await fetchFn(`${osrmUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson`, ctl ? { signal: ctl.signal } : undefined);
      if (t) clearTimeout(t);
      const j = r.ok ? await r.json() : null;
      const g = j?.routes?.[0];
      if (g?.geometry?.coordinates?.length > 1) {
        const path = simplify(g.geometry.coordinates.map(([lo, la]) => [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5]), 600);
        return { path, km: Math.round(g.distance / 100) / 10, source: 'osrm' };
      }
    } catch { /* cădem pe estimare */ }
  }
  const path = simplify(densify(pts, 25), 600);
  return { path, km: Math.round(pathKm(path, ROAD_FACTOR)), source: 'estimat' };
}
