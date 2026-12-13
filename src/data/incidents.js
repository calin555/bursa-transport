// Centrul de incidente – logică pură (fără rețea): etichete, calcule de întârziere/restanță, acțiuni permise,
// filtre pentru administrator, textul notificării de plată, rezumatul dosarului și arhiva ZIP pentru export.
// Regulile autoritare (cine poate face ce) sunt pe server (migrația incident_center); aici doar oglindim pentru UI.

export const STATUS = {
  raportat: { label: 'Raportat', tone: 'muted' },
  in_verificare: { label: 'În verificare', tone: 'info' },
  asteapta_raspuns: { label: 'Așteaptă răspuns', tone: 'warn' },
  contestat: { label: 'Contestat', tone: 'warn' },
  in_mediere: { label: 'În mediere', tone: 'info' },
  confirmat: { label: 'Confirmat', tone: 'danger' },
  rezolvat: { label: 'Rezolvat', tone: 'ok' },
  respins: { label: 'Respins', tone: 'muted' },
  in_recuperare: { label: 'În recuperare', tone: 'danger' },
};
export const STATUS_ORDER = Object.keys(STATUS);
export const statusLabel = (s) => STATUS[s]?.label || 'nespecificat';

export const KINDS = {
  neplata: { label: 'Neplată', category: 'plata' },
  plata_partiala: { label: 'Plată parțială', category: 'plata' },
  intarziere_plata: { label: 'Întârziere la plată', category: 'plata' },
  marfa_deteriorata: { label: 'Marfă deteriorată', category: 'transport' },
  marfa_lipsa: { label: 'Marfă lipsă', category: 'transport' },
  neprezentare: { label: 'Neprezentare la încărcare', category: 'transport' },
  intarziere_transport: { label: 'Întârziere transport', category: 'transport' },
  anulare_nejustificata: { label: 'Anulare nejustificată', category: 'transport' },
  documente_lipsa: { label: 'Documente lipsă', category: 'transport' },
  alt: { label: 'Alt incident', category: 'transport' },
};
export const kindLabel = (k) => KINDS[k]?.label || 'nespecificat';
export const isPaymentKind = (k) => KINDS[k]?.category === 'plata';
// tipurile pe care le poate raporta fiecare rol (plata: doar transportatorul neplătit)
export const kindsFor = (myRole) => Object.keys(KINDS).filter((k) => myRole === 'carrier' || !isPaymentKind(k));

export const DOC_KINDS = {
  factura: 'Factură', comanda: 'Comandă de transport', contract: 'Contract', cmr: 'CMR', foto: 'Fotografie',
  dovada_plata: 'Dovadă de plată', corespondenta: 'Corespondență', alt: 'Alt document',
};
export const DOC_MIME = /^(application\/pdf|image\/(jpeg|png|webp))$/;
export const DOC_MAX_BYTES = 10 * 1024 * 1024;

export const MSG_AUDIENCE = { toti: 'Toate părțile', admin: 'Doar administratorul', raportor: 'Doar raportorul', reclamat: 'Doar firma reclamată' };

export const EVENT_LABELS = {
  creat: 'Incident creat (ciornă)', document_adaugat: 'Document atașat', trimis: 'Incident trimis firmei reclamate',
  raspuns_contest: 'Firma reclamată a contestat', raspuns_recunoaste: 'Firma reclamată a recunoscut situația', raspuns_platit: 'Firma reclamată declară plata',
  rezolvat_de_raportor: 'Raportorul a confirmat rezolvarea', retras: 'Retras de raportor', status_admin: 'Stare schimbată de administrator',
  termen_modificat: 'Termen de răspuns modificat', termen_expirat: 'Termen de răspuns expirat', decizie_contestata: 'Decizia a fost contestată',
  cerere_corectare: 'Cerere de corectare a informațiilor', notificare_plata_pdf: 'Notificare de plată generată', export_dosar: 'Dosar exportat',
  sanctiune_aprobata: 'Sancțiune aprobată', sanctiune_respinsa: 'Sancțiune respinsă',
};
export const eventLabel = (e) => EVENT_LABELS[e] || e;
export const ROLE_LABELS = { raportor: 'Raportor', reclamat: 'Firma reclamată', admin: 'Administrator', sistem: 'Sistem' };

export const SANCTION_LABELS = {
  avertisment: 'Avertisment', restrictie_publicare: 'Restricție publicare încărcări', restrictie_licitare: 'Restricție licitare', suspendare: 'Suspendare cont',
};
export const SANCTION_STATUS = { propusa: 'Propusă (necesită aprobare)', activa: 'Activă', ridicata: 'Ridicată', respinsa: 'Respinsă' };

