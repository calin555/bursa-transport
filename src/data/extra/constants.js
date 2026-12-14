// CargoExtra – constante și validare pură (oglinda regulilor din migrația cargoextra_mvp; serverul rămâne autoritar).

export const CATEGORIES = [
  ['documente', 'Documente'], ['haine', 'Haine'], ['bagaje', 'Bagaje'], ['colete_personale', 'Colete personale'],
  ['cadouri', 'Cadouri'], ['piese_auto', 'Piese auto'], ['biciclete', 'Biciclete'], ['electronice', 'Electronice'],
  ['scule', 'Scule'], ['obiecte_mici', 'Obiecte mici'], ['altele_permise', 'Alte bunuri permise'],
];
export const CATEGORY_IDS = CATEGORIES.map((c) => c[0]);
export const categoryLabel = (id) => CATEGORIES.find((c) => c[0] === id)?.[1] || 'nespecificat';

export const EXTRA_VEHICLES = [
  ['autoturism', 'Autoturism'], ['duba', 'Dubă'], ['camion_mic', 'Camion mic (≤ 7,5 t)'], ['camion', 'Camion'], ['tir', 'TIR'],
];
export const extraVehicleLabel = (id) => EXTRA_VEHICLES.find((v) => v[0] === id)?.[1] || 'nespecificat';

export const DETOUR_OPTIONS = [0, 5, 10, 20, 50];

export const ROLES = [
  ['persoana_expeditor', 'Persoană fizică – trimit colete'],
  ['firma_expeditor', 'Firmă – trimit colete'],
  ['sofer_independent', 'Șofer independent'],
  ['sofer_angajat', 'Șofer angajat (cu autorizarea firmei)'],
  ['firma_transport', 'Firmă transportatoare'],
  ['destinatar', 'Destinatar colet'],
];
export const roleLabel = (r) => ROLES.find((x) => x[0] === r)?.[1] || 'nespecificat';
export const isDriverRole = (r) => r === 'sofer_independent' || r === 'sofer_angajat' || r === 'firma_transport';

export const HANDOVER = [['adresa', 'La adresă'], ['parcare', 'În parcare / benzinărie / zonă de servicii']];
export const handoverLabel = (m) => HANDOVER.find((h) => h[0] === m)?.[1] || 'nespecificat';
// cele patru variante de predare (preluare–livrare)
export const handoverCombo = (p, d) => `${p === 'adresa' ? 'Adresă' : 'Parcare'}–${d === 'adresa' ? 'adresă' : 'parcare'}`;

export const VERIFICATION = {
  neverificat: 'Neverificat', in_verificare: 'În verificare', verificat: 'Verificat', respins: 'Respins',
};

export const INCIDENT_STATUS = { deschis: 'Deschis', raspuns_primit: 'Răspuns primit', in_analiza: 'În analiză', rezolvat: 'Rezolvat', respins: 'Respins' };
export const incidentStatusLabel = (s) => INCIDENT_STATUS[s] || 'nespecificat';
export const ROUTE_STATUS = { activ: 'Activ', plin: 'Plin', finalizat: 'Finalizat', anulat: 'Anulat', ascuns: 'Ascuns de moderator' };
export const routeStatusLabel = (s) => ROUTE_STATUS[s] || 'nespecificat';
// etichetele condițiilor din comanda de transport (terms_snapshot)
export const TERMS_LABELS = {
  model: 'Model', version: 'Versiune', price_eur: 'Preț (€)', commission_pct: 'Comision (%)', commission_eur: 'Comision (€)', pickup_mode: 'Preluare',
  delivery_mode: 'Livrare', available_from: 'Disponibil de la', deliver_by: 'Termen de livrare', category: 'Categorie', description: 'Conținut declarat',
  weight_kg: 'Greutate (kg)', parcel_code: 'Cod colet',
};

export const INCIDENT_KINDS = [
  ['colet_deteriorat', 'Colet deteriorat'], ['colet_pierdut', 'Colet pierdut'], ['colet_nelivrat', 'Colet nelivrat'],
  ['intarziere', 'Întârziere'], ['neprezentare_client', 'Neprezentarea clientului'], ['neprezentare_sofer', 'Neprezentarea șoferului'],
  ['continut_diferit', 'Conținut diferit față de declarație'], ['greutate_dimensiuni_incorecte', 'Greutate sau dimensiuni incorecte'],
  ['neplata', 'Neplată'], ['bani_suplimentari', 'Solicitare nejustificată de bani suplimentari'], ['suspiciune_frauda', 'Suspiciune de fraudă'],
];
export const incidentKindLabel = (k) => INCIDENT_KINDS.find((x) => x[0] === k)?.[1] || 'nespecificat';

