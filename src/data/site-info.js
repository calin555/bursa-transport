// Cine operează site-ul și cum poate fi contactat. SINGURA sursă pentru aceste date:
// pagina Contact, Termenii, Politica de confidențialitate și subsolul le citesc de aici.
// Completează câmpurile `null` când ai datele firmei (din certificatul de înregistrare ONRC).
// Câmpurile necompletate se afișează „nespecificat” – nu inventa valori.

export const OPERATOR = {
  name: null,      // denumirea firmei, ex. „Exemplu Logistic SRL”
  cui: null,       // cod unic de înregistrare, ex. „RO12345678” sau „12345678”
  regCom: null,    // nr. Registrul Comerțului, ex. „J12/1234/2026”
  address: null,   // sediul social complet
};

export const CONTACT_EMAIL = 'contact@cargobursa.ro';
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
