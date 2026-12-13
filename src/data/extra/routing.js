// CargoExtra – geometria traseului. Cu VITE_OSRM_URL (server OSRM propriu sau cu condiții compatibile) cere ruta
// reală pe drum; altfel folosește linia între localitățile intermediare, densificată și marcată „estimat”.
// Serverul demo public OSRM nu e destinat producției – nu îl folosim implicit.
import { densify, simplify, pathKm, ROAD_FACTOR } from './geometry';

const OSRM = (import.meta.env?.VITE_OSRM_URL || '').replace(/\/+$/, '');
export const routingConfigured = !!OSRM;

/** waypoints: [{ lat, lon }] → { path: [[lat,lon]], km, source: 'osrm' | 'estimat' } */
export async function buildRoutePath(waypoints, { fetchFn = globalThis.fetch, osrmUrl = OSRM } = {}) {
  const pts = (waypoints || []).filter((w) => Number.isFinite(w?.lat) && Number.isFinite(w?.lon)).map((w) => [w.lat, w.lon]);
  if (pts.length < 2) return { path: pts, km: 0, source: 'estimat' };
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
