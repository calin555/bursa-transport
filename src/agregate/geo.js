// Județe și localități din România cu coordonate aproximative (centrul localității).
// Folosite la: centrarea hărții, distanțe orientative și paginile locale (SEO). Clientul își fixează punctul exact pe hartă.
import { stripDiacritics } from '../utils.js';

// [cod, nume, reședință, lat, lng]
export const COUNTIES = [
  ['AB', 'Alba', 'Alba Iulia', 46.07, 23.58], ['AR', 'Arad', 'Arad', 46.18, 21.31], ['AG', 'Argeș', 'Pitești', 44.86, 24.87],
  ['BC', 'Bacău', 'Bacău', 46.57, 26.91], ['BH', 'Bihor', 'Oradea', 47.07, 21.92], ['BN', 'Bistrița-Năsăud', 'Bistrița', 47.13, 24.50],
  ['BT', 'Botoșani', 'Botoșani', 47.75, 26.67], ['BV', 'Brașov', 'Brașov', 45.65, 25.61], ['BR', 'Brăila', 'Brăila', 45.27, 27.96],
  ['B', 'București', 'București', 44.43, 26.10], ['BZ', 'Buzău', 'Buzău', 45.15, 26.82], ['CS', 'Caraș-Severin', 'Reșița', 45.30, 21.89],
  ['CL', 'Călărași', 'Călărași', 44.20, 27.33], ['CJ', 'Cluj', 'Cluj-Napoca', 46.77, 23.59], ['CT', 'Constanța', 'Constanța', 44.18, 28.63],
  ['CV', 'Covasna', 'Sfântu Gheorghe', 45.86, 25.79], ['DB', 'Dâmbovița', 'Târgoviște', 44.93, 25.46], ['DJ', 'Dolj', 'Craiova', 44.32, 23.80],
  ['GL', 'Galați', 'Galați', 45.44, 28.05], ['GR', 'Giurgiu', 'Giurgiu', 43.90, 25.97], ['GJ', 'Gorj', 'Târgu Jiu', 45.04, 23.27],
  ['HR', 'Harghita', 'Miercurea Ciuc', 46.36, 25.80], ['HD', 'Hunedoara', 'Deva', 45.88, 22.90], ['IL', 'Ialomița', 'Slobozia', 44.56, 27.37],
  ['IS', 'Iași', 'Iași', 47.16, 27.59], ['IF', 'Ilfov', 'Buftea', 44.56, 25.95], ['MM', 'Maramureș', 'Baia Mare', 47.66, 23.58],
  ['MH', 'Mehedinți', 'Drobeta-Turnu Severin', 44.63, 22.66], ['MS', 'Mureș', 'Târgu Mureș', 46.54, 24.56], ['NT', 'Neamț', 'Piatra Neamț', 46.93, 26.37],
  ['OT', 'Olt', 'Slatina', 44.43, 24.37], ['PH', 'Prahova', 'Ploiești', 44.94, 26.02], ['SM', 'Satu Mare', 'Satu Mare', 47.79, 22.89],
  ['SJ', 'Sălaj', 'Zalău', 47.19, 23.06], ['SB', 'Sibiu', 'Sibiu', 45.79, 24.15], ['SV', 'Suceava', 'Suceava', 47.65, 26.26],
  ['TR', 'Teleorman', 'Alexandria', 43.97, 25.33], ['TM', 'Timiș', 'Timișoara', 45.75, 21.23], ['TL', 'Tulcea', 'Tulcea', 45.18, 28.80],
  ['VS', 'Vaslui', 'Vaslui', 46.64, 27.73], ['VL', 'Vâlcea', 'Râmnicu Vâlcea', 45.10, 24.37], ['VN', 'Vrancea', 'Focșani', 45.70, 27.18],
].map(([code, name, seat, lat, lng]) => ({ code, name, seat, lat, lng }));