export const DRIVER_CRITERIA = [['punctualitate', 'Punctualitate'], ['comunicare', 'Comunicare'], ['stare_colet', 'Starea coletului la livrare'], ['respectare_pret', 'Respectarea prețului']];
export const CLIENT_CRITERIA = [['descriere_corecta', 'Descrierea corectă a coletului'], ['respectare_intalnire', 'Respectarea întâlnirii'], ['comunicare', 'Comunicare'], ['plata', 'Respectarea obligațiilor de plată']];

// Termeni interziși (oglinda private.extra_forbidden). Potrivire pe cuvinte întregi, fără diacritice.
const FORBIDDEN = [
  'drog', 'droguri', 'cannabis', 'marijuana', 'canabis', 'cocaina', 'heroina', 'arma', 'arme', 'pistol', 'munitie', 'gloante',
  'exploziv', 'explozivi', 'explozibil', 'explozibili', 'artificii', 'petarde', 'benzina', 'motorina', 'butelie', 'acid',
  'numerar', 'bani cash', 'cash', 'continut necunoscut', 'nu stiu ce contine', 'tigari fara timbru', 'tigari de contrabanda',
  'medicamente cu reteta', 'furat', 'furate',
];
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export function forbiddenTerms(text) {
  const t = ' ' + fold(text).replace(/[^a-z0-9]+/g, ' ') + ' ';
  return FORBIDDEN.filter((w) => t.includes(' ' + w + ' '));
}

const num = (v) => (v === '' || v == null ? NaN : Number(v));
const inRange = (v, a, b) => Number.isFinite(num(v)) && num(v) >= a && num(v) <= b;

// Validează formularul de colet → { câmp: mesaj } (gol = valid)
export function validateParcel(f) {
  const e = {};
  if (!f.fromCity) e.fromCity = 'Alege localitatea de preluare.';
  if (!f.toCity) e.toCity = 'Alege localitatea de destinație.';
  if (f.fromCity && f.fromCity === f.toCity) e.toCity = 'Destinația trebuie să difere de locul de preluare.';
  if (!f.availableFrom) e.availableFrom = 'Data de la care coletul e disponibil.';
  if (!f.deliverBy) e.deliverBy = 'Termenul maxim de livrare.';
  if (f.availableFrom && f.deliverBy && f.deliverBy < f.availableFrom) e.deliverBy = 'Termenul nu poate fi înainte de disponibilitate.';
  else if (f.deliverBy && f.deliverBy < new Date().toISOString().slice(0, 10)) e.deliverBy = 'Termenul nu poate fi în trecut.';
  if (!CATEGORY_IDS.includes(f.category)) e.category = 'Alege categoria.';
  const d = String(f.description || '').trim();
  if (d.length < 20) e.description = 'Descrie exact conținutul (minimum 20 de caractere).';
  else if (d.length > 1000) e.description = 'Maximum 1000 de caractere.';
  else if (forbiddenTerms(d).length) e.description = `Conținut nepermis prin CargoExtra: ${forbiddenTerms(d).join(', ')}.`;
  if (!inRange(f.weightKg, 0.05, 1000)) e.weightKg = 'Greutate între 0,05 și 1000 kg.';
  for (const k of ['lengthCm', 'widthCm', 'heightCm']) if (!inRange(f[k], 1, 400)) e[k] = 'Între 1 și 400 cm.';
  if (f.declaredValueEur !== '' && f.declaredValueEur != null && !inRange(f.declaredValueEur, 0, 20000)) e.declaredValueEur = 'Valoare între 0 și 20.000 €.';
  if (!inRange(f.budgetEur, 1, 5000)) e.budgetEur = 'Buget între 1 și 5000 €.';
  if (!['adresa', 'parcare'].includes(f.pickupMode)) e.pickupMode = 'Alege modul de preluare.';
  if (!['adresa', 'parcare'].includes(f.deliveryMode)) e.deliveryMode = 'Alege modul de livrare.';
  if (f.pickupMode === 'adresa' && String(f.pickupAddress || '').trim().length < 5) e.pickupAddress = 'Adresa de preluare.';
  if (f.deliveryMode === 'adresa' && String(f.deliveryAddress || '').trim().length < 5) e.deliveryAddress = 'Adresa de livrare.';
  if (String(f.recipientName || '').trim().length < 2) e.recipientName = 'Numele destinatarului.';
  if (!/^\+?[0-9 ()-]{8,20}$/.test(String(f.recipientPhone || '').trim())) e.recipientPhone = 'Telefon valid (ex. +40 7xx xxx xxx).';
  if (!f.contentDeclared) e.contentDeclared = 'Confirmă declarația privind conținutul.';
  return e;
}

