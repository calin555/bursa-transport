// OCR în browser (tesseract.js, încărcat doar la cerere). Imaginea NU pleacă de pe dispozitiv pentru OCR;
// se descarcă doar modelul de limbă. Rezultatul e o PRECOMPLETARE pe care utilizatorul o verifică și o confirmă.
let workerP = null;
async function worker() {
  if (!workerP) {
    workerP = import('tesseract.js').then(({ createWorker }) => createWorker(['ron', 'eng']));
  }
  return workerP;
}
export async function ocrImage(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('OCR funcționează doar pe fotografii (JPG/PNG/WebP). Pentru PDF completează manual.');
  const w = await worker();
  const { data } = await w.recognize(file);
  return String(data?.text || '');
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
const latestFuture = (ds) => ds.filter((d) => d >= new Date().toISOString().slice(0, 10)).sort().pop() || '';

// extrage câmpurile pentru fiecare pas; câmpurile negăsite rămân goale
export function extractFields(step, text) {
  const t = String(text || '').replace(/\r/g, '');
  const up = t.toUpperCase();
  const f = {};
  const vu = latestFuture(dates(t));
  if (vu) f.valid_until = vu;
  if (step === 'representative') {
    // zona MRZ a cărții de identitate RO: IDROU<NUME<<PRENUME
    const mrz = up.replace(/\s/g, '').match(/IDROU([A-Z]+)<<([A-Z<]+)/);
    if (mrz) f.full_name = `${mrz[1]} ${mrz[2].replace(/<+/g, ' ').trim()}`.trim();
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
