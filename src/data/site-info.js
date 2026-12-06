// Cine operează site-ul și cum poate fi contactat. SINGURA sursă pentru aceste date:
// pagina Contact, Termenii, Politica de confidențialitate și subsolul le citesc de aici.
// Completează câmpurile `null` când ai datele firmei (din certificatul de înregistrare ONRC).
// Câmpurile necompletate se afișează „nespecificat” – nu inventa valori.

export const OPERATOR = {
  name: 'Oldwood Transilvania SRL',
  cui: 'RO37435055',
  regCom: null,    // nr. Registrul Comerțului, ex. „J12/1234/2026”
  address: null,   // sediul social complet
};

export const CONTACT_EMAIL = 'contact@cargobursa.ro';
export const CONTACT_PHONE = '0733 804 323';
export const SITE_DOMAIN = 'cargobursa.ro';

export const MISSING = 'nespecificat';

// Valoare de afișat: textul curățat sau „nespecificat”.
export const shown = (v) => (typeof v === 'string' && v.trim() ? v.trim() : MISSING);

// true doar când toate datele de identificare ale operatorului sunt completate.
export const operatorComplete = (op = OPERATOR) => ['name', 'cui', 'regCom', 'address'].every((k) => shown(op[k]) !== MISSING);

// Rândurile afișate în pagina Contact / documentele legale.
export const operatorRows = (op = OPERATOR) => [
  ['Denumire', shown(op.name)],
  ['CUI', shown(op.cui)],
  ['Nr. Registrul Comerțului', shown(op.regCom)],
  ['Sediu', shown(op.address)],
];

// Link mailto sigur (doar adrese simple, fără parametri injectați).
export const mailtoHref = (email = CONTACT_EMAIL, subject = '') => {
  if (!/^[^\s@<>"?&]+@[^\s@<>"?&]+\.[a-z]{2,}$/i.test(email)) return null;
  return 'mailto:' + email + (subject ? '?subject=' + encodeURIComponent(subject) : '');
};

// Link tel: în format internațional (+40…) dintr-un număr românesc; null dacă numărul nu e valid.
export const telHref = (phone = CONTACT_PHONE) => {
  const d = String(phone || '').replace(/[\s.()-]/g, '');
  const m = d.match(/^(?:\+40|0040|0)(\d{9})$/);
  return m ? 'tel:+40' + m[1] : null;
};
