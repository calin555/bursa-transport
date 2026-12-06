// Zona MRZ (ICAO 9303) a actelor de identitate: TD1 (3×30), TD2 (2×36 – cartea de identitate românească) și TD3 (2×44 – pașaport).
// Funcții pure (fără DOM), testate în tests/unit/mrz.test.js. NU returnăm niciodată numărul actului, CNP-ul (câmpul opțional) sau data nașterii:
// păstrăm doar numele, tipul actului și data expirării.

const W = [7, 3, 1];
const val = (c) => (c === '<' ? 0 : c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : c >= 'A' && c <= 'Z' ? c.charCodeAt(0) - 55 : NaN);
export function checkDigit(s) {
  let sum = 0;
  for (let i = 0; i < s.length; i++) { const v = val(s[i]); if (Number.isNaN(v)) return -1; sum += v * W[i % 3]; }
  return sum % 10;
}
const dOk = (field, chk) => /^\d$/.test(chk) && checkDigit(field) === Number(chk);

const TO_DIGIT = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };
const TO_ALPHA = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B', 6: 'G' };
const num = (s) => s.replace(/[A-Z]/g, (c) => TO_DIGIT[c] || c);
const alpha = (s) => s.replace(/[0-9]/g, (c) => TO_ALPHA[c] || c);

