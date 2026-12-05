import { isValidPhone, todayISO } from './utils';

export const EMPTY_LOAD = {
  fromCity: '', fromCountry: 'RO', toCity: '', toCountry: 'DE', loadDate: '', unloadDate: '',
  weight: '', volume: '', pallets: '', vehicleType: '', price: '', contactName: '', phone: '', notes: '',
  bidMode: 'licitatie', bidDeadline: '', bookNowPrice: '', distanceKm: '', loadWindow: '', unloadWindow: '', paymentTerms: '30',
};
export const EMPTY_TRUCK = {
  locCity: '', locCountry: 'RO', destCity: '', destCountry: '', availDate: '',
  vehicleType: '', capacity: '', pallets: '', volume: '', contactName: '', phone: '', notes: '',
};
export const emptyFor = (kind) => ({ ...(kind === 'load' ? EMPTY_LOAD : EMPTY_TRUCK) });

const num = (v) => (v === '' || v == null ? NaN : Number(String(v).replace(',', '.')));
const optNum = (v, label, max, errs, key) => {
  if (v === '' || v == null) return;
  const n = num(v);
  if (!(n >= 0) || n > max) errs[key] = `${label}: valoare invalidă`;
};

export function validate(kind, v) {
  const e = {};
  const req = (k, msg) => { if (!String(v[k] ?? '').trim()) e[k] = msg; };
  if (kind === 'load') {
    req('fromCity', 'Introdu orașul de încărcare');
    req('toCity', 'Introdu orașul de descărcare');
    req('loadDate', 'Alege data încărcării');
    if (v.unloadDate && v.loadDate && v.unloadDate < v.loadDate) e.unloadDate = 'Descărcarea nu poate fi înaintea încărcării';
    const w = num(v.weight);
    if (!(w > 0) || w > 100) e.weight = 'Greutate în tone (0 – 100)';
    optNum(v.volume, 'Volum', 200, e, 'volume');
    optNum(v.pallets, 'Paleți', 100, e, 'pallets');
    optNum(v.price, 'Preț', 1000000, e, 'price');
    optNum(v.distanceKm, 'Distanță', 10000, e, 'distanceKm');
    const mode = v.bidMode || 'contact';
    if (mode.includes('licitatie')) {
      if (!v.bidDeadline) e.bidDeadline = 'Alege termenul licitației';
      else if (Date.parse(v.bidDeadline) <= Date.now()) e.bidDeadline = 'Termenul trebuie să fie în viitor';
    }
    if (mode.includes('fix')) {
      const b = num(v.bookNowPrice);
      if (!(b >= 10) || b > 1000000) e.bookNowPrice = 'Introdu prețul „Rezervă acum” (EUR)';
    }
  } else {
    req('locCity', 'Introdu locația curentă');
    req('availDate', 'Alege data disponibilității');
    const c = num(v.capacity);
    if (!(c > 0) || c > 100) e.capacity = 'Capacitate în tone (0 – 100)';
    optNum(v.pallets, 'Paleți', 100, e, 'pallets');
    optNum(v.volume, 'Volum', 200, e, 'volume');
  }
  req('vehicleType', 'Alege tipul de vehicul');
  req('contactName', 'Introdu numele persoanei de contact');
  if (!String(v.phone || '').trim()) e.phone = 'Introdu numărul de telefon';
  else if (!isValidPhone(v.phone)) e.phone = 'Număr de telefon invalid (ex. +40 7xx xxx xxx)';
  return e;
}

const toNum = (v) => (v === '' || v == null ? '' : Number(String(v).replace(',', '.')));
export function normalizeFields(kind, v) {
  const out = { ...v };
  for (const k of ['weight', 'capacity', 'volume', 'pallets', 'distanceKm']) if (k in out) out[k] = toNum(out[k]);
  if (kind === 'load') {
    out.price = v.price === '' || v.price == null ? null : Number(v.price);
    const mode = v.bidMode || 'contact';
    out.bidMode = mode;
    out.bookNowPrice = mode.includes('fix') && v.bookNowPrice !== '' ? Number(v.bookNowPrice) : null;
    out.bidDeadline = mode.includes('licitatie') && v.bidDeadline ? new Date(v.bidDeadline).toISOString() : null;
    out.paymentTerms = v.paymentTerms ? Number(v.paymentTerms) : null;
    if (out.distanceKm === '') out.distanceKm = null;
  }
  for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = out[k].trim();
  return out;
}
export const isExpired = (l) => (l.kind === 'load' ? l.loadDate : l.availDate) < todayISO() && !!(l.kind === 'load' ? l.loadDate : l.availDate);