export const TRUST_LEVELS = {
  bun: { label: 'Bun', tone: 'ok' },
  atentie: { label: 'Atenție', tone: 'warn' },
  risc: { label: 'Risc ridicat', tone: 'danger' },
  insuficient: { label: 'Istoric insuficient', tone: 'muted' },
};
export const trustLabel = (lvl) => TRUST_LEVELS[lvl]?.label || 'nespecificat';

const DAY = 86400e3;
const toDate = (d) => (d == null || d === '' ? null : d instanceof Date ? d : new Date(String(d).length === 10 ? `${d}T00:00:00` : d));
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

/** Suma restantă = valoare − încasat (minim 0); null dacă valoarea lipsește. */
export function outstanding(amount, paid = 0) {
  if (amount == null || amount === '' || Number.isNaN(Number(amount))) return null;
  return Math.max(0, Math.round((Number(amount) - Number(paid || 0)) * 100) / 100);
}

/** Zile de întârziere față de scadență, până la rezolvare (sau azi). 0 dacă nu e scadent sau nu mai e nimic de plată. */
export function overdueDays(dueDate, { now = new Date(), resolvedAt = null, amount = null, paid = 0 } = {}) {
  const due = toDate(dueDate);
  if (!due || Number.isNaN(due.getTime())) return 0;
  if (amount != null && outstanding(amount, paid) <= 0) return 0;
  const end = startOfDay(toDate(resolvedAt) || now);
  return Math.max(0, Math.round((end - startOfDay(due)) / DAY));
}

/** Timp rămas până la termenul de răspuns: { expired, hours, label }. */
export function deadlineInfo(dueAt, now = new Date()) {
  const d = toDate(dueAt);
  if (!d) return null;
  const ms = d - now;
  if (ms <= 0) return { expired: true, hours: 0, label: 'termen expirat' };
  const h = Math.floor(ms / 3600e3);
  return { expired: false, hours: h, label: h >= 48 ? `${Math.floor(h / 24)} zile` : h >= 1 ? `${h} h` : `${Math.max(1, Math.round(ms / 60e3))} min` };
}

/** Rolul firmei mele în incident (oglindește private.incident_role). */
export function roleOf(inc, companyId) {
  if (!inc || !companyId) return null;
  if (inc.reporterId === companyId) return 'raportor';
  if (inc.respondentId === companyId && inc.submittedAt) return 'reclamat';
  return null;
}

const CLOSED = new Set(['rezolvat', 'respins']);
/** Acțiunile afișate în interfață pentru un rol (serverul le verifică oricum). */
export function allowedActions(inc, role, { now = new Date(), isAdmin = false } = {}) {
  const a = new Set();
  if (!inc) return a;
  const closed = CLOSED.has(inc.status);
  if ((role || isAdmin) && !closed) { a.add('message'); a.add('upload'); }
  if (role) a.add('correction');
  if (role === 'raportor') {
    if (!inc.submittedAt) a.add('submit');
    if (!closed) { a.add('close_resolved'); a.add('withdraw'); }
    if (isPaymentKind(inc.kind)) a.add('notice');
  }
  if (role === 'reclamat' && ['asteapta_raspuns', 'in_verificare', 'in_mediere', 'contestat'].includes(inc.status)) a.add('respond');
  if (role && ['confirmat', 'respins', 'in_recuperare'].includes(inc.status) && ['confirmat', 'respins'].includes(inc.decision)
      && !inc.appealedAt && inc.appealUntil && toDate(inc.appealUntil) > now) a.add('appeal');
  if (role || isAdmin) a.add('export');
  if (isAdmin && inc.submittedAt) a.add('admin');
  return a;
}

/** Tranziții pe care le poate face administratorul din starea curentă (serverul validează motivarea și condițiile). */
export function adminTargets(inc) {
  if (!inc?.submittedAt) return [];
  return STATUS_ORDER.filter((s) => s !== 'raportat' && s !== inc.status && (s !== 'in_recuperare' || inc.confirmedAt));
}