// Validează formularul de traseu
export function validateRoute(f, now = new Date()) {
  const e = {};
  const wps = f.waypoints || [];
  if (wps.length < 2 || !wps[0]?.name || !wps[wps.length - 1]?.name) e.waypoints = 'Alege plecarea și destinația finală.';
  if (wps.some((w) => w && w.name && !(Number.isFinite(w.lat) && Number.isFinite(w.lon)))) e.waypoints = 'O localitate nu are coordonate – alege din listă.';
  if (wps.length > 12) e.waypoints = 'Maximum 10 localități intermediare.';
  const dep = f.departAt ? new Date(f.departAt) : null, arr = f.arriveAt ? new Date(f.arriveAt) : null;
  if (!dep || Number.isNaN(+dep)) e.departAt = 'Data și ora plecării.';
  else if (dep < new Date(+now - 3600e3)) e.departAt = 'Plecarea nu poate fi în trecut.';
  if (!arr || Number.isNaN(+arr)) e.arriveAt = 'Data estimată a sosirii.';
  else if (dep && arr <= dep) e.arriveAt = 'Sosirea trebuie să fie după plecare.';
  else if (dep && arr - dep > 10 * 86400e3) e.arriveAt = 'Cursa poate dura maximum 10 zile.';
  if (!EXTRA_VEHICLES.some((v) => v[0] === f.vehicleType)) e.vehicleType = 'Alege tipul vehiculului.';
  if (!inRange(f.maxWeightKg, 1, 5000)) e.maxWeightKg = 'Între 1 și 5000 kg.';
  if (!inRange(f.maxVolumeL, 1, 50000)) e.maxVolumeL = 'Între 1 și 50.000 litri.';
  for (const k of ['maxLengthCm', 'maxWidthCm', 'maxHeightCm']) if (!inRange(f[k], 1, 1400)) e[k] = 'Între 1 și 1400 cm.';
  if (!(f.acceptedCategories || []).length) e.acceptedCategories = 'Alege cel puțin o categorie acceptată.';
  if (!DETOUR_OPTIONS.includes(Number(f.maxDetourKm))) e.maxDetourKm = 'Alege abaterea maximă.';
  if (!f.pickupAtAddress && !f.meetAtParking) e.meetAtParking = 'Alege cel puțin un mod de întâlnire (adresă sau parcare).';
  if (!inRange(f.minPriceEur ?? 0, 0, 5000)) e.minPriceEur = 'Între 0 și 5000 €.';
  if (!['none', 'weekly'].includes(f.recurrence || 'none')) e.recurrence = 'Recurență invalidă.';
  return e;
}

export const volumeL = (l, w, h) => (l > 0 && w > 0 && h > 0 ? Math.round((l * w * h) / 1000 * 10) / 10 : 0);

// Ocazii de reafișare a unui traseu recurent: următoarele n plecări săptămânale după `from`
export function weeklyOccurrences(departAt, arriveAt, n = 4, until = null) {
  const out = [];
  const dep = new Date(departAt), arr = new Date(arriveAt);
  const dur = arr - dep;
  for (let i = 1; i <= n; i++) {
    const d = new Date(+dep + i * 7 * 86400e3);
    if (until && d.toISOString().slice(0, 10) > until) break;
    out.push({ departAt: d.toISOString(), arriveAt: new Date(+d + dur).toISOString() });
  }
  return out;
}

// Limbi vorbite (coduri acceptate de server, max. 8 per profil)
export const MAX_LANGUAGES = 8;
export const LANGUAGES = [
  ['ro', 'Română', '🇷🇴'], ['en', 'Engleză', '🇬🇧'], ['de', 'Germană', '🇩🇪'], ['it', 'Italiană', '🇮🇹'], ['es', 'Spaniolă', '🇪🇸'],
  ['fr', 'Franceză', '🇫🇷'], ['hu', 'Maghiară', '🇭🇺'], ['pl', 'Poloneză', '🇵🇱'], ['bg', 'Bulgară', '🇧🇬'], ['uk', 'Ucraineană', '🇺🇦'],
  ['ru', 'Rusă', '🇷🇺'], ['pt', 'Portugheză', '🇵🇹'], ['nl', 'Olandeză', '🇳🇱'], ['tr', 'Turcă', '🇹🇷'], ['el', 'Greacă', '🇬🇷'],
  ['cs', 'Cehă', '🇨🇿'], ['sk', 'Slovacă', '🇸🇰'], ['sr', 'Sârbă', '🇷🇸'], ['hr', 'Croată', '🇭🇷'], ['sv', 'Suedeză', '🇸🇪'],
  ['da', 'Daneză', '🇩🇰'], ['no', 'Norvegiană', '🇳🇴'], ['fi', 'Finlandeză', '🇫🇮'],
];
export const languageLabel = (code) => LANGUAGES.find((l) => l[0] === code)?.[1] || 'nespecificat';
export const languageFlag = (code) => LANGUAGES.find((l) => l[0] === code)?.[2] || '';

