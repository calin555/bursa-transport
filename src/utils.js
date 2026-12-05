export const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());
export const addDays = (n, from = new Date()) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  d.setDate(d.getDate() + n);
  return toISO(d);
};

export function fmtDate(iso) {
  if (!iso) return 'nespecificat';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
export function fmtShort(iso) {
  if (!iso) return 'nespecificat';
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
}

export function normalizePhone(p) {
  return String(p || '').replace(/[^\d+]/g, '');
}
export function telHref(p) {
  return `tel:${normalizePhone(p)}`;
}
export function waHref(p, text) {
  let n = normalizePhone(p);
  if (n.startsWith('+')) n = n.slice(1);
  else if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = '40' + n.slice(1);
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
export const isValidPhone = (p) => /^\+?[\d\s().-]{8,20}$/.test(String(p || '').trim()) && normalizePhone(p).replace('+', '').length >= 8;

export const stripDiacritics = (s) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[șş]/gi, 's').replace(/[țţ]/gi, 't');
export const norm = (s) => stripDiacritics(s).toLowerCase().trim();

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const hasVal = (v) => v !== '' && v != null && v !== undefined;
export const orUnspec = (v) => (hasVal(v) ? v : 'nespecificat');
