// Preferințe UI locale (per utilizator, în localStorage): temă, sidebar, favorite, căutări salvate.
// Favoritele se sincronizează și pe server pentru utilizatorii autentificați (tabelul `favorites`); restul rămân locale.
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* mod privat */ } };

export const THEME_KEY = 'bt:theme';
export function getThemePref() { return get(THEME_KEY, 'system'); }
export function resolveTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function applyTheme(pref = getThemePref()) {
  const t = resolveTheme(pref);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0b1120' : '#0b1120');
  return t;
}
export function setThemePref(pref) { set(THEME_KEY, pref); return applyTheme(pref); }

export const getSidebarCollapsed = () => get('bt:sidebar', false);
export const setSidebarCollapsed = (v) => set('bt:sidebar', !!v);

const who = (uid) => uid || 'guest';
export const getFavs = (uid) => new Set(get(`bt:fav:${who(uid)}`, []));
export function toggleFav(uid, id) {
  const s = getFavs(uid);
  if (s.has(id)) s.delete(id); else s.add(id);
  set(`bt:fav:${who(uid)}`, [...s]);
  return s;
}
export function setFavsLocal(uid, ids) { set(`bt:fav:${who(uid)}`, [...ids]); return new Set(ids); }
export const getSaved = (uid) => get(`bt:saved:${who(uid)}`, []);
export function saveSearch(uid, name, filters) {
  const list = getSaved(uid).filter((s) => s.name !== name);
  list.unshift({ name, filters, at: Date.now() });
  set(`bt:saved:${who(uid)}`, list.slice(0, 12));
  return getSaved(uid);
}
export function deleteSearch(uid, name) {
  set(`bt:saved:${who(uid)}`, getSaved(uid).filter((s) => s.name !== name));
  return getSaved(uid);
}

// Aplicația aleasă la deschidere: 'bursa' (CargoBursa pentru firme) sau 'extra' (CargoExtra); null = încă nealeasă
export const getAppMode = () => { const m = get('bt:mode', null); return m === 'bursa' || m === 'extra' ? m : null; };
export const setAppMode = (m) => set('bt:mode', m === 'bursa' || m === 'extra' ? m : null);
