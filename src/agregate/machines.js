// Utilaje: datele formularului trimise serverului și verificările din formular. Logică pură (tests/unit/agg-roles.test.js).
import { num } from './logic.js';
import { MACHINE_SPECS } from './materials.js';

// datele trimise serverului: doar câmpurile tipului ales (cele ale altui tip nu ajung în cerere)
export function machineOut(f) {
  const s = f.specs || {}, specs = { brand: s.brand?.trim() || null, model: s.model?.trim() || null, year: num(s.year) };
  for (const [k] of MACHINE_SPECS[f.kind] || []) if (k !== 'boom_m') specs[k] = num(s[k]);
  if (f.kind === 'compactor') specs.compactor_type = s.compactor_type || null;
  return {
    ...(f.id ? { id: f.id } : {}), kind: f.kind, label: f.label, specs: Object.fromEntries(Object.entries(specs).filter(([, v]) => v != null && v !== '')), boom_m: f.kind === 'pompa' ? num(f.boom_m) : null,
    county: f.place.county, locality: f.place.locality, lat: f.place.lat ?? null, lng: f.place.lng ?? null, radius_km: num(f.radius_km), rate_ron: num(f.rate_ron), rate_basis: f.rate_basis,
    mobilization_ron: num(f.mobilization_ron), operator_included: f.operator_included, fuel_included: f.fuel_included, available: f.available, available_from: f.available ? '' : f.available_from, photos: f.photos,
  };
}
// verificările din formular (cele de pe server rămân valabile)
export function machineError(f) {
  const miss = (MACHINE_SPECS[f.kind] || []).find(([k, , , req]) => req && num(k === 'boom_m' ? f.boom_m : f.specs[k]) == null);
  if (miss) return `Completează câmpul „${miss[1]}”.`;
  if (!f.place.county || !f.place.locality?.trim()) return 'Alege județul și localitatea unde lucrează utilajul.';
  const r = num(f.radius_km);
  if (r != null && (r < 1 || r > 500)) return 'Raza de lucru trebuie să fie între 1 și 500 km.';
  return null;
}