// alte localități, pe județe: [nume, lat, lng]
const TOWNS = {
  AB: [['Sebeș', 45.96, 23.57], ['Aiud', 46.31, 23.72], ['Blaj', 46.18, 23.92], ['Cugir', 45.84, 23.37]],
  AR: [['Ineu', 46.43, 21.84], ['Lipova', 46.09, 21.69], ['Pecica', 46.17, 21.07]],
  AG: [['Câmpulung', 45.27, 25.05], ['Curtea de Argeș', 45.14, 24.67], ['Mioveni', 44.96, 24.94]],
  BC: [['Onești', 46.25, 26.76], ['Moinești', 46.47, 26.49], ['Comănești', 46.42, 26.44]],
  BH: [['Salonta', 46.80, 21.65], ['Beiuș', 46.67, 22.35], ['Aleșd', 47.06, 22.40], ['Marghita', 47.35, 22.34]],
  BN: [['Năsăud', 47.28, 24.41], ['Beclean', 47.18, 24.18]],
  BT: [['Dorohoi', 47.95, 26.40]],
  BV: [['Făgăraș', 45.84, 24.97], ['Codlea', 45.70, 25.45], ['Săcele', 45.62, 25.69], ['Râșnov', 45.59, 25.46]],
  BR: [['Ianca', 45.13, 27.47]],
  BZ: [['Râmnicu Sărat', 45.38, 27.04], ['Nehoiu', 45.42, 26.31]],
  CS: [['Caransebeș', 45.42, 22.22], ['Bocșa', 45.37, 21.71]],
  CL: [['Oltenița', 44.09, 26.64]],
  CJ: [['Huedin', 46.87, 23.03], ['Turda', 46.57, 23.78], ['Câmpia Turzii', 46.55, 23.88], ['Dej', 47.14, 23.87], ['Gherla', 47.03, 23.91], ['Florești', 46.75, 23.49], ['Apahida', 46.81, 23.74]],
  CT: [['Mangalia', 43.82, 28.58], ['Medgidia', 44.25, 28.27], ['Năvodari', 44.32, 28.61], ['Cernavodă', 44.34, 28.03]],
  CV: [['Târgu Secuiesc', 46.00, 26.14]],
  DB: [['Moreni', 44.98, 25.64], ['Găești', 44.72, 25.32], ['Pucioasa', 45.08, 25.43]],
  DJ: [['Băilești', 44.03, 23.35], ['Calafat', 43.99, 22.93], ['Filiași', 44.55, 23.52]],
  GL: [['Tecuci', 45.85, 27.43]],
  GR: [['Bolintin-Vale', 44.45, 25.76]],
  GJ: [['Motru', 44.80, 22.97], ['Rovinari', 44.91, 23.16]],
  HR: [['Odorheiu Secuiesc', 46.30, 25.29], ['Gheorgheni', 46.72, 25.60], ['Toplița', 46.92, 25.35]],
  HD: [['Hunedoara', 45.75, 22.90], ['Petroșani', 45.42, 23.37], ['Orăștie', 45.84, 23.20]],
  IL: [['Urziceni', 44.72, 26.64], ['Fetești', 44.38, 27.83]],
  IS: [['Pașcani', 47.25, 26.72], ['Hârlău', 47.43, 26.90], ['Târgu Frumos', 47.21, 27.01]],
  IF: [['Voluntari', 44.49, 26.19], ['Otopeni', 44.55, 26.07], ['Popești-Leordeni', 44.38, 26.17], ['Bragadiru', 44.37, 25.98]],
  MM: [['Sighetu Marmației', 47.93, 23.89], ['Borșa', 47.66, 24.66], ['Târgu Lăpuș', 47.45, 23.86]],
  MH: [['Strehaia', 44.62, 23.20], ['Orșova', 44.72, 22.40]],
  MS: [['Reghin', 46.78, 24.70], ['Sighișoara', 46.22, 24.79], ['Târnăveni', 46.33, 24.28], ['Luduș', 46.48, 24.10]],
  NT: [['Roman', 46.92, 26.93], ['Târgu Neamț', 47.20, 26.36]],
  OT: [['Caracal', 44.11, 24.35], ['Balș', 44.35, 24.10], ['Corabia', 43.77, 24.50]],
  PH: [['Câmpina', 45.13, 25.74], ['Băicoi', 45.04, 25.86], ['Mizil', 45.01, 26.44]],
  SM: [['Carei', 47.68, 22.47], ['Negrești-Oaș', 47.87, 23.43]],
  SJ: [['Șimleu Silvaniei', 47.23, 22.80], ['Jibou', 47.26, 23.26]],
  SB: [['Mediaș', 46.16, 24.35], ['Cisnădie', 45.71, 24.15], ['Avrig', 45.71, 24.38]],
  SV: [['Rădăuți', 47.84, 25.92], ['Fălticeni', 47.46, 26.30], ['Câmpulung Moldovenesc', 47.53, 25.55], ['Vatra Dornei', 47.35, 25.36]],
  TR: [['Roșiorii de Vede', 44.11, 24.99], ['Turnu Măgurele', 43.75, 24.87]],
  TM: [['Lugoj', 45.69, 21.90], ['Sânnicolau Mare', 46.07, 20.63], ['Jimbolia', 45.79, 20.72]],
  TL: [['Măcin', 45.25, 28.14], ['Babadag', 44.89, 28.72]],
  VS: [['Bârlad', 46.23, 27.67], ['Huși', 46.67, 28.06]],
  VL: [['Drăgășani', 44.66, 24.26]],
  VN: [['Adjud', 46.10, 27.18], ['Mărășești', 45.88, 27.23]],
};

export const slugify = (s) => stripDiacritics(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const PLACES = COUNTIES.flatMap((c) => [
  { name: c.seat, county: c.code, lat: c.lat, lng: c.lng, seat: true },
  ...(TOWNS[c.code] || []).map(([name, lat, lng]) => ({ name, county: c.code, lat, lng, seat: false })),
]);
const BY_CODE = Object.fromEntries(COUNTIES.map((c) => [c.code, c]));
export const countyOf = (code) => BY_CODE[code] || null;
export const countyName = (code) => BY_CODE[code]?.name || code || 'nespecificat';
export const placesIn = (code) => PLACES.filter((p) => p.county === code);
export const findPlace = (name, county) => {
  const k = slugify(name || '');
  return k ? PLACES.find((p) => slugify(p.name) === k && (!county || p.county === county)) || null : null;
};
// linie dreaptă, km (aceeași formulă ca private.agg_km din baza de date)
export function kmBetween(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))));
}
