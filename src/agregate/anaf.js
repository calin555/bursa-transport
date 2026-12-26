// Verificarea ANAF în Agregate: etichete de statut și regulile formularului (logică pură, testabilă).
// Decizia reală se ia pe server (agg_save_provider, trigger-ul de oferte); aici doar explicăm utilizatorului ce urmează.

export const ANAF_STATE = {
  verificata: { label: 'Verificată ANAF', tone: 'ok' },
  in_asteptare: { label: 'Verificare în așteptare', tone: 'warn' },
  negasita: { label: 'Negăsită la ANAF', tone: 'bad' },
  inactiva: { label: 'Firmă inactivă fiscal', tone: 'bad' },
  radiata: { label: 'Firmă radiată', tone: 'bad' },
};

export const REP_STATE = {
  verificat: { label: 'Reprezentant verificat', tone: 'ok' },
  in_asteptare: { label: 'Reprezentant: verificare în așteptare', tone: 'warn' },
  respins: { label: 'Documente de reprezentare respinse', tone: 'bad' },
  lipsa: { label: 'Reprezentant: lipsesc documentele', tone: 'outline' },
};

export const REP_ROLES = { titular: 'Titular (PFA, II, IF)', administrator: 'Administrator', imputernicit: 'Împuternicit' };
export const ACCESS_ROLES = { administrator: 'Administrator', imputernicit: 'Împuternicit', angajat: 'Angajat' };

export const cleanCui = (s) => String(s || '').toUpperCase().replace(/[\s.-]/g, '').replace(/^RO/, '');

// Ce permite formularul după rezultatul verificării. `res` vine de la funcția anaf-verify (sau null dacă nu s-a verificat).
// Întoarce: canSave (se poate salva), draft (se salvează ca ciornă, fără activare), tone + message pentru utilizator.
export function anafGate(res, required = true) {
  if (!required) return { canSave: true, draft: false, tone: 'info', message: '' };
  if (!res) return { canSave: false, draft: false, tone: 'info', message: 'Apasă „Verifică firma la ANAF” înainte de salvare.' };
  if (res.status === 'loading') return { canSave: false, draft: false, tone: 'info', message: 'Verific firma la ANAF…' };
  if (res.status === 'invalid') return { canSave: false, draft: false, tone: 'bad', message: res.reason || 'CUI invalid: cifra de control nu se potrivește.' };
  if (res.status === 'not_found') return { canSave: false, draft: false, tone: 'bad', message: 'Firma nu a fost găsită în baza ANAF. Verifică CUI-ul.' };
  if (res.status === 'found' && res.state === 'radiata') return { canSave: false, draft: false, tone: 'bad', message: 'Firma apare radiată la ANAF și nu poate fi înscrisă.' };
  if (res.status === 'found' && res.state === 'inactiva') {
    return { canSave: true, draft: true, tone: 'warn', message: 'Firma apare inactivă fiscal la ANAF. Poți salva datele, dar contul nu se activează și nu poți trimite oferte până la reactivare.' };
  }
  if (res.status === 'found') return { canSave: true, draft: false, tone: 'ok', message: '' };
  // indisponibil, limită depășită, eroare: ciornă fără activare; serverul reîncearcă automat
  return { canSave: true, draft: true, tone: 'warn', message: res.reason || 'Serviciul ANAF nu răspunde momentan. Poți salva datele ca ciornă; contul se activează după confirmarea ANAF.' };
}

// Statusurile afișate în contul firmei. canOffer arată dacă serverul va accepta oferte noi.
export function accountStatus(p, { required = true, suspended = false, verification } = {}) {
  if (!p) return { items: [], canOffer: false, missing: [] };
  const anaf = ANAF_STATE[p.anaf_status] || ANAF_STATE.in_asteptare;
  const rep = REP_STATE[p.rep_status] || REP_STATE.lipsa;
  const items = [{ key: 'anaf', ...anaf }, { key: 'rep', ...rep }];
  if (verification) {
    items.push(verification.email ? { key: 'email', label: 'E-mail confirmat', tone: 'ok' } : { key: 'email', label: 'E-mail neconfirmat', tone: 'outline' });
    items.push(verification.phone ? { key: 'phone', label: 'Telefon confirmat prin SMS', tone: 'ok' }
      : { key: 'phone', label: verification.sms_enabled ? 'Telefon neconfirmat' : 'Verificarea prin SMS nu este încă activă', tone: 'outline' });
  }
  if (suspended) items.push({ key: 'suspended', label: 'Cont suspendat', tone: 'bad' });
  const missing = [];
  if (p.anaf_status !== 'verificata') missing.push(p.anaf_status === 'inactiva' ? 'firma este inactivă fiscal la ANAF' : p.anaf_status === 'radiata' ? 'firma este radiată' : p.anaf_status === 'negasita' ? 'firma nu a fost găsită la ANAF' : 'verificarea ANAF este în așteptare');
  if (p.rep_status !== 'verificat') missing.push(p.rep_status === 'respins' ? 'documentele de reprezentare au fost respinse' : p.rep_status === 'in_asteptare' ? 'documentele de reprezentare așteaptă aprobarea administratorului' : 'lipsesc documentele de reprezentare');
  if (suspended) missing.push('contul este suspendat');
  return { items, canOffer: !suspended && (!required || missing.length === 0), missing: required || suspended ? missing : [] };
}

// datele oficiale afișate needitabil, în ordinea cerută
export function officialRows(c) {
  if (!c) return [];
  const yn = (v) => (v === true ? 'Da' : v === false ? 'Nu' : 'nespecificat');
  return [
    ['Denumire', c.name || 'nespecificat'],
    ['Nr. registrul comerțului', c.reg_com || 'nespecificat'],
    ['Adresa sediului social', c.address || 'nespecificat'],
    ['Județ / localitate', [c.county, c.city].filter(Boolean).join(', ') || 'nespecificat'],
    ['Cod CAEN', c.caen || 'nespecificat'],
    ['Statut fiscal', c.fiscal_status || 'nespecificat'],
    ['Plătitor de TVA', yn(c.vat_payer)],
  ];
}
