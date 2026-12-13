import { isValidPhone, todayISO } from './utils';
import { countryOfCity, cityCountryMismatch } from './data/geo';
import { countryName, vehicleTypesOf, isValidPostalCode, normalizePostalCode } from './data/constants';

export const EMPTY_LOAD = {
  fromCity: '', fromPostalCode: '', fromCountry: 'RO', toCity: '', toPostalCode: '', toCountry: 'DE', loadDate: '', unloadDate: '',
  weight: '', volume: '', pallets: '', vehicleType: '', vehicleTypes: [], price: '', contactName: '', phone: '', notes: '',
  loadType: 'complet', ldm: '', bidMode: 'licitatie', bidDeadline: '', bookNowPrice: '', auctionVisibility: 'public', autoAward: false, minDecrement: '10', distanceKm: '', loadWindow: '', unloadWindow: '', paymentTerms: '30',
};
export const EMPTY_TRUCK = {
  locCity: '', locPostalCode: '', locCountry: 'RO', destCity: '', destPostalCode: '', destCountry: '', availDate: '',
  vehicleType: '', vehicleTypes: [], capacity: '', pallets: '', volume: '', freePallets: '', freeLdm: '', contactName: '', phone: '', notes: '',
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
    optNum(v.ldm, 'Metri de podea', 13.6, e, 'ldm');
    if (v.loadType === 'grupaj' && !(num(v.pallets) > 0) && !(num(v.ldm) > 0)) e.pallets = 'La grupaj completează paleții sau metrii de podea';
    const mode = v.bidMode || 'contact';
    if (mode.includes('licitatie')) {
      if (!v.bidDeadline) e.bidDeadline = 'Alege termenul licitației';
      else if (Date.parse(v.bidDeadline) < Date.now() + 2 * 60e3) e.bidDeadline = 'Termenul trebuie să fie peste cel puțin 2 minute';
      else if (Date.parse(v.bidDeadline) > Date.now() + 60 * 86400e3) e.bidDeadline = 'Termen maxim: 60 de zile';
      else if (v.loadDate && Date.parse(v.bidDeadline) > new Date(v.loadDate + 'T23:59:59').getTime()) e.bidDeadline = 'Licitația trebuie să se încheie cel târziu în ziua încărcării';
      const d = num(v.minDecrement);
      if (v.minDecrement !== '' && v.minDecrement != null && (!(d >= 1) || d > 1000)) e.minDecrement = 'Pas minim între 1 și 1000 EUR';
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
    if (v.freePallets !== '' && v.freePallets != null && !(Number.isInteger(num(v.freePallets)) && num(v.freePallets) >= 1 && num(v.freePallets) <= 40)) e.freePallets = 'Paleți liberi: între 1 și 40';
    optNum(v.freeLdm, 'Metri liberi', 13.6, e, 'freeLdm');
  }
  // Orașul trebuie să fie în țara aleasă (ex. nu „Iași, Grecia”).
  const pairs = kind === 'load' ? [['fromCity', 'fromCountry'], ['toCity', 'toCountry']] : [['locCity', 'locCountry'], ['destCity', 'destCountry']];
  for (const [ck, tk] of pairs) {
    const city = String(v[ck] ?? '').trim();
    if (!e[ck] && cityCountryMismatch(city, v[tk])) e[ck] = `${city} este în ${countryName(countryOfCity(city))}, nu în ${countryName(v[tk])} – corectează țara sau orașul`;
  }
  // coduri poștale (opționale)
  const postalKeys = kind === 'load' ? ['fromPostalCode', 'toPostalCode'] : ['locPostalCode', 'destPostalCode'];
  for (const k of postalKeys) if (!isValidPostalCode(v[k])) e[k] = 'Cod poștal invalid (3–16 caractere: litere, cifre, spațiu sau cratimă)';
  if (!vehicleTypesOf(v).length) e.vehicleType = 'Alege cel puțin un tip de vehicul';
  req('contactName', 'Introdu numele persoanei de contact');
  if (!String(v.phone || '').trim()) e.phone = 'Introdu numărul de telefon';
  else if (!isValidPhone(v.phone)) e.phone = 'Număr de telefon invalid (ex. +40 7xx xxx xxx)';
  return e;
}

const toNum = (v) => (v === '' || v == null ? '' : Number(String(v).replace(',', '.')));
export function normalizeFields(kind, v) {
  const out = { ...v };
  for (const k of ['weight', 'capacity', 'volume', 'pallets', 'distanceKm', 'ldm', 'freePallets', 'freeLdm']) if (k in out) out[k] = toNum(out[k]);
  if (kind === 'load') {
    out.price = v.price === '' || v.price == null ? null : Number(v.price);
    const mode = v.bidMode || 'contact';
    out.bidMode = mode;
    out.bookNowPrice = mode.includes('fix') && v.bookNowPrice !== '' ? Number(v.bookNowPrice) : null;
    out.bidDeadline = mode.includes('licitatie') && v.bidDeadline ? new Date(v.bidDeadline).toISOString() : null;
    out.paymentTerms = v.paymentTerms ? Number(v.paymentTerms) : null;
    out.minDecrement = v.minDecrement === '' || v.minDecrement == null ? 10 : Number(v.minDecrement);
    out.autoAward = !!v.autoAward;
    out.auctionVisibility = v.auctionVisibility === 'sealed' ? 'sealed' : 'public';
    if (out.distanceKm === '') out.distanceKm = null;
    out.loadType = v.loadType === 'grupaj' ? 'grupaj' : 'complet';
  }
  for (const k of Object.keys(out)) if (typeof out[k] === 'string') out[k] = out[k].trim();
  // tipuri multiple: lista curată (fără duplicate), vehicleType = primul (compatibilitate cu anunțurile / feed-ul vechi)
  out.vehicleTypes = vehicleTypesOf(v);
  out.vehicleType = out.vehicleTypes[0] || '';
  for (const k of ['fromPostalCode', 'toPostalCode', 'locPostalCode', 'destPostalCode']) if (k in out) out[k] = normalizePostalCode(out[k]);
  return out;
}
export const isExpired = (l) => (l.kind === 'load' ? l.loadDate : l.availDate) < todayISO() && !!(l.kind === 'load' ? l.loadDate : l.availDate);
