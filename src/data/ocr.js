// OCR în browser (tesseract.js, încărcat doar la cerere). Imaginea NU pleacă de pe dispozitiv pentru OCR;
// se descarcă doar modelul de limbă. Rezultatul e o PRECOMPLETARE pe care utilizatorul o verifică și o confirmă.
import { parseMrz, todayIso } from './mrz';

// ---- motorul OCR (tesseract.js, încărcat doar la cerere) ----
let workerP = null;
async function worker() {
  if (!workerP) {
    workerP = import('tesseract.js').then(({ createWorker }) => createWorker(['ron', 'eng'])).catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

// ---- imagine → canvas (orientare EXIF + rotire + reducere) ----
// Telefoanele salvează adesea poza „pe o parte” (fie cu eticheta EXIF, fie fără). EXIF-ul îl aplică browserul la decodare;
// rotirea fără etichetă o detectăm încercând 0/90/270/180°. Reducem imaginea (max. ~1600 px) ca să meargă repede pe telefon.
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* browser vechi: încearcă și fără opțiune */ }
    try { return await createImageBitmap(file); } catch { /* cade pe <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}
const dims = (src) => ({ w: src.naturalWidth || src.width, h: src.naturalHeight || src.height });
export function toCanvas(src, rot, maxSide) {
  const { w, h } = dims(src);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.round(w * k), ch = Math.round(h * k);
  const c = document.createElement('canvas');
  const swap = rot === 90 || rot === 270;
  c.width = swap ? ch : cw; c.height = swap ? cw : ch;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((rot * Math.PI) / 180);
  g.drawImage(src, -cw / 2, -ch / 2, cw, ch);
  return c;
}
function cropBottom(canvas, frac, upTo) {
  // + margine albă: Tesseract pierde adesea primele caractere ale rândurilor lipite de marginea imaginii
  const h = Math.round(canvas.height * frac), y = canvas.height - h;
  const k = Math.min(2, upTo / canvas.width);
  const m = 24;
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k) + 2 * m; c.height = Math.round(h * k) + 2 * m;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, y, canvas.width, h, m, m, Math.round(canvas.width * k), Math.round(h * k));
  return c;
}
function wordsOf(data) {
  if (Array.isArray(data?.words) && data.words.length) return data.words;
  const out = [];
  for (const b of data?.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) out.push(w);
  return out;
}
// „câte litere sigure a citit”: mare când orientarea e bună, aproape zero când textul e pe o parte / cu capul în jos
const goodChars = (data) => wordsOf(data).reduce((n, w) => { const t = String(w.text || '').replace(/[^A-Za-zĂÂÎȘȚŞŢăâîșțşţ]/g, ''); return n + (w.confidence >= 60 && t.length >= 3 ? t.length : 0); }, 0);

const MRZ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
async function recognizeMrz(w, canvas) {
  // MRZ-ul e la baza actului: decupăm ultimele ~40%, mărim și citim doar cu alfabetul MRZ
  await w.setParameters({ tessedit_char_whitelist: MRZ_CHARS, tessedit_pageseg_mode: '6', preserve_interword_spaces: '0' });
  try {
    const { data } = await w.recognize(cropBottom(canvas, 0.4, 1800));
    return String(data?.text || '');
  } finally {
    // revenim la valorile cu care pornește motorul (TessBaseAPI: PSM 6 = bloc unic), NU la 3 (implicitul din linia de comandă):
    // cu 3, scanările următoare din aceeași pagină citeau mai slab pozele de telefon
    await w.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '6' });
  }
}

// Returnează textul citit (zona vizuală + zona MRZ). onProgress(msg) e opțional.
// Mesajele de eroare ajung direct la utilizator: le traducem în română, fără detalii tehnice ale bibliotecii.
export const OCR_ERR = {
  notImage: 'Citirea automată funcționează doar pe fotografii (JPG, PNG, WebP). Pentru PDF, completează câmpurile manual.',
  decode: 'Nu pot deschide această poză în browser (ex. format HEIC de pe iPhone). Alege o poză JPG/PNG sau completează câmpurile manual.',
  engine: 'Nu am putut porni citirea automată (verifică conexiunea la internet). Poți completa câmpurile manual.',
  read: 'Citirea automată nu a funcționat pentru această poză. Completează câmpurile manual sau încearcă o poză mai clară.',
};
const fail = (msg, cause) => { try { console.warn('[ocr]', cause); } catch { /* */ } return new Error(msg); };