/** Filtre pentru panoul de administrare: CUI, valoare, vechime (zile), tip, stare. */
export function filterIncidents(list, f = {}, now = new Date()) {
  const cui = String(f.cui || '').replace(/\s+/g, '').toUpperCase().replace(/^RO/, '');
  const min = f.minValue === '' || f.minValue == null ? null : Number(f.minValue);
  const max = f.maxValue === '' || f.maxValue == null ? null : Number(f.maxValue);
  const age = f.minAgeDays === '' || f.minAgeDays == null ? null : Number(f.minAgeDays);
  const norm = (c) => String(c || '').toUpperCase().replace(/^RO/, '');
  return (list || []).filter((i) => {
    if (cui && !norm(i.respondentCui).includes(cui) && !norm(i.reporterCui).includes(cui)) return false;
    if (f.kind && i.kind !== f.kind) return false;
    if (f.category && KINDS[i.kind]?.category !== f.category) return false;
    if (f.status && i.status !== f.status) return false;
    const v = i.amount == null ? null : Number(i.amount);
    if (min != null && (v == null || v < min)) return false;
    if (max != null && (v == null || v > max)) return false;
    if (age != null) { const t = toDate(i.submittedAt || i.createdAt); if (!t || (now - t) / DAY < age) return false; }
    return true;
  });
}

