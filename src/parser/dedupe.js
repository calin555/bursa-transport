// Deduplicare între grupuri: aceeași cursă postată de aceeași persoană în mai multe grupuri Facebook
// (sau în română + varianta tradusă automat în engleză) apare o singură dată în feed.
// Duplicate = același tip și:
//   a) același text normalizat (fără diacritice, punctuație, emoji, mențiuni „shared”/„auto-translated”), sau
//   b) același telefon (dacă există) + aceeași rută, la cel mult 7 zile distanță, sau
//   c) același autor (dacă există și nu e anonim) + aceeași rută, la cel mult 7 zile distanță.
// Rute diferite ale aceluiași autor/telefon NU se unesc (în afară de text identic).
// Câmpurile phone/author există doar în timpul importului (înainte de publicFeedEntry); în fișierul public lipsesc,
// deci acolo rămân regulile de text (și amprentele salvate, dacă există).

const DAY = 864e5;
const WINDOW_MS = 7 * DAY;
const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };

export const foldText = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const textOf = (e) => e.text || e.sourceText || e.notes || '';

export function textFingerprint(text) {
  return foldText(text)
    .replace(/\((?:shared from group|auto-translated by facebook|text truncated)[^)]*\)/g, ' ')
    .replace(/\[shared\]/g, ' ')
    .replace(/\[contact ascuns\]/g, ' ')
    .replace(/(?:\+|00)?\d[\d\s.\-()]{7,16}\d/g, ' ')   // telefoanele (text brut) vs „[contact ascuns]” (fișier public)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length < 9) return '';
  return d.slice(-9);
}
// Telefoanele normalizate (ultimele 9 cifre) dintr-un text brut, pentru amprente (vezi scripts/fb-hash.mjs)
export function rawPhonesOf(text, phone) {
  const out = new Set();
  const add = (p) => { const n = normPhone(p); if (n) out.add(n); };
  add(phone);
  for (const m of String(text || '').matchAll(/(?:\+|00)?\d[\d\s.\-()]{7,16}\d/g)) {
    if (/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(m[0].trim())) continue;
    add(m[0]);
  }
  return [...out];
}
function phonesOf(e) {
  const out = new Set();
  const add = (p) => { const n = normPhone(p); if (n) out.add(n); };
  // amprente salvate în fișierul public (fără telefon în clar): „phoneHash” = până la 3 valori separate prin virgulă
  for (const h of String(e.phoneHash || '').split(',')) if (h) out.add('h:' + h);
  add(e.phone);
  // din textul brut (înainte de mascare); în fișierul public telefoanele sunt deja „[contact ascuns]”
  for (const m of String(textOf(e) || '').matchAll(/(?:\+|00)?\d[\d\s.\-()]{7,16}\d/g)) {
    if (/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(m[0].trim())) continue;
    add(m[0]);
  }
  return out;
}

export function normAuthor(a) {
  const n = foldText(a).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!n || /^(anonymous participant|participant anonim|anonymous|anonim)$/.test(n)) return '';
  return n;
}