// Un singur motor OCR pentru toată pagina: dacă utilizatorul alege altă poză în timpul citirii, scanările rulează pe rând
// (altfel parametrii setați pentru MRZ de o scanare ar strica textul citit de cealaltă).
let queue = Promise.resolve();
export function ocrImage(file, onProgress) {
  const job = queue.then(() => ocrImageNow(file, onProgress));
  queue = job.catch(() => {});
  return job;
}
async function ocrImageNow(file, onProgress) {
  if (!file || !/^image\//.test(file.type)) throw new Error(OCR_ERR.notImage);
  const say = (m) => { try { onProgress?.(m); } catch { /* ignorat */ } };
  let src;
  try { src = await decode(file); } catch (e) { throw fail(OCR_ERR.decode, e); }
  let w;
  try { w = await worker(); } catch (e) { src.close?.(); throw fail(OCR_ERR.engine, e); }
  try {
    // 1) orientare: încercare rapidă (imagine mică) pe 0°, apoi 90°, 270°, 180° până apare text clar
    let rot = 0, bestScore = -1;
    for (const r of [0, 90, 270, 180]) {
      say(r === 0 ? 'Citesc documentul…' : 'Rotesc și recitesc documentul…');
      const { data } = await w.recognize(toCanvas(src, r, 700), {}, { blocks: true });
      const sc = goodChars(data);
      if (sc > bestScore) { bestScore = sc; rot = r; }
      if (sc >= 60) break;
    }
    // 2) citire completă pe orientarea aleasă
    say('Citesc datele din act…');
    const full = toCanvas(src, rot, 1600);
    const { data } = await w.recognize(full);
    let text = String(data?.text || '');
    // 3) MRZ: dacă nu e deja valid în textul general, citim separat banda de jos
    if (!parseMrz(text)?.confident) {
      say('Citesc zona codificată (MRZ)…');
      try { text += '\n' + (await recognizeMrz(w, full)); } catch { /* rămâne textul vizual */ }
    }
    return text;
  } catch (e) { throw fail(OCR_ERR.read, e); } finally { src.close?.(); }
}

const DATE_RE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g;
function dates(text) {
  const out = [];
  for (const m of text.matchAll(DATE_RE)) {
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y > 1990 && y < 2100) out.push(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return out;
}
const latestFuture = (ds) => ds.filter((d) => d >= todayIso()).sort().pop() || '';
const latestAny = (ds) => ds.slice().sort().pop() || '';

const UP = /^[A-ZĂÂÎȘȚŞŢ][A-ZĂÂÎȘȚŞŢ' -]{1,38}$/;
const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ȘŞ]/g, 'S').replace(/[ȚŢ]/g, 'T');
// nume din zona vizuală: valoarea stă lângă eticheta „Nume/Nom/Last name” sau „Prenume/Prenom/First name”
function visualName(t) {
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const find = (re) => {
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) return '';
    for (const j of [i - 1, i + 1]) { const c = (lines[j] || '').toUpperCase(); if (UP.test(c) && !/\//.test(c)) return c; }
    return '';
  };
  const last = find(/(?:^|\/)\s*last\s*name/i), first = find(/(?:^|\/)\s*first\s*name/i);
  return last && first ? `${last} ${first}` : '';
}
// numele din MRZ nu are diacritice; dacă același cuvânt apare cu diacritice în zona vizuală, îl folosim pe acela
function withDiacritics(name, t) {
  const words = (t.match(/[A-Za-zĂÂÎȘȚŞŢăâîșțşţ]{2,}/g) || []).map((w) => w.toUpperCase());
  return name.split(' ').map((tok) => words.find((w) => w !== tok && strip(w) === tok) || tok).join(' ');
}
const docTypeFromText = (up) => (/PA[SȘ]APORT|PASSPORT/.test(up) ? 'Pașaport' : /CARTE\s+DE\s+IDENTITATE|IDENTITY\s+CARD|CARTE\s+D.IDENTIT/.test(up) ? 'Carte de identitate' : /PERMIS\s+DE\s+CONDUCERE|DRIVING\s+LICEN/.test(up) ? 'Permis de conducere' : '');

// extrage câmpurile pentru fiecare pas; câmpurile negăsite rămân goale
export function extractFields(step, text) {
  const t = String(text || '').replace(/\r/g, '');
  const up = t.toUpperCase();
  const f = {};
  const all = dates(t);
  const vu = step === 'representative' ? '' : latestFuture(all);
  if (vu) f.valid_until = vu;
  if (step === 'representative') {
    const mrz = parseMrz(t);
    if (mrz?.confident) {
      // MRZ cu cifre de control valide: sursa cea mai sigură
      f.full_name = withDiacritics(mrz.fullName, t);
      if (mrz.documentType) f.document_type = mrz.documentType;
      f.valid_until = mrz.expiry;
      f.mrz = 'ok';
    } else {
      // fără MRZ valid: textul vizual (valoare nesigură, o confirmă utilizatorul)
      const range = t.match(/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*[-–—]\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
      const rd = range ? dates(range[0].replace(/^[^-–—]*[-–—]/, '')) : [];
      const exp = rd[0] || latestAny(all);
      if (exp) f.valid_until = exp;
      const dt = docTypeFromText(up);
      if (dt) f.document_type = dt;
      const old = up.replace(/\s/g, '').match(/IDROU([A-Z]+)<<([A-Z<]+)/);
      if (old) f.full_name = `${old[1]} ${old[2].replace(/<+/g, ' ').trim()}`.trim();
      else { const vn = visualName(t); if (vn) f.full_name = vn; }
      if (f.full_name) f.full_name = withDiacritics(f.full_name, t);
    }
    const ser = up.match(/SERIA\s*([A-Z]{2})\s*NR\.?\s*(\d{6})/);
    if (ser) f.document_series = `${ser[1]} ***${ser[2].slice(-3)}`;   // minimizare: doar ultimele 3 cifre
  }
  if (step === 'licence') {
    const lic = up.match(/(?:LICEN[TȚ]A|LICENCE|LIZENZ)[^\n]{0,40}?(?:NR\.?|NO\.?|N°)\s*[:.]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/) || up.match(/\b(\d{4,8}\/\d{4})\b/);
    if (lic) f.number = lic[1];
  }
  if (step === 'cmr') {
    const pol = up.match(/(?:POLI[TȚ]A|POLICY)[^\n]{0,30}?(?:NR\.?|NO\.?|NUM[AĂ]R|SERIA)\s*[:.]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/);
    if (pol) f.policy = pol[1];
    const lim = up.match(/(\d{1,3}(?:[.\s]\d{3})+|\d{5,7})\s*(?:EUR|€)/);
    if (lim) f.limit_eur = lim[1].replace(/[.\s]/g, '');
    const ins = t.match(/\b([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+){0,3})\s+(?:Asigur[aă]ri|Insurance|Reasigurare|Vienna|S\.?A\.?)/);
    if (ins) f.insurer = ins[0].slice(0, 80);
  }
  return f;
}
