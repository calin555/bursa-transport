// Grupaj (LTL): încărcături care ocupă doar o parte din camion. Logică pură, fără rețea.
// Referință: semiremorcă standard = 13,6 m de podea = 33 de europaleți (3 pe lățime), ~24 t sarcină utilă.

import { vehicleTypesOf } from './constants';

export const STD_LDM = 13.6;
export const STD_PALLETS = 33;
export const STD_TONS = 24;
const PALLETS_PER_LDM = STD_PALLETS / STD_LDM;

const pos = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };

export const isGroupage = (l) => l?.loadType === 'grupaj';

// Spațiul ocupat de o încărcătură, în europaleți echivalenți (paleții declarați au prioritate față de metri).
export function loadSpacePallets(l) {
  const p = pos(l?.pallets);
  if (p) return p;
  const m = pos(l?.ldm);
  return m ? Math.round(m * PALLETS_PER_LDM * 10) / 10 : null;
}

// Spațiul liber al unui camion, în europaleți echivalenți. null = nespecificat (camion considerat gol).
export function truckFreePallets(t) {
  const p = pos(t?.freePallets);
  if (p) return p;
  const m = pos(t?.freeLdm);
  return m ? Math.round(m * PALLETS_PER_LDM * 10) / 10 : null;
}

// Cota din camion ocupată de încărcătură (0–1): maximul dintre spațiu și greutate. null dacă nu știm nimic.
export function truckShare(l, cap = {}) {
  const capP = pos(cap.pallets) || STD_PALLETS, capT = pos(cap.tons) || STD_TONS;
  const space = loadSpacePallets(l), w = pos(l?.weight);
  const parts = [space != null ? space / capP : null, w != null ? w / capT : null].filter((x) => x != null);
  if (!parts.length) return null;
  return Math.min(1, Math.max(...parts));
}

// Camioane libere potrivite pentru un grupaj: aceeași țară de plecare, destinație compatibilă,
// același tip de vehicul (sau nespecificat) și spațiu suficient (camion fără spațiu declarat = gol).
export function groupageTruckMatches(load, trucks = []) {
  if (!isGroupage(load)) return [];
  const need = loadSpacePallets(load);
  return trucks.filter((t) => {
    if (t.kind && t.kind !== 'truck') return false;
    if (!t.locCountry || t.locCountry !== load.fromCountry) return false;
    if (t.destCountry && load.toCountry && t.destCountry !== load.toCountry) return false;
    const tv = vehicleTypesOf(t), lv = vehicleTypesOf(load);
    if (tv.length && lv.length && !tv.some((x) => lv.includes(x))) return false;   // camionul și încărcarea trebuie să aibă măcar un tip în comun
    const free = truckFreePallets(t);
    return free == null || need == null || free >= need;
  }).sort((a, b) => (b.locCity === load.fromCity) - (a.locCity === load.fromCity)
    || (b.destCountry === load.toCountry) - (a.destCountry === load.toCountry));
}

// Costul alocat grupajului și pragurile de rentabilitate (din costul întregii curse calculat de utilizator).
export function groupageCost(totalCost, share, l) {
  if (!(totalCost > 0) || !(share > 0)) return null;
  const cost = totalCost * share;
  const space = loadSpacePallets(l);
  return { cost, perPallet: space ? cost / space : null };
}