// „Saturday, December 12, 2026 at 6:29 PM” (ora României) → ms; altfel Date.parse
export function postedMs(s) {
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return t;
  const m = String(s || '').match(/([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})(?:\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (!m || MONTHS[m[1].toLowerCase()] == null) return NaN;
  let h = Number(m[4] || 0);
  if (m[6]) { const pm = m[6].toUpperCase() === 'PM'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
  // ora locală din România: aproximăm cu UTC+2 (iarna); suficient pentru fereastra de 7 zile și vechime
  return Date.UTC(Number(m[3]), MONTHS[m[1].toLowerCase()], Number(m[2]), h - 2, Number(m[5] || 0));
}

const routeOf = (e) => (e.type === 'truck' || e.kind === 'truck'
  ? [e.locCity || e.locCountry, e.destCity || e.destCountry]
  : [e.fromCity || e.fromCountry, e.toCity || e.toCountry]).map((x) => foldText(x).trim()).join('>');
const typeOf = (e) => e.type || e.kind || '';
const originParts = (e) => [foldText(e.locCity || e.fromCity || '').trim(), foldText(e.locCountry || e.fromCountry || '').trim()];
// aceeași origine: aceeași țară și, dacă ambele au localitate, aceeași localitate (un camion fără localitate precisă e „în țara X”)
const sameOrigin = (a, b) => {
  const [ca, ka] = originParts(a), [cb, kb] = originParts(b);
  return !!(ka || ca) && ka === kb && (!ca || !cb || ca === cb);
};

const EN_WORDS = /\b(the|and|for|from|looking|free|loading|unloading|tomorrow|with|have|need|available)\b/g;
const RO_WORDS = /\b(si|sau|pentru|din|spre|caut|libera|liber|incarcare|descarcare|maine|transport|marfa|rog|avem|plec|pana)\b/g;
export function isAutoTranslated(e) {
  if (e.autoTranslated === true) return true;
  return /auto-translated by facebook|\(translated by facebook|see original/i.test(String(textOf(e) || ''));
}
export function looksEnglish(e) {
  const t = foldText(textOf(e));
  const en = (t.match(EN_WORDS) || []).length, ro = (t.match(RO_WORDS) || []).length;
  return en > ro && en >= 2;
}
export function looksRomanian(e) {
  const t = foldText(textOf(e));
  const ro = (t.match(RO_WORDS) || []).length, en = (t.match(EN_WORDS) || []).length;
  // diacriticele singure nu dovedesc nimic: un text englezesc poate conține nume de orașe românești (Caransebeși)
  if (/[șşțţăîâ]/i.test(String(textOf(e) || '')) && !looksEnglish(e)) return true;
  return ro > en;
}
// text în altă limbă decât româna originală: tradus automat de Facebook sau scris/tradus în engleză
export function isForeignLanguage(e) {
  return isAutoTranslated(e) || looksEnglish(e);
}

function completeness(e) {
  let s = 0;
  // telefonul e vizibil doar în textul brut; în fișierul public e „[contact ascuns]” – tratăm la fel, ca alegerea să nu oscileze între importuri
  if (phonesOf(e).size || /\[contact ascuns\]/.test(String(textOf(e) || ''))) s += 1;
  if (e.weight || e.capacity) s += 1;
  const cities = e.type === 'truck' ? [e.locCity, e.destCity] : [e.fromCity, e.toCity];
  s += cities.filter(Boolean).length;
  if (e.loadDate || e.availDate) s += 0.5;
  if (e.vehicleType) s += 0.5;
  const clean = String(textOf(e) || '').replace(/\((?:shared from group|auto-translated by facebook|text truncated)[^)]*\)/gi, ' ').trim();
  s += Math.min(clean.length, 600) / 600;
  if (/^\s*\(shared from group/i.test(String(textOf(e) || ''))) s -= 0.1; // copie „shared” – preferăm originalul
  return s;
}

// > 0 dacă a e preferat față de b
export function comparePreference(a, b) {
  const lang = (e) => (isAutoTranslated(e) ? -2 : looksEnglish(e) ? -1 : looksRomanian(e) ? 1 : 0);
  if (lang(a) !== lang(b)) return lang(a) - lang(b);
  const ca = completeness(a), cb = completeness(b);
  if (Math.abs(ca - cb) > 0.05) return ca - cb;
  return (postedMs(a.postedAt) || 0) - (postedMs(b.postedAt) || 0);
}

export function isDuplicate(a, b) {
  if (typeOf(a) !== typeOf(b)) return false;
  const fa = textFingerprint(textOf(a)), fb = textFingerprint(textOf(b));
  if (fa && fa.length >= 20 && fa === fb) return true;
  // una e versiunea prescurtată a celeilalte (ex. text trunchiat de Facebook)
  if (fa.length >= 60 && fb.length >= 60 && (fa.startsWith(fb) || fb.startsWith(fa))) return true;
  const truck = typeOf(a) === 'truck';
  // camion liber: aceeași persoană în același loc = aceeași disponibilitate (destinațiile din text variază), în max. 3 zile
  if (truck ? !sameOrigin(a, b) : routeOf(a) !== routeOf(b)) return false;
  const ta = postedMs(a.postedAt), tb = postedMs(b.postedAt);
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && Math.abs(ta - tb) > (truck ? 3 * DAY : WINDOW_MS)) return false;
  const pa = phonesOf(a), pb = phonesOf(b);
  for (const p of pa) if (pb.has(p)) return true;
  const aa = normAuthor(a._author ?? a.author), ab = normAuthor(b._author ?? b.author);
  if (aa && aa === ab) return true;
  if (a.authorHash && a.authorHash === b.authorHash) return true;
  return false;
}

// Păstrează ordinea inițială; pentru fiecare grup de duplicate rămâne intrarea preferată.
export function dedupeFeed(entries) {
  const list = (entries || []).filter(Boolean);
  const parent = list.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (find(i) !== find(j) && isDuplicate(list[i], list[j])) parent[find(j)] = find(i);
    }
  }
  const groups = new Map();
  list.forEach((e, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  const winners = new Set();
  const removed = [];
  for (const idx of groups.values()) {
    let best = idx[0];
    for (const i of idx.slice(1)) {
      const c = comparePreference(list[i], list[best]);
      // egalitate perfectă → id mai mic, ca rezultatul să nu depindă de ordinea intrărilor
      if (c > 0 || (c === 0 && String(list[i].id || '') < String(list[best].id || ''))) best = i;
    }
    winners.add(best);
    for (const i of idx) if (i !== best) removed.push({ removed: list[i], kept: list[best] });
  }
  return { kept: list.filter((_, i) => winners.has(i)), removed };
}
