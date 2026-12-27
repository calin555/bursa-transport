// Rolurile din CargoBursa Agregate: BUYER (cumpărător), SUPPLIER (furnizor), CARRIER (transportator), EQUIPMENT (utilaje și servicii).
// Logică pură (testată în tests/unit/agg-roles.test.js). Rolurile deținute vin de pe server (agg_me.roles); rolul activ
// e doar contextul interfeței (culoare, meniu, panou) și se ține în browser. Drepturile le verifică serverul.

export const ROLE_KEYS = ['BUYER', 'SUPPLIER', 'CARRIER', 'EQUIPMENT'];

// path: ruta panoului; items: secțiunile panoului [cheie, etichetă, rută]; bottom: meniul inferior pe mobil
export const ROLES = {
  BUYER: {
    path: 'cumparator', label: 'Cumpărător', title: 'Vreau să cumpăr', tone: 'portocaliu',
    text: 'Ceri oferte pentru nisip, pietriș, beton sau asfalt și compari prețurile cu transport inclus.',
    cta: 'Solicită ofertă', activate: 'cont',
    items: [['solicita', 'Solicită ofertă', 'cere-oferta'], ['cereri', 'Cererile mele', 'cumparator/cereri'], ['oferte', 'Oferte primite', 'cumparator/oferte'],
      ['comenzi', 'Comenzi', 'cumparator/comenzi'], ['apropiere', 'Furnizori din apropiere', 'cumparator/apropiere']],
    bottom: ['panou', 'solicita', 'oferte', 'comenzi'],
  },
  SUPPLIER: {
    path: 'furnizor', label: 'Furnizor', title: 'Sunt furnizor', tone: 'albastru',
    text: 'Balastieră, carieră, depozit sau stație: primești cererile din zonă și trimiți oferte.',
    cta: 'Intră ca furnizor', activate: 'devino-furnizor',
    items: [['cereri', 'Cereri disponibile', 'furnizor/cereri'], ['oferte', 'Oferte trimise', 'furnizor/oferte'], ['catalog', 'Catalog produse', 'furnizor/catalog'],
      ['preturi', 'Prețuri și stocuri', 'furnizor/preturi'], ['puncte', 'Puncte de lucru', 'furnizor/puncte'], ['vanzari', 'Vânzări', 'furnizor/vanzari']],
    bottom: ['panou', 'cereri', 'oferte', 'catalog'],
  },
  CARRIER: {
    path: 'transportator', label: 'Transportator', title: 'Sunt transportator', tone: 'verde',
    text: 'Basculante, camioane și autobetoniere: găsești curse de transport în zona ta.',
    cta: 'Intră ca transportator', activate: 'devino-transportator',
    items: [['curse', 'Curse disponibile', 'transportator/curse'], ['oferte', 'Oferte de transport', 'transportator/oferte'], ['flota', 'Flotă', 'transportator/flota'],
      ['active', 'Transporturi active', 'transportator/active'], ['istoric', 'Istoric și încasări', 'transportator/istoric']],
    bottom: ['panou', 'curse', 'oferte', 'flota'],
  },
  EQUIPMENT: {
    path: 'utilaje', label: 'Utilaje și servicii', title: 'Dețin utilaje', tone: 'mov',
    text: 'Excavatoare, buldozere, macarale, pompe sau finisoare: închirieri și lucrări din raza ta de lucru.',
    cta: 'Înscrie utilajele', activate: 'devino-utilaje',
    items: [['lucrari', 'Lucrări disponibile', 'utilaje/lucrari'], ['oferte', 'Oferte', 'utilaje/oferte'], ['utilaje', 'Utilajele mele', 'utilaje/utilaje']],
    bottom: ['panou', 'lucrari', 'oferte', 'utilaje'],
  },
};
export const roleByPath = (path) => ROLE_KEYS.find((k) => ROLES[k].path === path) || null;

// rolurile deținute: de la server; dacă serverul vechi nu le trimite, le deducem din aceleași câmpuri ca serverul
export function rolesOf(me) {
  if (!me) return [];
  if (Array.isArray(me.roles)) return ROLE_KEYS.filter((k) => me.roles.includes(k));
  const m = me.member, p = me.provider;
  return ROLE_KEYS.filter((k) => (k === 'BUYER' ? !!m && !m.suspended && (m.is_client_pf || m.is_client_pj)
    : k === 'SUPPLIER' ? !!p?.active && p.is_supplier : k === 'CARRIER' ? !!p?.active && p.is_transporter : !!p?.active && (p.services || []).length > 0));
}

// rolul activ: cel cerut de ruta curentă (dacă e deținut), altfel cel salvat, altfel primul deținut
export function pickRole(held, saved, fromRoute) {
  if (fromRoute && held.includes(fromRoute)) return fromRoute;
  if (saved && held.includes(saved)) return saved;
  return held[0] || null;
}

// componentele unei oferte / comenzi care țin de fiecare rol
const EQUIPMENT_COVERS = ['utilaje', 'pompare', 'manopera'];
export const isCarrierWork = (covers) => (covers || []).includes('transport');
export const isEquipmentWork = (covers) => (covers || []).some((c) => EQUIPMENT_COVERS.includes(c));
export const isSupplierWork = (covers) => (covers || []).includes('material');
export const NEEDS = { SUPPLIER: ['material'], CARRIER: ['transport'], EQUIPMENT: EQUIPMENT_COVERS };

const DONE = ['livrat', 'finalizat'];
export const isActiveOrder = (o) => !DONE.includes(o.status) && o.status !== 'anulat';
// totalul comenzilor livrate / finalizate (plătite direct de client furnizorului; platforma nu încasează banii)
export const earned = (orders) => Math.round((orders || []).filter((o) => DONE.includes(o.status)).reduce((s, o) => s + (Number(o.total_ron) || 0), 0) * 100) / 100;

const KEY = 'agg:rol';
export const savedRole = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const saveRole = (r) => { try { if (r) localStorage.setItem(KEY, r); } catch { /* stocare blocată */ } };