// Repostare colet expirat: datele noi (AAAA-LL-ZZ) → mesaj de eroare sau null
export function validateRepost(availableFrom, deliverBy, today = new Date().toISOString().slice(0, 10)) {
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(+new Date(d + 'T12:00:00'));
  if (!ok(availableFrom) || !ok(deliverBy)) return 'Alege ambele date.';
  if (availableFrom < today) return 'Data de disponibilitate nu poate fi în trecut.';
  if (deliverBy < availableFrom) return 'Termenul nu poate fi înainte de disponibilitate.';
  return null;
}
// cererea a expirat: expeditorul, colet încă deschis și termenul depășit
export const isParcelExpired = (p, today = new Date().toISOString().slice(0, 10)) => !!p?.deliverBy && ['publicat', 'oferta_primita'].includes(p.status) && String(p.deliverBy).slice(0, 10) < today;

// ---- Asistentul „Trimite un colet” (helperi puri) ----
export const addDays = (iso, n) => new Date(+new Date(iso + 'T12:00:00') + n * 86400e3).toISOString().slice(0, 10);
export const todayIso = () => new Date().toISOString().slice(0, 10);
// „Când trebuie trimis?”: asap = azi, maine = mâine, alta = alegere manuală (null → nu se schimbă data)
export const DATE_PRESETS = [['asap', 'Cât mai curând'], ['maine', 'Mâine'], ['alta', 'Altă dată']];
export function datePreset(id, today = todayIso()) {
  if (id === 'asap') return today;
  if (id === 'maine') return addDays(today, 1);
  return null;
}
export const DEFAULT_DELIVERY_DAYS = 7;
export const defaultDeliverBy = (availableFrom) => (availableFrom ? addDays(availableFrom, DEFAULT_DELIVERY_DAYS) : '');

export const SIZE_PRESETS = [
  { id: 'plic', label: 'Plic', l: 35, w: 25, h: 2, hint: '≤ 1 kg' },
  { id: 'mic', label: 'Mic', l: 40, w: 30, h: 20, hint: '40×30×20 cm' },
  { id: 'mediu', label: 'Mediu', l: 60, w: 40, h: 40, hint: '60×40×40 cm' },
  { id: 'mare', label: 'Mare', l: 80, w: 60, h: 60, hint: '80×60×60 cm' },
];
// presetul care corespunde exact dimensiunilor; null dacă nu e niciunul
export const sizePresetOf = (f) => SIZE_PRESETS.find((x) => +f.lengthCm === x.l && +f.widthCm === x.w && +f.heightCm === x.h) || null;

export const CATEGORY_HINTS = {
  documente: 'Acte, contracte, plicuri', haine: 'Îmbrăcăminte și încălțăminte', bagaje: 'Valize, genți, rucsacuri', colete_personale: 'Cutii cu lucruri personale',
  cadouri: 'Cadouri ambalate', piese_auto: 'Piese și accesorii auto', biciclete: 'Biciclete și trotinete', electronice: 'Telefoane, laptopuri, aparate',
  scule: 'Scule și unelte', obiecte_mici: 'Obiecte mici și ușoare', altele_permise: 'Alte bunuri permise',
};
export const CATEGORIES_PRIMARY = 5; // câte categorii se văd înainte de „Alte tipuri”
// câmpurile din pasul 1 (restul sunt în pasul 2)
export const WIZARD_STEP1_FIELDS = ['fromCity', 'toCity', 'availableFrom'];
export const firstStepOfErrors = (errors) => (Object.keys(errors || {}).some((k) => WIZARD_STEP1_FIELDS.includes(k)) ? 1 : 2);

