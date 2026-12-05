// Validări locale (aceleași reguli sunt aplicate și pe server: private.ro_cui_valid / private.iban_valid)
export function roCuiValid(v) {
  const d = String(v || '').toUpperCase().replace(/^RO/, '').replace(/\s/g, '');
  if (!/^\d{2,10}$/.test(d)) return false;
  const key = '753217532', body = d.slice(0, -1).padStart(9, '0');
  let s = 0; for (let i = 0; i < 9; i++) s += Number(body[i]) * Number(key[i]);
  let c = (s * 10) % 11; if (c === 10) c = 0;
  return c === Number(d[d.length - 1]);
}
export function ibanValid(v) {
  const s = String(v || '').toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('RO') && s.length !== 24) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let m = 0; for (const ch of r) m = (m * 10 + Number(ch)) % 97;
  return m === 1;
}
export const formatIban = (v) => String(v || '').toUpperCase().replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