// „2611206”: AALLZZ → ISO. Pentru expirare anul e întotdeauna 20AA.
function ymd(s) {
  if (!/^\d{6}$/.test(s)) return '';
  const yy = Number(s.slice(0, 2)), mm = Number(s.slice(2, 4)), dd = Number(s.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
  const y = 2000 + yy;
  return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

// „ACHIM<<CALIN<<<<<” → { surname, given }. Umplutura „<” e adesea citită de OCR ca K/C/L/E/S/X/R: tăiem coada formată doar din astfel de litere.
export function parseMrzName(field) {
  let s = alpha(field).replace(/<+$/g, '');
  const i = s.indexOf('<<');
  let surname = i >= 0 ? s.slice(0, i) : s;
  let given = i >= 0 ? s.slice(i + 2) : '';
  const clean = (x) => {
    const toks = x.split('<').filter(Boolean);
    const filler = (t) => /^[KCLESXR]{4,}$/.test(t) && (t.match(/[KL]/g) || []).length >= t.length * 0.6;
    while (toks.length > 1 && filler(toks[toks.length - 1])) toks.pop();
    let last = toks[toks.length - 1] || '';
    // filler lipit de ultimul nume: „CALINKKKKKK”
    last = last.replace(/([KCLESXR])\1{3,}$/, '');
    last = last.replace(/(?:KL|LK|KC|CK){2,}$/, '');
    toks[toks.length - 1] = last;
    return toks.filter(Boolean).join(' ').trim();
  };
  surname = clean(surname);
  given = clean(given);
  return { surname, given, fullName: `${surname} ${given}`.trim() };
}

const docKind = (t) => (t[0] === 'P' ? 'Pașaport' : ['I', 'A', 'C'].includes(t[0]) ? 'Carte de identitate' : '');

function fit(line, n) {
  if (line.length === n) return line;
  if (line.length > n && /^<+$/.test(line.slice(n))) return line.slice(0, n);
  return null;
}

// Încearcă să citească un bloc MRZ dintr-o listă de linii deja normalizate. Returnează null dacă nu găsește nimic.
function tryBlock(lines, fmt) {
  if (fmt === 'TD1') {
    const [a, b, c] = lines;
    const l1 = a, l2 = b;
    const dob = num(l2.slice(0, 6)), dobC = num(l2[6]);
    const exp = num(l2.slice(8, 14)), expC = num(l2[14]);
    const docn = l1.slice(5, 14), docC = num(l1[14]);
    const comp = l1.slice(5, 30) + l2.slice(0, 7) + l2.slice(8, 15) + l2.slice(18, 29);
    return build('TD1', l1.slice(0, 2), alpha(l1.slice(2, 5)), c.slice(0, 30), exp, expC, dob, dobC, docn, docC, comp, num(l2[29]));
  }
  const [l1, l2] = lines;
  const docn = l2.slice(0, 9), docC = num(l2[9]);
  const dob = num(l2.slice(13, 19)), dobC = num(l2[19]);
  const exp = num(l2.slice(21, 27)), expC = num(l2[27]);
  const end = fmt === 'TD2' ? 35 : 43;
  const comp = l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, end);
  return build(fmt, l1.slice(0, 2), alpha(l1.slice(2, 5)), l1.slice(5), exp, expC, dob, dobC, docn, docC, comp, num(l2[end]));
}

function build(format, type, country, nameField, exp, expC, dob, dobC, docn, docC, comp, compC) {
  const checks = { expiry: dOk(exp, expC), birth: dOk(dob, dobC), number: dOk(docn, docC), composite: dOk(comp, compC) };
  const passed = Object.values(checks).filter(Boolean).length;
  const nm = parseMrzName(nameField);
  const expiry = ymd(exp);
  // încrezător: data expirării validă prin cifra de control ȘI încă o verificare (număr, naștere sau compusă)
  const confident = checks.expiry && passed >= 2 && !!expiry && !!nm.surname;
  return { format, type: type.replace(/</g, ''), country, documentType: docKind(type), surname: nm.surname, given: nm.given, fullName: nm.fullName, expiry, checks, passed, confident };
}

// ---- citire „ancorată”: OCR-ul pierde uneori primele caractere ale rândurilor (lipite de marginea pozei). Rândul 2 (TD2/TD3) are,
// după numărul actului, câmpuri cu poziție fixă: cetățenie(3) naștere(6)+cifră sex expirare(6)+cifră. Le căutăm direct, iar numele îl luăm din rândul de dinainte.
const D = '[0-9OQDILZSBG]';
const ANCHOR = new RegExp(`([A-Z<]{3})(${D}{6})(${D})([MFX<])(${D}{6})(${D})`);
function anchored(prev, line2) {
  const m = line2.match(ANCHOR);
  if (!m) return null;
  const [, nat, dobR, dobCR, , expR, expCR] = m;
  const dob = num(dobR), exp = num(expR);
  const checks = { expiry: dOk(exp, num(expCR)), birth: dOk(dob, num(dobCR)), number: false, composite: false };
  const expiry = ymd(exp);
  // numele: în rândul 1, după codul țării (de obicei „…ROU” + nume); dacă nu-l găsim, nu inventăm
  let field = '', type = '';
  const natI = prev.indexOf(nat);
  if (natI >= 0 && natI <= 6) { field = prev.slice(natI + 3); type = prev.slice(0, Math.max(0, natI)).replace(/</g, ''); }
  const nm = parseMrzName(field);
  const len = 10 + line2.length - line2.indexOf(m[0]); // lungimea estimată a rândului complet
  let kind = type[0] ? docKind(type) : '';
  if (!kind) kind = len >= 40 ? 'Pașaport' : 'Carte de identitate';
  const passed = Object.values(checks).filter(Boolean).length;
  return { format: len >= 40 ? 'TD3' : 'TD2', type, country: nat, documentType: kind, surname: nm.surname, given: nm.given, fullName: nm.fullName, expiry, checks, passed,
    confident: checks.expiry && checks.birth && !!expiry && !!nm.surname };
}

// TD1 (3×30: buletinul românesc nou, majoritatea buletinelor din UE): rândul 2 începe cu naștere(6)+cifră sex expirare(6)+cifră cetățenie(3),
// iar numele e pe rândul 3. Pe pozele de telefon rândurile ies adesea cu un caracter în plus/minus, deci nu cerem lungimea exactă de 30.
const ANCHOR_TD1 = new RegExp(`(${D}{6})(${D})([MFX<])(${D}{6})(${D})([A-Z<]{3})`);
function anchoredTd1(prev, line2, line3) {
  const m = line2.match(ANCHOR_TD1);
  if (!m || line2.indexOf(m[0]) > 2 || !line3) return null;
  const [, dobR, dobCR, , expR, expCR, nat] = m;
  if (!/^[A-Z<]{3}$/.test(nat) || /\d/.test(nat)) return null;
  const dob = num(dobR), exp = num(expR);
  const checks = { expiry: dOk(exp, num(expCR)), birth: dOk(dob, num(dobCR)), number: false, composite: false };
  const expiry = ymd(exp);
  const nm = parseMrzName(alpha(line3.slice(0, 31)));
  const type = /^[IAC][A-Z<]/.test(prev || '') ? prev.slice(0, 2).replace(/</g, '') : 'I';
  const passed = Object.values(checks).filter(Boolean).length;
  return { format: 'TD1', type, country: alpha(nat), documentType: docKind(type) || 'Carte de identitate', surname: nm.surname, given: nm.given, fullName: nm.fullName, expiry, checks, passed,
    confident: checks.expiry && checks.birth && !!expiry && nm.surname.length >= 2 };
}

const normLine = (l) => l.toUpperCase().replace(/[«‹〈]/g, '<').replace(/[\s]/g, '').replace(/[^A-Z0-9<]/g, '');

// text OCR (orice) → cel mai bun bloc MRZ găsit sau null. Chiar și un bloc fără cifre de control valide e returnat (confident=false) ca să știm că a fost văzut.
export function parseMrz(text) {
  const raw = String(text || '').split(/\r?\n/).map(normLine).filter((l) => l.length >= 28 && (l.includes('<') || /\d{6}/.test(l)));
  let best = null;
  const consider = (r) => { if (r && (!best || (r.confident && !best.confident) || (r.confident === best.confident && r.passed > best.passed))) best = r; };
  for (let i = 0; i < raw.length; i++) {
    // TD1: 3 linii × 30
    if (i + 2 < raw.length) {
      const a = fit(raw[i], 30), b = fit(raw[i + 1], 30), c = fit(raw[i + 2], 30);
      if (a && b && c) consider(tryBlock([a, b, c], 'TD1'));
    }
    if (i + 1 < raw.length) {
      const a2 = fit(raw[i], 36), b2 = fit(raw[i + 1], 36);
      if (a2 && b2) consider(tryBlock([a2, b2], 'TD2'));
      const a3 = fit(raw[i], 44), b3 = fit(raw[i + 1], 44);
      if (a3 && b3) consider(tryBlock([a3, b3], 'TD3'));
    }
  }
  if (!best?.confident) {
    const cand = String(text || '').split(/\r?\n/).map(normLine).filter((l) => l.length >= 20);
    for (let i = 1; i < cand.length; i++) { const r = anchored(cand[i - 1], cand[i]); if (r && (!best || (r.confident && !best.confident) || (r.confident === best.confident && r.passed > best.passed))) best = r; }
  }
  if (!best?.confident) {
    const cand = String(text || '').split(/\r?\n/).map(normLine).filter((l) => l.length >= 10);
    for (let i = 0; i + 1 < cand.length; i++) { const r = anchoredTd1(cand[i - 1], cand[i], cand[i + 1]); if (r && (!best || (r.confident && !best.confident) || (r.confident === best.confident && r.passed > best.passed))) best = r; }
  }
  return best;
}

// ---- expirare ----
export const todayIso = (d = new Date()) => {
  // data calendaristică locală (nu UTC), ca să fie corectă și la miezul nopții în România
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const fmtRoDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');
// actul e expirat dacă data expirării e STRICT înainte de azi (valabil „până la” inclusiv)
export const isExpired = (iso, today = todayIso()) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') && iso < today;
export const expiredMessage = (iso) => `Actul a expirat la ${fmtRoDate(iso)}. Încarcă un act valabil.`;
