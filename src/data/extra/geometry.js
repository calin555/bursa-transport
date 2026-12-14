// Geometrie pe traseu (pură): lungimi, proiecția unui punct pe polilinie, densificare și simplificare.
// Aceeași formulă ca private.extra_project din migrația cargoextra_mvp (serverul verifică autoritar).

export const ROAD_FACTOR = 1.22; // drum real ≈ distanța în linie dreaptă × 1,22 (când nu avem geometrie OSRM)
const R = 6371, RAD = Math.PI / 180;

export function haversineKm(a, b) {
  const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// km cumulați (pe drum) la fiecare vârf al poliliniei
export function cumulativeKm(path, factor = ROAD_FACTOR) {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + haversineKm(path[i - 1], path[i]) * factor);
  return out;
}
export const pathKm = (path, factor = ROAD_FACTOR) => (path?.length > 1 ? cumulativeKm(path, factor).at(-1) : 0);

// Proiecția lui p pe polilinie: { kmAlong (pe drum), distKm (linie dreaptă până la traseu), seg, t }
// Proiecție echirectangulară locală pe fiecare segment (eroare neglijabilă la scara câtorva sute de km).
export function projectOnPath(path, p, factor = ROAD_FACTOR) {
  if (!path || path.length < 2 || !p) return null;
  const cum = cumulativeKm(path, factor);
  let best = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const kx = Math.cos(((a[0] + b[0]) / 2) * RAD) * R * RAD, ky = R * RAD;
    const bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * ky;
    const px = (p[1] - a[1]) * kx, py = (p[0] - a[0]) * ky;
    const len2 = bx * bx + by * by;
    const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    const dx = px - t * bx, dy = py - t * by;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (!best || d < best.distKm - 1e-9) best = { distKm: d, seg: i, t, kmAlong: cum[i] + t * (cum[i + 1] - cum[i]) };
  }
  return best;
}

// Densifică polilinia (pentru traseele estimate) – puncte la cel mult `stepKm` (linie dreaptă).
export function densify(path, stepKm = 25) {
  if (!path || path.length < 2) return path || [];
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const n = Math.max(1, Math.ceil(haversineKm(a, b) / stepKm));
    for (let k = 1; k <= n; k++) out.push([round5(a[0] + ((b[0] - a[0]) * k) / n), round5(a[1] + ((b[1] - a[1]) * k) / n)]);
  }
  return out;
}
const round5 = (x) => Math.round(x * 1e5) / 1e5;

// Reduce o geometrie lungă (OSRM) la cel mult `max` puncte (Douglas–Peucker cu toleranță crescătoare).
export function simplify(path, max = 600) {
  if (!path || path.length <= max) return path || [];
  let tol = 0.0005, out = path;
  while (out.length > max && tol < 1) { out = dp(path, tol); tol *= 2; }
  return out.length > max ? out.filter((_, i) => i % Math.ceil(out.length / max) === 0 || i === out.length - 1) : out;
}
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let idx = -1, max = 0;
    for (let i = s + 1; i < e; i++) { const d = segDist(pts[i], pts[s], pts[e]); if (d > max) { max = d; idx = i; } }
    if (max > tol && idx > 0) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// Durată estimată de condus: 70 km/h în medie + 45 min pauză la fiecare 4,5 h complete de condus. null dacă km invalid.
export const AVG_DRIVE_KMH = 70;
export function estimateDurationMin(km) {
  const k = Number(km);
  if (km == null || km === '' || !Number.isFinite(k) || k < 0) return null;
  const drive = (k / AVG_DRIVE_KMH) * 60;
  return Math.round(drive + Math.floor(drive / 270) * 45);
}
export function fmtDuration(min) {
  if (min == null || !Number.isFinite(+min) || +min < 0) return 'nespecificat';
  const m = Math.round(+min), h = Math.floor(m / 60), r = m % 60;
  return h ? `~${h} h ${r} min` : `~${r} min`;
}
