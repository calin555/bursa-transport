/**
 * PARSER DE ANUNȚURI (reguli + regex) – modul independent, fără dependențe de browser.
 * Rulează identic în aplicație și în Node (scripts/import-facebook.mjs).
 *
 * Contract (pentru a putea fi înlocuit mai târziu cu un parser AI):
 *   parseFacebookPost(text, { postedAt?, author?, kind? }) -> {
 *     kind: 'load' | 'truck',
 *     fields: { ... câmpurile formularului pentru acel tip ... },
 *     missing: [nume câmpuri obligatorii negăsite],
 *     warnings: [string],
 *     confidence: 0..1,
 *   }
 *   splitPosts(rawText) -> string[]
 */
import { CITIES, COUNTRY_ALIASES, COUNTRY_DISPLAY, COUNTY_SEATS } from './cities.js';

const VEHICLE_IDS = ['prelata', 'frigorific', 'duba', 'cisterna', 'platforma', 'basculanta', 'container', 'autoutilitara'];
const COUNTRY_CODES = new Set(Object.keys(COUNTRY_DISPLAY));

// ---------- utilitare ----------
// Normalizare care păstrează lungimea textului (indexurile rămân valabile pe textul original).
export function fold(s) {
  return String(s)
    .split('')
    .map((ch) => {
      const n = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return (n[0] || ch).toLowerCase();
    })
    .join('');
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const blank = (s, a, b) => s.slice(0, a) + ' '.repeat(b - a) + s.slice(b);
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());