const fmtDate = (d) => { const x = toDate(d); return x && !Number.isNaN(x.getTime()) ? x.toLocaleDateString('ro-RO') : 'nespecificat'; };
const fmtEur = (v) => (v == null || v === '' ? 'nespecificat' : `${Number(v).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const orNs = (v) => (v == null || String(v).trim() === '' ? 'nespecificat' : String(v));
export { fmtDate, fmtEur };

/**
 * Conținutul notificării de plată (punere în întârziere) – date structurate, randate de React (fără HTML din input).
 * ATENȚIE: formularea juridică trebuie validată de un avocat înainte de lansare (vezi docs/INCIDENTE.md).
 */
export function paymentNotice(inc, { creditor = {}, debtor = {}, route = '', now = new Date(), payDays = 5 } = {}) {
  const rest = outstanding(inc.amount, inc.amountPaid);
  const late = overdueDays(inc.dueDate, { now, amount: inc.amount, paid: inc.amountPaid });
  const until = new Date(now.getTime() + payDays * DAY);
  return {
    title: 'NOTIFICARE DE PLATĂ',
    ref: inc.ref,
    date: fmtDate(now),
    from: [orNs(creditor.name), `CUI: ${orNs(creditor.cui)}`, creditor.address ? `Sediu: ${creditor.address}` : null].filter(Boolean),
    to: [orNs(debtor.name), `CUI: ${orNs(debtor.cui)}`, debtor.address ? `Sediu: ${debtor.address}` : null].filter(Boolean),
    rows: [
      ['Factura nr.', orNs(inc.invoiceNumber)],
      ['Data facturii', fmtDate(inc.invoiceDate)],
      ['Scadență', fmtDate(inc.dueDate)],
      ['Transport', orNs(route)],
      ['Valoare factură', fmtEur(inc.amount)],
      ['Încasat', fmtEur(inc.amountPaid || 0)],
      ['Rest de plată', fmtEur(rest)],
      ['Zile de întârziere', String(late)],
    ],
    paragraphs: [
      `Vă aducem la cunoștință că factura menționată mai sus, emisă pentru serviciile de transport efectuate, figurează neachitată${late > 0 ? ` de ${late} zile față de scadență` : ''}, cu un rest de plată de ${fmtEur(rest)}.`,
      `Vă rugăm să achitați suma restantă până la data de ${fmtDate(until)} sau să ne comunicați, în același termen, eventualele obiecții, împreună cu documentele justificative.`,
      'Prezenta notificare este transmisă în vederea soluționării amiabile a situației. În lipsa plății sau a unui răspuns, ne rezervăm dreptul de a recurge la procedurile legale de recuperare a creanței, inclusiv la solicitarea penalităților și a cheltuielilor prevăzute de lege sau de contract.',
    ],
    footer: `Document generat prin CargoBursa.ro, Centrul de incidente, dosar ${inc.ref}. Platforma nu este parte la raportul juridic dintre firme și nu a stabilit existența sau întinderea creanței.`,
  };
}

/** Rezumat text al dosarului (pentru avocat / partener de recuperare). */
export function dossierSummary({ inc, reporter = {}, respondent = {}, load = {}, docs = [], events = [], messages = [], now = new Date() }) {
  const L = [];
  L.push(`DOSAR INCIDENT ${inc.ref}`, `Generat la: ${new Date(now).toLocaleString('ro-RO')}`, '');
  L.push(`Tip: ${kindLabel(inc.kind)} (${KINDS[inc.kind]?.category === 'plata' ? 'plată' : 'transport'})`);
  L.push(`Stare: ${statusLabel(inc.status)}${inc.decision ? ` – decizie: ${inc.decision}` : ''}`);
  if (inc.decisionNote) L.push(`Motivarea deciziei: ${inc.decisionNote}`);
  L.push('', 'PĂRȚI');
  L.push(`Raportor: ${orNs(reporter.name)}, CUI ${orNs(inc.reporterCui)}, ID ${inc.reporterId}`);
  L.push(`Firma reclamată: ${orNs(respondent.name)}, CUI ${orNs(inc.respondentCui)}, ID ${inc.respondentId}`);
  L.push('', 'COMANDA');
  L.push(`ID încărcare: ${inc.loadId}`, `Rută: ${orNs(load.route)}`, `Preț atribuit: ${fmtEur(load.price)}`, `Livrat la: ${fmtDate(load.deliveredAt)}`);
  if (isPaymentKind(inc.kind)) {
    L.push('', 'CREANȚA');
    L.push(`Factura: ${orNs(inc.invoiceNumber)} din ${fmtDate(inc.invoiceDate)}, scadentă ${fmtDate(inc.dueDate)}`);
    L.push(`Valoare: ${fmtEur(inc.amount)}; încasat: ${fmtEur(inc.amountPaid || 0)}; rest: ${fmtEur(outstanding(inc.amount, inc.amountPaid))}`);
    L.push(`Zile de întârziere: ${overdueDays(inc.dueDate, { now, resolvedAt: inc.resolvedAt, amount: inc.amount, paid: inc.amountPaid })}`);
  }
  L.push('', 'DESCRIERE', inc.description || 'nespecificat');
  L.push('', `DOCUMENTE (${docs.length})`);
  docs.forEach((d, n) => L.push(`${n + 1}. [${DOC_KINDS[d.kind] || d.kind}] ${d.name} – ${d.byRole || ''} – ${fmtDate(d.createdAt)}${d.sha256 ? ` – SHA-256 ${d.sha256}` : ''}`));
  L.push('', 'ISTORIC');
  events.forEach((e) => L.push(`${new Date(e.at).toLocaleString('ro-RO')} – ${ROLE_LABELS[e.role] || e.role}: ${eventLabel(e.event)}${e.toStatus && e.toStatus !== e.fromStatus ? ` → ${statusLabel(e.toStatus)}` : ''}`));
  L.push('', 'MESAJE');
  messages.forEach((m) => L.push(`${new Date(m.createdAt).toLocaleString('ro-RO')} – ${m.author} (${MSG_AUDIENCE[m.audience] || m.audience}): ${m.body}`));
  L.push('', 'Notă: dosarul conține date comerciale confidențiale. Se transmite doar avocatului sau partenerului de recuperare mandatat, în baza unui temei legal (art. 6 alin. 1 lit. f GDPR – constatarea, exercitarea sau apărarea unui drept în instanță).');
  return L.join('\n');
}

// ---------- ZIP (fără compresie, „store”) – fără dependențe ----------
let CRC_TABLE = null;
export function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Nume de fișier sigur în arhivă (fără căi, fără „..”), unic. */
export function safeZipName(name, used = new Set()) {
  // caracterele de control (cod < 32) devin „_”, ca și separatorii de cale
  const clean = Array.from(String(name || 'fisier').normalize('NFC'), (ch) => (ch.charCodeAt(0) < 32 ? '_' : ch)).join('');
  let base = clean.replace(/[\\/:*?"<>|]+/g, '_').replace(/_+/g, '_').replace(/^\.+/, '').slice(-120) || 'fisier';
  let out = base; let i = 2;
  while (used.has(out)) { const dot = base.lastIndexOf('.'); out = dot > 0 ? `${base.slice(0, dot)}-${i}${base.slice(dot)}` : `${base}-${i}`; i++; }
  used.add(out);
  return out;
}

/** files: [{ name, data: Uint8Array | string, date?: Date }] → Uint8Array (arhivă ZIP validă, nume UTF-8). */
export function zipStore(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  const locals = []; const centrals = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    locals.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = centrals.reduce((s, b) => s + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
  let p = 0; for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}

/** Statistici de comportament de plată dintr-o listă de incidente (pentru panoul admin / firma proprie). */
export function paymentStats(list, now = new Date()) {
  const pay = (list || []).filter((i) => isPaymentKind(i.kind) && i.submittedAt);
  const open = pay.filter((i) => !CLOSED.has(i.status));
  const days = pay.filter((i) => i.dueDate).map((i) => overdueDays(i.dueDate, { now, resolvedAt: i.resolvedAt, amount: i.amount, paid: i.amountPaid }));
  return {
    total: pay.length,
    open: open.length,
    outstanding: open.reduce((s, i) => s + (outstanding(i.amount, i.amountPaid) || 0), 0),
    avgOverdue: days.length ? Math.round(days.reduce((s, d) => s + d, 0) / days.length) : null,
    resolved: pay.filter((i) => i.status === 'rezolvat').length,
  };
}
