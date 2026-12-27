// Rolurile din CargoBursa Agregate: BUYER (cumpărător), SUPPLIER (furnizor), CARRIER (transportator).
// Logică pură (testată în tests/unit/agg-roles.test.js). Rolurile deținute vin de pe server (agg_me.roles); rolul activ
// e doar contextul interfeței (culoare, meniu, panou) și se ține în browser. Drepturile le verifică serverul.

export const ROLE_KEYS = ['BUYER', 'SUPPLIER', 'CARRIER'];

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
    text: 'Basculante, autobetoniere, pompe sau utilaje: găsești curse și lucrări în zona ta.',
    cta: 'Intră ca transportator', activate: 'devino-transportator',
    items: [['curse', 'Curse disponibile', 'transportator/curse'], ['oferte', 'Oferte de transport', 'transportator/oferte'], ['flota', 'Flotă', 'transportator/flota'],
      ['active', 'Transporturi active', 'transportator/active'], ['istoric', 'Istoric și încasări', 'transportator/istoric']],
    bottom: ['panou', 'curse', 'oferte', 'flota'],
  },
};
export const roleByPath = (path) => ROLE_KEYS.find((k) => ROLES[k].path === path) || null;

// rolurile deținute: de la server; dacă serverul vechi nu le trimite, le deducem din aceleași câmpuri ca serverul
export function rolesOf(me) {
  if (!me) return [];
  if (Array.isArray(me.roles)) return ROLE_KEYS.filter((k) => me.roles.includes(k));
  const m = me.member, p = me.provider;
  return ROLE_KEYS.filter((k) => (k === 'BUYER' ? !!m && !m.suspended && (m.is_client_pf || m.is_client_pj)
    : k === 'SUPPLIER' ? !!p?.active && p.is_supplier : !!p?.active && (p.is_transporter || (p.services || []).length > 0)));
}

// rolul activ: cel cerut de ruta curentă (dacă e deținut), altfel cel salvat, altfel primul deținut
export function pickRole(held, saved, fromRoute) {
  if (fromRoute && held.includes(fromRoute)) return fromRoute;
  if (saved && held.includes(saved)) return saved;
  return held[0] || null;
}

// componentele unei oferte / comenzi care țin de fiecare rol
const CARRIER_COVERS = ['transport', 'pompare', 'manopera', 'utilaje'];
export const isCarrierWork = (covers) => (covers || []).some((c) => CARRIER_COVERS.includes(c));
export const isSupplierWork = (covers) => (covers || []).includes('material');
export const NEEDS = { SUPPLIER: ['material'], CARRIER: CARRIER_COVERS };

const DONE = ['livrat', 'finalizat'];
export const isActiveOrder = (o) => !DONE.includes(o.status) && o.status !== 'anulat';
// totalul comenzilor livrate / finalizate (plătite direct de client furnizorului; platforma nu încasează banii)
export const earned = (orders) => Math.round((orders || []).filter((o) => DONE.includes(o.status)).reduce((s, o) => s + (Number(o.total_ron) || 0), 0) * 100) / 100;

const KEY = 'agg:rol';
export const savedRole = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const saveRole = (r) => { try { if (r) localStorage.setItem(KEY, r); } catch { /* stocare blocată */ } };
