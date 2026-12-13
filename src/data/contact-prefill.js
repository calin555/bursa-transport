// Precompletarea datelor de contact la publicarea unui anunț (încărcare / camion). Logică pură, fără rețea.
// Prioritate pentru formularul NOU: profilul firmei → ultimele date de contact salvate (localStorage, pe utilizator/firmă)
// → contactul din ultimul anunț publicat de firmă (util la prima folosire, când nu există încă nimic în localStorage).

export const CONTACT_FIELDS = ['contactName', 'phone'];
const PREFIX = 'cargobursa:last-contact:';

const clean = (v) => String(v ?? '').trim();
export const contactScope = (session) => session?.companyId || session?.uid || '';

export function readLastContact(scope, storage = globalThis.localStorage) {
  if (!scope) return {};
  try { const v = JSON.parse(storage?.getItem(PREFIX + scope) || 'null'); return v && typeof v === 'object' ? { contactName: clean(v.contactName), phone: clean(v.phone) } : {}; } catch { return {}; }
}

/** Reține datele de contact folosite la publicare / editare (doar câmpurile completate suprascriu ce era salvat). */
export function rememberContact(scope, data, storage = globalThis.localStorage) {
  if (!scope) return;
  try {
    const prev = readLastContact(scope, storage), next = { ...prev };
    for (const k of CONTACT_FIELDS) if (clean(data?.[k])) next[k] = clean(data[k]);
    storage?.setItem(PREFIX + scope, JSON.stringify(next));
  } catch { /* localStorage indisponibil (mod privat) – precompletarea merge fără el */ }
}

/** Valorile implicite de contact + sursa fiecăruia (pentru indiciu). */
export function pickContactDefaults({ profile = {}, last = {}, previous = {} } = {}) {
  const out = { contactName: '', phone: '', sources: {} };
  for (const k of CONTACT_FIELDS) {
    for (const [src, obj] of [['profile', profile], ['last', last], ['previous', previous]]) {
      if (clean(obj?.[k])) { out[k] = clean(obj[k]); out.sources[k] = src; break; }
    }
  }
  return out;
}

/**
 * Completează DOAR câmpurile de contact goale și pe care utilizatorul nu le-a atins (nu suprascrie ce a scris sau șters el,
 * nici valorile salvate ale anunțului la editare). Întoarce aceleași valori dacă nu e nimic de completat.
 */
export function fillEmptyContacts(values, defaults, touched = {}) {
  let out = values;
  for (const k of CONTACT_FIELDS) {
    if (touched[k]) continue;
    if (clean(values[k])) continue;
    if (!clean(defaults?.[k])) continue;
    if (out === values) out = { ...values };
    out[k] = clean(defaults[k]);
  }
  return out;
}
