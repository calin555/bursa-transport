/**
 * Clasificator de relevanță pentru postări Facebook (modul independent).
 *
 * Păstrează doar anunțuri de burse de transport:
 *   - load  = cineva caută transport pentru o marfă / un vehicul / o încărcătură
 *   - truck = cineva oferă un camion / o platformă / o cursă / capacitate liberă
 *
 * Elimină: transport de persoane, vânzări/cumpărări auto sau camioane, Marketplace,
 * anunțuri de joburi, reclame generice, plângeri fără anunț.
 *
 *   classifyPost(text) -> { relevant, kind: 'load'|'truck'|null, reason, label }
 */
const fold = (s) =>
  String(s || '')
    .replace(/\(auto-translated by Facebook[^)]*\)/gi, ' ')
    .replace(/\(text truncated[^)]*\)/gi, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[șş]/g, 's')
    .replace(/[țţ]/g, 't');

const drop = (reason, label) => ({ relevant: false, kind: null, reason, label: label || reason });
const keep = (kind, reason) => ({ relevant: true, kind, reason, label: kind === 'load' ? 'încărcare' : 'camion liber' });

const TEST = (t, re) => re.test(t);

export function classifyPost(text) {
  const raw = String(text || '').replace(/\(video post[^)]*\)/gi, '').trim();
  if (raw.length < 12) return drop('fără text util', 'fără text');
  const t = fold(raw);

  // --- 1. Semnale clare de excludere (înainte de păstrare, ca să nu treacă vânzările) ---
  if (TEST(t, /\bmarketplace\b/) || /\(Marketplace listing\)/i.test(raw)) {
    return drop('anunț Marketplace / obiect de vânzare', 'Marketplace / vânzare');
  }

  const buyingVehicle = TEST(t, /\b(cumpar|cumpăr|cumparam|looking\s+to\s+buy|want\s+to\s+buy|buying)\b/)
    && TEST(t, /\b(daf|man\b|volvo|scania|iveco|renault|mercedes|actros|atego|axor|tir\b|camion|cap\s+tractor|autobuz|autocar)\b/);
  if (buyingVehicle) return drop('cumpărare vehicul (nu e anunț de transport)', 'cumpărare vehicul');

  const sellingVehicle = TEST(t, /\b(vand|vandem|vanzare|de\s+vanzare|for\s+sale|superoferta|super\s+oferta|only\s+the\s+truck|doar\s+camionu)\b/)
    && TEST(t, /\b(vw|volkswagen|bmw|audi|dacia|skoda|ford|opel|hyundai|toyota|mercedes|bmw|passat|touareg|golf|actros|daf|man\b|volvo|scania|iveco|tir\b|camion|autoturism|autoutilitar)\b/);
  const saleWithYearPrice = TEST(t, /\b(an\s+20\d{2}|20\d{3}\s+\w+|\b20\d{2}\s+(volkswagen|bmw|audi|dacia|ford|hyundai|mercedes|actros))\b/)
    && TEST(t, /\b(ron|eur|euro|lei|€)\s*[\d.]{3,}|\b[\d.]{3,}\s*(ron|eur|euro|lei|€)/);
  // „caut transport pentru o Dacia” / „rulotă de dus” nu sunt vânzări
  const isTransportAsk = TEST(t, /\b(caut\s+transport|caut\s+platforma|caut\s+camion|este\s+de\s+dus|de\s+transportat|need\s+transport|looking\s+for\s+transport)\b/);
  if ((sellingVehicle || saleWithYearPrice) && !isTransportAsk) {
    return drop('vânzare auto/camion', 'vânzare vehicul');
  }

  if (TEST(t, /\b(transport(?:am|am|ul)?\s+persoane?|persone?\s+si\s+colete|persoane?\s+si\s+colete|person(?:s|e)?\s+and\s+baggage|person\s+transportation|passenger\s+transport|transport\s+persone|calatori|pasageri)\b/)
    || TEST(t, /\b(person|persoana|pasager)\s*[£€$]\s*\d/)
    || TEST(t, /\bplecari\b.+\b(persone|persoane|pasageri|calatori)\b/)
    || TEST(t, /\b(baggage|luggage)\s+transport\b.+\b(person|persons|pasager)/)
    || TEST(t, /\bperson\s+and\s+baggage\s+transport\b/)
    || TEST(t, /\b(\d+|doua|trei|patru)\s+locuri\b.{0,30}\b(persoane?|pasageri|calatori)\b/)
    || TEST(t, /\blocuri\s+libere\b.{0,30}\b(persoane?|pasageri|calatori)\b/)) {
    return drop('transport de persoane (și bagaje/colete de pasageri)', 'transport persoane');
  }

  if (TEST(t, /\b(angajez|angajam|se\s+angajeaza|we\s+are\s+hiring|job\s+offer|cautam?\s+soferi|caut\s+soferi|cv\s|salariu\s+(fix|negociabil)|norma\s+intreaga)\b/)) {
    return drop('anunț de job / angajare', 'job');
  }

  if (TEST(t, /\b(tepar|teapa|escroc|m-?a\s+insel|inselat|cheated\s+me|blocked\s+and\s+cheated|ce\s+pot\s+sa\s+fac|what\s+can\s+i\s+do)\b/)
    && !isTransportAsk && !TEST(t, /\b(caut\s+transport|ofer\s+transport|camion\s+liber|platforma\s+libera|caut\s+incarcatura)\b/)) {
    return drop('plângere / avertisment, nu e anunț de transport', 'plângere');
  }

  // --- 2. Semnale de păstrare ---
  const loadScore = score(t, [
    [4, /\bcaut\s+(?:un\s+|o\s+)?(?:transport|platforma|camion|tir|masina|duba|frigo|prelata|basculanta|cisterna|autotren)\b/],
    [4, /\b(?:looking\s+for|need(?:s)?|searching\s+for)\s+(?:a\s+)?(?:transport|truck|lorry|trailer|platform|flatbed|low\s?loader)\b/],
    [4, /\b(?:este\s+de\s+dus|e\s+de\s+dus|de\s+dus\s+din|de\s+transportat|am\s+de\s+transportat|am\s+de\s+dus|trebuie\s+dus)\b/],
    [3, /\b(?:to\s+be\s+transported|need(?:s)?\s+to\s+be\s+(?:taken|moved|hauled|transported))\b/],
    [3, /\bcaut\s+(?:pe\s+cineva|pe\s+unul)\s+(?:sa|s[aă])\s+(?:im[i]\s+)?(?:aduca|transporte|duca|ia)\b/],
    [3, /\b(?:pentru\s+(?:o|un)\s+(?:dacia|rulota|vito|buldozer|utilaj|autoturism|masina)|transport\s+pentru\s+(?:o|un|niste)?)\b/],
    [2, /\b(?:incarcatura|marfa\s+de|ofert(?:a|)\s+incarcatura)\b/],
  ]);
  const truckScore = score(t, [
    [4, /\b(?:platforma|camion|tir|prelata|frigo|duba|autotren|cisterna|basculanta)\w*\s+(?:liber|libera|disponibil|disponibila)\b/],
    [4, /\b(?:free|empty|available)\s+(?:truck|lorry|trailer|platform|van|capacity)\b/],
    [3, /\b(?:ofer\s+transport|ofer\s+camion|ofer\s+capacitate|am\s+camion\s+liber)\b/],
    [3, /\b(?:plata\s+pe\s+sens|caut\s+incarcatura|caut\s+marfa|caut\s+retur|looking\s+for\s+(?:freight|load|cargo))\b/],
    [2, /\b(?:camion\s+gol|retur\s+(?:liber|gol)|gol\s+pe\s+retur)\b/],
  ]);

  if (loadScore >= 3 && loadScore >= truckScore) return keep('load', 'caută transport pentru o încărcătură / un vehicul');
  if (truckScore >= 3 && truckScore > loadScore) return keep('truck', 'oferă camion / platformă / capacitate liberă');

  // --- 3. Reclame generice, mesaje fără anunț ---
  if (TEST(t, /\b(send\s+your\s+loved\s+ones|we\s+cover\s+all|book\s+in\s+time|last\s+ride\s+before|firma\s+de\s+transport\s+rutier|nu\s+exista\s+dovezi)\b/)) {
    return drop('reclamă generică / mesaj fără anunț concret de marfă sau camion', 'reclamă generică');
  }

  if (loadScore > 0 && loadScore >= truckScore) return keep('load', 'semnale de încărcare');
  if (truckScore > 0) return keep('truck', 'semnale de camion liber');

  return drop('nu e anunț de marfă sau camion liber', 'în afara domeniului');
}

function score(t, rules) {
  let s = 0;
  for (const [w, re] of rules) if (re.test(t)) s += w;
  return s;
}