function parseNum(str) {
  let s = String(str).trim();
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

// ---------- împărțire în postări ----------
export function splitPosts(raw) {
  return String(raw || '')
    .replace(/\r/g, '')
    .split(/\n\s*\n|\n\s*(?:-{3,}|={3,}|_{3,}|\*{3,})\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 15);
}

// ---------- orașe ----------
const CITY_INDEX = [];
for (const [display, country, ...aliases] of CITIES) {
  for (const a of aliases) {
    const pattern = a.split(' ').map(esc).join('[\\s.\\-]+');
    CITY_INDEX.push({ display, country, alias: a, re: new RegExp(`(?<![a-z0-9])${pattern}(?![a-z0-9])`, 'g') });
  }
}
CITY_INDEX.sort((x, y) => y.alias.length - x.alias.length);

const COUNTRY_INDEX = [];
for (const [code, aliases] of Object.entries(COUNTRY_ALIASES)) {
  for (const a of aliases) {
    COUNTRY_INDEX.push({ code, alias: a, re: new RegExp(`(?<![a-z0-9])${a.split(' ').map(esc).join('\\s+')}(?![a-z0-9])`, 'g') });
  }
}
COUNTRY_INDEX.sort((x, y) => y.alias.length - x.alias.length);

function findPlaces(folded, original) {
  const taken = [];
  const free = (s, e) => !taken.some((t) => s < t.end && e > t.start);
  const found = [];
  for (const c of CITY_INDEX) {
    c.re.lastIndex = 0;
    let m;
    while ((m = c.re.exec(folded))) {
      const start = m.index, end = start + m[0].length;
      if (!free(start, end)) continue;
      taken.push({ start, end });
      let country = c.country;
      // sufix de forma ", DE" / "(DE)" / "-DE" imediat după oraș
      const suf = original.slice(end, end + 8).match(/^\s*[,([/-]\s*([A-Z]{2})\b/);
      if (suf && COUNTRY_CODES.has(suf[1])) country = suf[1];
      found.push({ kind: 'city', start, end, city: c.display, country });
    }
  }
  for (const c of COUNTRY_INDEX) {
    c.re.lastIndex = 0;
    let m;
    while ((m = c.re.exec(folded))) {
      const start = m.index, end = start + m[0].length;
      if (!free(start, end)) continue;
      taken.push({ start, end });
      found.push({ kind: 'country', start, end, country: c.code });
    }
  }
  found.sort((a, b) => a.start - b.start);
  // „tecuci, jud. galati”: județul scris după o localitate precizează localitatea, nu e un loc separat
  return found.filter((p, i) => {
    if (p.kind !== 'city' || i === 0) return true;
    const prev = found[i - 1];
    return !(prev.kind === 'city' && p.start - prev.end <= 12 && /\bjud(?:etul|\.)?\s*$/.test(folded.slice(Math.max(0, p.start - 9), p.start)));
  });
}

const DEST_MARK = /(?:\bspre(?:\s+vama)?|\bcatre|\bde\s+preferat|\bpana\s+(?:la|in|langa)|\buntil|\btowards|\bheading(?:\s+to)?|\bto(?!\s+address)\b|destinatie\w*|destination\w*|descarcare\w*|unloading|livrare\w*|delivery|[-–—>→])\W*$/;
const ORIGIN_MARK = /(?:\bdin\s+zona(?:\s+de)?|\bin\s+zona|\bacum\s+in|\btrecere\s+prin|\bde\s+langa|\blanga|\bnear|\bfrom(?!\s+address)|\bdin|\bde\s+la|plecare\w*|\bplec\s+din|departing|leaving|incarcare\w*|incarc\w*|loading|pickup|pornire|\bma\s+aflu\s+in|\bsunt\s+in|aflat\w*\s+in|pozitie|locatie|\bajung\s+(?:in|la)|\bajunge\s+in|\bliber\w*\s+(?:in|la|din))\W*(?:\w+\W+)?$/;

function resolveRoute(places, folded, original, warnings) {
  const route = { from: null, to: null };
  // marcaje lângă fiecare loc (liniuța singură e separator de listă, nu „destinație”)
  const PUNCT_ONLY = /[-–—|>]\W*$/;
  places.forEach((p, i) => {
    const before = folded.slice(Math.max(0, p.start - 28), p.start);
    if (DEST_MARK.test(before)) p.mark = PUNCT_ONLY.test(before) ? 'chain' : 'd';
    else if (ORIGIN_MARK.test(before)) p.mark = 'o';
    else if (i > 0 && /\bla\W*$/.test(before)) p.mark = 'd';
  });
  const cities = places.filter((p) => p.kind === 'city');
  const countries = places.filter((p) => p.kind === 'country');

  const wordMarks = cities.some((p) => p.mark === 'o' || p.mark === 'd');
  const chained = cities.length >= 3 && !wordMarks;
  let from, to;
  if (chained) {
    from = cities[0];
    // traseu dus-întors („Deva - Timișoara - Deva”): destinația e ultima localitate diferită de plecare
    to = [...cities].reverse().find((p) => p.city !== from.city) || cities[cities.length - 1];
  } else {
    from = cities.find((p) => p.mark === 'o') || cities.find((p) => p.mark !== 'd') || null;
    to = cities.find((p) => p.mark === 'd' && p !== from)
      || cities.find((p) => p !== from && p.mark !== 'o' && p.start > (from ? from.start : -1))
      // plecarea marcată explicit („camionul este în zona Duisburg”) și localitățile de dinainte sunt destinațiile
      || (from && from.mark === 'o' ? cities.find((p) => p !== from && p.mark !== 'o' && p.start < from.start) : null)
      || null;
  }
  if (!from && to) { from = null; }
  route.from = from ? { city: from.city, country: from.country } : null;
  route.to = to ? { city: to.city, country: to.country } : null;

  // țări fără oraș (ex. "spre Germania")
  // „Polonia - Brașov”, „Olanda – România (Gorj) … Livrare în: Târgu Jiu”: o țară scrisă înaintea singurului oraș, fără marcaj
  // de destinație, iar orașul fără marcaj de plecare → țara e plecarea, orașul e destinația
  if (from && !to && from.mark !== 'o') {
    const c = countries.find((p) => p.start < from.start && p.mark !== 'd' && p.country !== from.country);
    if (c) { route.to = { city: from.city, country: from.country }; route.from = { city: '', country: c.country }; }
  }
  // „libere în Germania pt România – Sibiu-Buzău-București”: țara marcată ca plecare, scrisă înaintea primei localități nemarcate,
  // e locul de plecare; localitățile din altă țară urmează (altfel prima localitate ar fi luată drept plecare)
  if (from && from.mark !== 'o' && route.from && route.from.city === from.city) {
    const oc = countries.find((p) => p.mark === 'o' && p.start < from.start && p.country !== from.country);
    if (oc) {
      if (!route.to || !route.to.city || route.to.city === from.city) route.to = { city: from.city, country: from.country };
      route.from = { city: '', country: oc.country };
    }
  }
  // doar țări („Elveția/România”, „Belgium free platform to Romania”, „din Germania spre Italia”)
  if (!cities.length && countries.length) {
    const distinct = countries.filter((p, i) => countries.findIndex((q) => q.country === p.country) === i);
    const o = distinct.find((p) => p.mark === 'o') || distinct.find((p) => p.mark !== 'd');
    const d = distinct.find((p) => p.mark === 'd' && p !== o) || distinct.find((p) => p !== o && (!o || p.start > o.start));
    if (o && d) { route.from = { city: '', country: o.country }; route.to = { city: '', country: d.country }; }
    else if (d) route.to = { city: '', country: d.country };
    else if (o && o.mark === 'o') route.from = { city: '', country: o.country };
    else if (o) route.to = { city: '', country: o.country };
  }
  if (!route.to) {
    // o țară marcată ca plecare („din Germania”) nu poate fi destinația
    const c = countries.find((p) => p.mark === 'd')
      || countries.find((p) => p.mark !== 'o' && (!route.from || p.country !== route.from.country || p.start > (from?.start ?? 0)));
    if (c) route.to = { city: '', country: c.country };
  }
  if (!route.from && countries.length) {
    const c = countries.find((p) => p.mark === 'o' && p.country !== route.to?.country);
    if (c) route.from = { city: '', country: c.country };
  }
  // coduri de țară "RO-DE", "RO > DE", "spre DE"
  const rc = original.match(/\b([A-Z]{2})\s*(?:-|–|>|->|→|=>)\s*([A-Z]{2})\b/);
  if (rc && COUNTRY_CODES.has(rc[1]) && COUNTRY_CODES.has(rc[2])) {
    if (!route.from) route.from = { city: '', country: rc[1] };
    if (!route.to) route.to = { city: '', country: rc[2] };
  }
  if (!route.to) {
    const sp = original.match(/(?:\bspre|\bcatre|->|\bto)\s+([A-Z]{2})\b/);
    if (sp && COUNTRY_CODES.has(sp[1])) route.to = { city: '', country: sp[1] };
  }
  // coduri de județ: „Încărcare BN”, „PREDARE SM” (doar cu MAJUSCULE, imediat după cuvântul-cheie)
  const countyOf = (kwRe, fill) => {
    const re = new RegExp('\\b(?:' + kwRe + ')\\s+([a-z]{1,2})\\b', 'g');
    let m;
    while ((m = re.exec(folded))) {
      const at = m.index + m[0].length - m[1].length;
      const code = original.slice(at, at + m[1].length);
      if (code !== code.toUpperCase() || !COUNTY_SEATS[code]) continue;
      const seat = CITIES.find((c) => c[0] === COUNTY_SEATS[code]);
      if (seat && fill(seat)) return;
    }
  };
  countyOf('incarcare|ridicare|preluare', (seat) => { if (route.from && route.from.city) return false; route.from = { city: seat[0], country: seat[1] }; return true; });
  countyOf('predare|descarcare|livrare', (seat) => { if (route.to && route.to.city) return false; route.to = { city: seat[0], country: seat[1] }; return true; });
  if (cities.length > 2) warnings.push(`Am găsit ${cities.length} localități în text – verifică ruta.`);
  return route;
}

// ---------- telefon ----------
const PHONE_RES = [
  /(?:\+|00)\d{1,3}(?:[\s.\-()]*\d){8,12}/g,
  /(?<![\d])0?7(?:[\s.-]?\d){8}(?![\d])/g,
  /(?<![\d])0\d{9}(?![\d])/g,
];
function extractPhones(text) {
  const phones = [];
  let work = text;
  for (const re of PHONE_RES) {
    re.lastIndex = 0;
    let m;
    const hits = [];
    while ((m = re.exec(work))) hits.push({ start: m.index, end: m.index + m[0].length, raw: m[0].trim() });
    for (const h of hits.sort((a, b) => b.start - a.start)) {
      phones.push({ ...h, start: h.start, end: h.end });
      work = blank(work, h.start, h.end);
    }
  }
  phones.sort((a, b) => a.start - b.start);
  return { phones, cleaned: work };
}

// ---------- date ----------
const MONTHS = {
  ianuarie: 1, ian: 1, january: 1, jan: 1, februarie: 2, feb: 2, february: 2, martie: 3, mar: 3, march: 3,
  aprilie: 4, apr: 4, april: 4, mai: 5, may: 5, iunie: 6, iun: 6, june: 6, jun: 6,
  iulie: 7, iul: 7, july: 7, jul: 7, august: 8, aug: 8, septembrie: 9, sept: 9, sep: 9, september: 9,
  octombrie: 10, oct: 10, october: 10, noiembrie: 11, noi: 11, nov: 11, november: 11, decembrie: 12, dec: 12, december: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const WEEKDAYS = {
  duminica: 0, sunday: 0, sun: 0, luni: 1, monday: 1, mon: 1, marti: 2, tuesday: 2, tue: 2,
  miercuri: 3, wednesday: 3, wed: 3, joi: 4, thursday: 4, thu: 4, vineri: 5, friday: 5, fri: 5,
  sambata: 6, saturday: 6, sat: 6,
};

function resolveDate(day, month, yearStr, ref) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = ref.getFullYear();
  if (yearStr) {
    year = parseInt(yearStr, 10);
    if (year < 100) year += 2000;
  }
  let d = new Date(year, month - 1, day);
  if (d.getMonth() !== month - 1) return null;
  if (!yearStr) {
    const refDay = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
    if (d < new Date(refDay.getTime() - 30 * 864e5)) d = new Date(year + 1, month - 1, day);
  }
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
const addDaysISO = (ref, n) => {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + n);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
};

function extractDates(folded, ref) {
  const found = [];
  let work = folded;
  const take = (re, fn) => {
    re.lastIndex = 0;
    let m;
    const hits = [];
    while ((m = re.exec(work))) hits.push({ m, index: m.index, len: m[0].length });
    for (const h of hits) {
      const r = fn(h.m);
      if (r) {
        for (const x of Array.isArray(r) ? r : [r]) found.push({ date: x, index: h.index });
        work = blank(work, h.index, h.index + h.len);
      }
    }
  };
  // 12-13 dec
  take(new RegExp(`\\b(\\d{1,2})\\s*[-/]\\s*(\\d{1,2})\\s*(${MONTH_RE})\\b`, 'g'), (m) => {
    const mo = MONTHS[m[3]];
    const a = resolveDate(+m[1], mo, null, ref), b = resolveDate(+m[2], mo, null, ref);
    return a && b ? [a, b] : null;
  });
  // December 8, 2026  / December 8th
  take(new RegExp(`\\b(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'g'), (m) => resolveDate(+m[2], MONTHS[m[1]], m[3], ref));
  // 12 dec / 12 decembrie 2026 / 8 December 2026
  take(new RegExp(`\\b(\\d{1,2})\\s*\\.?\\s*(${MONTH_RE})\\b(?:\\s*(\\d{4}))?`, 'g'), (m) => resolveDate(+m[1], MONTHS[m[2]], m[3], ref));
  // 12.12 / 12.12.2026 / 12/12 (nu 22.5 t, nu 1.500)
  take(/(?<![\d.,/])(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?![\d])(?!\s*(?:t\b|to\b|tone|kg|mc|m3|eur|€|lei|ron|pal))/g, (m) => resolveDate(+m[1], +m[2], m[3], ref));
  // cuvinte relative
  take(/\b(poimaine|poim\b|day\s+after\s+tomorrow)\b/g, () => addDaysISO(ref, 2));
  take(/\b(maine|tomorrow)\b/g, () => addDaysISO(ref, 1));
  take(/\b(azi|astazi|acum|imediat|today|tonight)\b/g, () => addDaysISO(ref, 0));
  // zile ale săptămânii (următoarea apariție)
  take(new RegExp(`\\b(${Object.keys(WEEKDAYS).join('|')})\\b`, 'g'), (m) => {
    const target = WEEKDAYS[m[1]];
    const diff = (target - ref.getDay() + 7) % 7 || 7;
    return addDaysISO(ref, diff);
  });
  found.sort((a, b) => a.index - b.index);
  return found;
}

// ---------- tip vehicul ----------
const VEHICLE_RULES = [
  ['frigorific', /(?<![a-z])(frigo\w*|termo\w*|thermo\w*|reefer|refrigerat\w*|izoterm\w*|agabaritic frig)(?![a-z])/],
  ['cisterna', /(?<![a-z])(cisterna\w*|tanc|autocisterna|tanker)(?![a-z])/],
  ['basculanta', /(?<![a-z])(basculant\w*|tipper|dumper|dump\s?truck|bena)(?![a-z])/],
  ['container', /(?<![a-z])(container\w*|conteiner\w*|40\s?ft|20\s?ft|40\s?hc)(?![a-z])/],
  ['platforma', /(?<![a-z])(platforma\w*|platform\w*|flatbed|low\s?loader|lowbed|lowboy|trailer platforma|agabarit\w*|podea joasa)(?![a-z])/],
  ['autoutilitara', /(?<![a-z])(autoutilitar\w*|3[.,]5\s?t|3[.,]5\s?to|sprinter|microbuz|utilitara|transit|ducato|master)(?![a-z])/],
  ['duba', /(?<![a-z])(duba\w*|box(?:\s?truck)?|furgon\w*|\bvan\b|camioneta|decker)(?![a-z])/],
  ['prelata', /(?<![a-z])(prelat\w*|tir|tautliner|curtain\s?sider|curtain\w*|semiremorca|autotren|mega|jumbo|ciocnit)(?![a-z])/],
];
function detectVehicle(folded) {
  for (const [id, re] of VEHICLE_RULES) if (re.test(folded)) return id;
  return '';
}

// ---------- tip anunț ----------
const TRUCK_PATTERNS = [
  [3, /(?<![a-z])(camion|tir|masina|duba|autotren|frigo|prelata|platforma)\w*\s+(?:este\s+)?(?:liber|disponibil)/],
  [3, /(?<![a-z])(free|empty|available)\s+(?:truck|lorry|trailer|platform|van|capacity)/],
  [3, /\bcaut\s+(?:\w+\s+)?(?:incarcatur|marfa|retur|curse|cursa)/],
  [3, /\blooking\s+for\s+(?:freight|load|cargo|a\s+load)/],
  [3, /\bofer\s+(?:transport|camion|capacitate|masina|tir)/],
  [3, /\bam\s+(?:un\s+)?(?:camion|tir|masina|duba|autotren|frigo|prelata|platforma)/],
  [2, /(?<![a-z])(?:liber|libera|disponibil|disponibila)(?![a-z])/],
  [2, /(?<![a-z])retur(?![a-z])/],
  [1, /\bcapacitate\b/],
];
const LOAD_PATTERNS = [
  [3, /\bcaut\s+(?:un\s+|o\s+)?(?:camion|tir|masina|duba|transportator|transport|frigo|prelata|platforma|basculanta|cisterna|autoutilitara|autotren)/],
  [3, /\b(?:looking\s+for|need(?:s)?)\s+(?:a\s+)?(?:truck|lorry|trailer|platform|transport|transportation)/],
  [3, /\bofer\s+(?:incarcatur|marfa|cursa|curse)/],
  [3, /\bam\s+(?:de\s+transportat|de\s+dus|incarcatur|marfa)/],
  [3, /\b(?:este\s+de\s+dus|e\s+de\s+dus|to\s+be\s+transported)\b/],
  [2, /\bde\s+transportat\b/],
  [2, /\bnecesit\w*\b/],
  [2, /(?<![a-z])(?:marfa|incarcatura)\s+(?:de|din|la|paletizata|generala|ambalata)/],
  [1, /(?<![a-z])(?:marfa|incarcatura|paletizat\w*|greutate|gabarit)(?![a-z])/],
];
function detectKind(folded, hasWeightOrPallets) {
  let t = 0, l = hasWeightOrPallets ? 1 : 0;
  for (const [w, re] of TRUCK_PATTERNS) if (re.test(folded)) t += w;
  for (const [w, re] of LOAD_PATTERNS) if (re.test(folded)) l += w;
  return { kind: t > l ? 'truck' : 'load', t, l };
}

// ---------- preț ----------
function extractPrice(folded, warnings) {
  if (/\b(negociabil|negociabila|nego|de negociat|oferta|la oferta)\b/.test(folded)) {
    // poate exista și un preț; verificăm mai jos, dar negociabil are prioritate dacă nu există sumă
  }
  const perKm = folded.match(/(\d[\d.,]*)\s*(?:€|eur|euro)?\s*\/\s*km/);
  const cleaned = perKm ? blank(folded, perKm.index, perKm.index + perKm[0].length) : folded;
  if (perKm) warnings.push(`Tarif pe km menționat (${perKm[0].trim()}) – nu a fost folosit ca preț total.`);
  let m = cleaned.match(/(\d[\d.,]*)\s*(?:€|eur\b|euro\b|euros\b)/);
  if (!m) m = cleaned.match(/(?:€|eur\b|euro\b)\s*(\d[\d.,]*)/);
  if (!m) {
    const k = cleaned.match(/(?:pret|tarif|plata|suma|buget)\w*\s*[:=-]?\s*(\d[\d.,]*)\s*(ron|lei|eur|euro|€)?/);
    if (k) {
      if (k[2] === 'ron' || k[2] === 'lei') {
        warnings.push(`Preț în RON (${k[1]}) – câmpul de preț este în EUR; lasă gol sau convertește.`);
        return null;
      }
      m = k;
    }
  }
  if (!m) return null;
  const n = parseNum(m[1].replace(/[.,]$/, ''));
  return n && n >= 20 && n <= 100000 ? Math.round(n) : null;
}

// ---------- câmpuri numerice ----------
function extractWeight(folded) {
  const re = /(\d{1,6}(?:[.,]\d{1,3})?)\s*(tone|tona|tonne|tonnes|to|t|kg|kgs|kilograme|kilo)(?![a-z])/g;
  let m;
  while ((m = re.exec(folded))) {
    const n = parseNum(m[1]);
    if (n == null) continue;
    const unit = m[2];
    const tons = /^(kg|kgs|kilograme|kilo)$/.test(unit) ? n / 1000 : n;
    if (tons > 0 && tons <= 100) return Math.round(tons * 100) / 100;
  }
  const g = folded.match(/(?:greutate|tonaj|capacitate|masa)\w*\s*[:=-]?\s*(\d{1,6}(?:[.,]\d{1,3})?)(?![\d])/);
  if (g) {
    const n = parseNum(g[1]);
    if (n != null) return n <= 40 ? n : Math.round(n / 10) / 100;
  }
  return null;
}
function extractPallets(folded) {
  let m = folded.match(/(\d{1,3})\s*(?:x\s*)?(?:europalet\w*|palet\w*|pallet\w*|pal|plt|pls|euro\s+pal\w*)(?![a-z])/);
  if (!m) m = folded.match(/(?:palet\w*|pallet\w*|europalet\w*)\s*[:=-]?\s*(\d{1,3})(?![\d.,])/);
  return m ? parseInt(m[1], 10) : null;
}
function extractVolume(folded) {
  const m = folded.match(/(\d{1,3}(?:[.,]\d+)?)\s*(?:mc|m3|m³|cbm|metri\s+cubi)(?![a-z])/);
  return m ? parseNum(m[1]) : null;
}

// ---------- nume contact ----------
const NAME_STOP = new Set(['tel', 'telefon', 'contact', 'sunati', 'suna', 'sunam', 'whatsapp', 'wa', 'nr', 'numar', 'mobil', 'phone', 'pret', 'info', 'informatii', 'relatii', 'detalii', 'la', 'cu', 'si', 'sau', 'ofer', 'caut', 'dispecer', 'disponibil', 'urgent', 'mesaj', 'privat', 'pm', 'scrieti', 'apel', 'apelati']);
function extractName(original, phoneStart, phoneEnd) {
  if (phoneStart == null) return '';
  const before = nameFrom(original, phoneStart);
  if (before) return before;
  // nume după număr: "0700 000 302 Marius" / "- Raluca"
  const m = original.slice(phoneEnd, phoneEnd + 30).match(/^[\s:,\-–|(]*(\p{Lu}[\p{L}'-]{2,})(?:\s+(\p{Lu}[\p{L}'-]{2,}))?/u);
  if (m) {
    const parts = [m[1], m[2]].filter((x) => x && !NAME_STOP.has(fold(x)) && !PLACE_WORD.has(fold(x)));
    const ok = [];
    for (const x of parts) { if (/^[\p{L}'-]+$/u.test(x)) ok.push(x); else break; }
    if (ok.length) return titleCase(ok.join(' '));
  }
  return '';
}
function nameFrom(original, phoneStart) {
  const tail = original.slice(Math.max(0, phoneStart - 40), phoneStart);
  const tokens = tail.split(/[\s:,.\-–|/()]+/).filter(Boolean);
  const out = [];
  for (let i = tokens.length - 1; i >= 0 && out.length < 3; i--) {
    const t = tokens[i];
    if (t.length < 3 || NAME_STOP.has(fold(t)) || !/^\p{Lu}/u.test(t) || !/^[\p{L}'-]+$/u.test(t) || PLACE_WORD.has(fold(t))) break;
    out.unshift(t);
  }
  return out.length ? titleCase(out.join(' ')) : '';
}
const PLACE_WORD = new Set(CITIES.flatMap((c) => c.slice(2)));

// ---------- API principal ----------
export function parseFacebookPost(text, opts = {}) {
  const warnings = [];
  const original = String(text || '').replace(/\r/g, '');
  const ref = opts.postedAt && !Number.isNaN(Date.parse(opts.postedAt)) ? new Date(opts.postedAt) : new Date();

  // 1) telefon
  const { phones, cleaned } = extractPhones(original);
  const foldedAll = fold(cleaned);

  // 2) valori numerice
  const weight = extractWeight(foldedAll);
  const pallets = extractPallets(foldedAll);
  const volume = extractVolume(foldedAll);
  const price = extractPrice(foldedAll, warnings);
  const vehicleType = detectVehicle(foldedAll);

  // 3) tip anunț
  const kind = opts.kind === 'load' || opts.kind === 'truck' ? opts.kind : detectKind(foldedAll, weight != null || pallets != null).kind;

  // 4) rută
  const places = findPlaces(foldedAll, cleaned);
  const route = resolveRoute(places, foldedAll, cleaned, warnings);

  // 5) date (greutatea/paleții/prețul nu intră: sunt filtrate prin lookahead)
  const dates = extractDates(foldedAll, ref);
  let d1 = '', d2 = '';
  if (dates.length) {
    const near = (idx) => foldedAll.slice(Math.max(0, idx - 22), idx);
    const unloadIdx = dates.findIndex((d) => /(descarcare|livrare|pana\s+(?:pe|la|in)?|ajung\w*|sosire)\W*(?:\w+\W+)?$/.test(near(d.index)));
    if (unloadIdx > 0 || (unloadIdx === 0 && dates.length > 1)) {
      d2 = dates[unloadIdx].date;
      d1 = (dates.find((_, i) => i !== unloadIdx) || {}).date || '';
    } else if (unloadIdx === 0 && dates.length === 1) {
      d2 = dates[0].date;
    } else {
      d1 = dates[0].date;
      d2 = dates[1]?.date || '';
    }
    if (d1 && d2 && d2 < d1) [d1, d2] = [d2, d1];
  }

  const phone = phones[0]?.raw || '';
  if (phones.length > 1) warnings.push(`Mai multe numere de telefon: ${phones.slice(1).map((p) => p.raw).join(', ')} (s-a folosit primul).`);
  const contactName = extractName(cleaned, phones[0]?.start, phones[0]?.end) || (opts.author || '').trim();

  const notes = original.replace(/\s+/g, ' ').trim().slice(0, 600);

  let fields, required;
  if (kind === 'load') {
    fields = {
      fromCity: route.from?.city || '', fromCountry: route.from?.country || '',
      toCity: route.to?.city || '', toCountry: route.to?.country || '',
      loadDate: d1, unloadDate: d2,
      weight: weight ?? '', volume: volume ?? '', pallets: pallets ?? '',
      vehicleType, price: price ?? null,
      contactName, phone, notes,
    };
    required = { fromCity: fields.fromCity, toCity: fields.toCity, loadDate: d1, weight: weight, vehicleType, phone };
  } else {
    fields = {
      locCity: route.from?.city || '', locCountry: route.from?.country || '',
      destCity: route.to ? route.to.city || (route.to.country ? COUNTRY_DISPLAY[route.to.country] : '') : '',
      destCountry: route.to?.country || '',
      availDate: d1,
      vehicleType, capacity: weight ?? '', pallets: pallets ?? '', volume: volume ?? '',
      contactName, phone, notes,
    };
    required = { locCity: fields.locCity, availDate: d1, vehicleType, capacity: weight, phone };
  }
  const missing = Object.entries(required).filter(([, v]) => v === '' || v == null || v === false).map(([k]) => k);
  const total = Object.keys(required).length;
  const confidence = Math.round(((total - missing.length) / total) * 100) / 100;
  if (!/\d/.test(original)) warnings.push('Textul nu conține cifre – probabil nu e un anunț complet.');

  return { kind, fields, missing, warnings, confidence };
}

export const REQUIRED_LABELS = {
  fromCity: 'oraș încărcare', toCity: 'oraș descărcare', loadDate: 'data încărcării', weight: 'greutate',
  vehicleType: 'tip vehicul', phone: 'telefon', locCity: 'locația curentă', availDate: 'disponibilitate', capacity: 'capacitate',
};
