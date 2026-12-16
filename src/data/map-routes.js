import { coordsOf } from './geo.js';

// Rutele afișate pe harta stilizată: o linie per anunț (încărcătură: plecare → destinație; camion: locație → destinație),
// doar când ambele capete au coordonate și sunt diferite. Etichetă doar pentru orașele cunoscute exact.
export function listingRoutes(items, max = 16) {
  const out = [];
  for (const l of items || []) {
    if (out.length >= max) break;
    const truck = l.kind === 'truck';
    const fc = truck ? l.locCity : l.fromCity, fk = truck ? l.locCountry : l.fromCountry;
    const tc = truck ? l.destCity : l.toCity, tk = truck ? l.destCountry : l.toCountry;
    const a = coordsOf(fc, fk), b = coordsOf(tc, tk);
    if (!a || !b || (a.pos[0] === b.pos[0] && a.pos[1] === b.pos[1])) continue;
    out.push({ id: l.id, from: a.pos, to: b.pos, kind: truck ? 'truck' : 'load', fromLabel: a.exact ? fc : null, toLabel: b.exact ? tc : null });
  }
  return out;
}