// ---- Asistentul „Publică traseul” (helperi puri) ----
const p2 = (n) => String(n).padStart(2, '0');
// data locală (nu UTC) → AAAA-LL-ZZ
export const localDateIso = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const localDT = (d) => `${localDateIso(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const nextFullHour = (now = new Date()) => { const d = new Date(now); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d; };
export const ROUTE_DATE_PRESETS = [['azi', 'Azi'], ['maine', 'Mâine'], ['alta', 'Altă dată']];
export const DEFAULT_DEPART_TIME = '08:00';
// „Când pleci?” → 'AAAA-LL-ZZTHH:MM' (azi: următoarea oră fixă; mâine: ora dată sau 08:00); null pentru „Altă dată”
export function departPreset(id, now = new Date(), time = '') {
  const t = /^\d{2}:\d{2}$/.test(time) ? time : '';
  if (id === 'azi') return t ? `${localDateIso(now)}T${t}` : localDT(nextFullHour(now));
  if (id === 'maine') return `${localDateIso(new Date(+now + 86400e3))}T${t || DEFAULT_DEPART_TIME}`;
  return null;
}
export const splitDepart = (dt) => { const [d = '', t = ''] = String(dt || '').split('T'); return { date: d, time: t.slice(0, 5) }; };
export const joinDepart = (date, time) => (date ? `${date}T${/^\d{2}:\d{2}$/.test(time) ? time : DEFAULT_DEPART_TIME}` : '');

// Capacități orientative pe tip de vehicul (în limitele validateRoute); completează greutatea, volumul și dimensiunile
export const VEHICLE_PRESETS = {
  autoturism: [
    { id: 'portbagaj', label: 'Portbagaj (~400 L)', weightKg: 50, volumeL: 400, l: 100, w: 50, h: 45 },
    { id: 'banchete', label: 'Portbagaj + banchetă (~900 L)', weightKg: 100, volumeL: 900, l: 120, w: 90, h: 60 },
  ],
  duba: [
    { id: 'mica', label: 'Dubă mică (~3000 L)', weightKg: 500, volumeL: 3000, l: 250, w: 150, h: 130 },
    { id: 'mare', label: 'Dubă mare (~9000 L)', weightKg: 1000, volumeL: 9000, l: 350, w: 170, h: 190 },
  ],
  camion_mic: [{ id: 'standard', label: 'Camion mic (~15 000 L)', weightKg: 1500, volumeL: 15000, l: 450, w: 210, h: 210 }],
  camion: [{ id: 'standard', label: 'Camion (~30 000 L)', weightKg: 3000, volumeL: 30000, l: 600, w: 240, h: 240 }],
  tir: [{ id: 'standard', label: 'TIR (spațiu parțial, ~50 000 L)', weightKg: 5000, volumeL: 50000, l: 1360, w: 245, h: 260 }],
};
export const vehiclePresets = (vehicleType) => VEHICLE_PRESETS[vehicleType] || [];
export const vehiclePresetOf = (f) => vehiclePresets(f.vehicleType).find((x) => +f.maxWeightKg === x.weightKg && +f.maxVolumeL === x.volumeL
  && +f.maxLengthCm === x.l && +f.maxWidthCm === x.w && +f.maxHeightCm === x.h) || null;
export const applyVehiclePreset = (x) => ({ maxWeightKg: String(x.weightKg), maxVolumeL: String(x.volumeL), maxLengthCm: String(x.l), maxWidthCm: String(x.w), maxHeightCm: String(x.h) });
export const ROUTE_STEP1_FIELDS = ['waypoints', 'departAt'];
export const firstStepOfRouteErrors = (errors) => (Object.keys(errors || {}).some((k) => ROUTE_STEP1_FIELDS.includes(k)) ? 1 : 2);

// categorii: culoare stabilă pentru insignele rotunde (nuanță HSL)
export const categoryHue = (id) => { const i = CATEGORY_IDS.indexOf(id); return i < 0 ? 215 : (i * 47 + 20) % 360; };

// Trasee active care pot lua un colet nou în fereastra de date (verificare instantă la pasul 1 „Trimite un colet”).
// Data e comparată pe zile (YYYY-MM-DD); un traseu fără dată de sosire contează cu data plecării.
export function routesInWindow(routes, { availableFrom, deliverBy, excludeUser } = {}) {
  return (routes || []).filter((r) => {
    if (r.status && r.status !== 'activ') return false;
    if (excludeUser && r.driverUser === excludeUser) return false;
    const dep = String(r.departAt || '').slice(0, 10), arr = String(r.arriveAt || r.departAt || '').slice(0, 10);
    if (deliverBy && dep && dep > deliverBy) return false;
    if (availableFrom && arr && arr < availableFrom) return false;
    return true;
  });
}
