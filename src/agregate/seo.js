// Paginile publice ale modulului: conținutul lor e definit o singură dată aici și folosit de două ori –
// la build (vite.config.js scrie câte un HTML complet pentru fiecare adresă, indexabil fără JavaScript) și în aplicație (SeoPage.jsx).
// Fără prețuri sau furnizori inventați: cifrele de piață vin live din baza de date, în aplicație.
import { COUNTIES, PLACES, kmBetween, placesIn, slugify } from './geo.js';
import { MATERIALS, VEHICLES, materialOf } from './materials.js';
import { asphaltTonnes } from './logic.js';
import { BRAND } from './site.js';

const MAIN = ['nisip', 'balast', 'pietris', 'piatra-sparta', 'pamant-vegetal', 'beton', 'asfalt-la-cald'];     // material × județ
const FEATURED = [['balast', 'Huedin'], ['nisip', 'Huedin'], ['nisip', 'Cluj-Napoca'], ['piatra-sparta', 'Huedin'], ['balast', 'Cluj-Napoca'], ['nisip', 'Turda'], ['balast', 'Dej']];
const inCounty = (c) => (c.code === 'B' ? 'în București' : `în județul ${c.name}`);
const n1 = (x) => x.toLocaleString('ro-RO', { maximumFractionDigits: 1 });
const near = (p, n = 8) => PLACES.filter((x) => x !== p && x.name !== p.name).map((x) => ({ ...x, km: kmBetween(p, x) })).sort((a, b) => a.km - b.km).slice(0, n);

export function seoPages() {
  const list = [
    { path: 'transport-basculanta/', kind: 'transport', h1: 'Transport cu basculanta', title: 'Transport basculantă: oferte de la transportatori', desc: 'Ai deja materialul? Cere oferte de transport cu basculanta, la cursă, kilometru, tonă sau oră, de la transportatorii din zona ta.' },
    { path: 'agregate-de-constructii-cu-transport/', kind: 'general', h1: 'Agregate de construcții cu transport', title: 'Agregate de construcții cu transport inclus', desc: 'Nisip, balast, pietriș și piatră spartă livrate la adresa ta. Publici o singură cerere și compari ofertele după prețul total.' },
    { path: 'asfaltare/', kind: 'asfaltare', h1: 'Lucrări de asfaltare', title: 'Asfaltare curți, parcări și drumuri: cere oferte', desc: 'Trimiți suprafața și grosimea stratului, iar firmele de asfaltare îți dau prețul complet, cu mixtură, transport, utilaje și manoperă.' },
    { path: 'pompe-de-beton/', kind: 'pompe', h1: 'Pompe de beton', title: 'Pompă de beton cu operator: cere oferte', desc: 'Cere pompare odată cu betonul sau separat. Compari prețul, lungimea brațului și distanța.' },
    ...MATERIALS.filter((m) => m.slug !== 'alte-materiale').map((m) => ({ path: `${m.slug}/`, kind: 'material', m: m.slug, h1: `${m.name} cu livrare`, ...(m.section
      ? { title: `${m.name}: cere oferte de la stații`, desc: `${m.short} Compară ofertele stațiilor după prețul total, cu transport și servicii.` }
      : { title: `${m.name} cu livrare: granulații, densitate, oferte`, desc: `${m.short} Vezi granulațiile uzuale, cât încape într-o basculantă și cere oferte cu transport inclus.` }) })),
    ...COUNTIES.map((c) => ({ path: `livrare/${c.code === 'B' ? 'bucuresti' : 'judetul-' + slugify(c.name)}/`, kind: 'judet', c: c.code, lat: c.lat, lng: c.lng, h1: `Agregate cu livrare ${inCounty(c)}`, title: `Agregate cu livrare ${inCounty(c)}: nisip, balast, pietriș`, desc: `Cere oferte pentru nisip, balast, pietriș și piatră spartă cu livrare ${inCounty(c)} și compară prețul total cu transport.` })),
    ...PLACES.filter((p) => p.county !== 'B').map((p) => ({ path: `livrare/${slugify(p.name)}/`, kind: 'localitate', c: p.county, p: p.name, lat: p.lat, lng: p.lng, h1: `Nisip, balast și pietriș cu livrare în ${p.name}`, title: `Agregate cu livrare în ${p.name}: nisip, balast, pietriș`, desc: `Cere oferte pentru agregate livrate în ${p.name} și împrejurimi. Publici cererea gratuit și compari prețul total, distanța și termenul.` })),
    ...MAIN.flatMap((s) => COUNTIES.map((c) => { const m = materialOf(s); return { path: `${s}/${slugify(c.name)}/`, kind: 'material-judet', m: s, c: c.code, lat: c.lat, lng: c.lng, h1: `${m.name} cu transport ${inCounty(c)}`, title: `${m.name} cu transport ${c.code === 'B' ? 'București' : c.name}`, desc: `${m.name} cu livrare ${inCounty(c)}. Compară ofertele furnizorilor și transportatorilor după prețul total, distanță și termen.` }; })),
    ...FEATURED.map(([s, name]) => { const m = materialOf(s), p = PLACES.find((x) => x.name === name); return { path: `${s}/${slugify(name)}/`, kind: 'material-localitate', m: s, c: p.county, p: name, lat: p.lat, lng: p.lng, h1: `${m.name} cu livrare în ${name}`, title: `${m.name} cu livrare ${name}`, desc: `${m.name} livrat în ${name} și în localitățile din jur. Cere oferte și compară prețul total, cu transport.` }; }),
  ];
  return list.map((x) => ({ ...x, title: `${x.title} | ${BRAND}` }));
}
let cache = null;
export const findSeoPage = (path) => { cache ||= new Map(seoPages().map((p) => [p.path, p])); const k = String(path || '').replace(/^\/+/, '').replace(/\/*$/, '/'); return cache.get(k) || null; };

function truckRows(m) {
  const [lo, hi] = m.density;
  return ['basc_7_5', 'camion_4x2', 'camion_6x4', 'camion_8x4', 'semiremorca'].map((k) => { const v = VEHICLES[k]; return [v.label, `circa ${n1(v.payload)} t`, `${n1(v.payload / hi)}–${n1(v.payload / lo)} m³`]; });
}
// blocuri: { h, p?, list?, table?: { head, rows }, links?: [[text, cale]] } – text simplu, fără HTML
export function seoBlocks(pg) {
  const m = pg.m && materialOf(pg.m), c = pg.c && COUNTIES.find((x) => x.code === pg.c), out = [];
  const place = pg.p ? PLACES.find((x) => x.name === pg.p && x.county === pg.c) : null, where = place ? `în ${place.name}` : c ? inCounty(c) : '';
  if (m) {
    out.push({ h: `La ce se folosește ${m.art}`, list: m.uses, p: m.tip });
    if (m.section === 'asfalt') out.push({ h: 'Câte tone îmi trebuie', p: `Cantitatea = suprafața × grosimea stratului compactat × densitatea. Tabelul folosește ${n1((m.density[0] + m.density[1]) / 2)} t/m³, o valoare orientativă; cere densitatea mixturii de la stație.`, table: { head: ['Grosime strat', '100 m²', '500 m²'], rows: [3, 4, 5, 6, 8].map((h) => [`${h} cm`, ...[100, 500].map((a) => `${n1(asphaltTonnes(a, h, (m.density[0] + m.density[1]) / 2))} t`)]) } });
    else if (m.section === 'beton') out.push({ h: 'Cât material îmi trebuie', p: 'Volumul = lungimea × lățimea × grosimea. Adaugă o mică rezervă pentru pierderi și neregularități, după indicația constructorului.', table: { head: ['Grosime', '20 m²', '50 m²', '100 m²'], rows: (pg.m === 'beton' ? [10, 15, 20, 30] : [2, 5, 7]).map((h) => [`${h} cm`, ...[20, 50, 100].map((a) => `${n1(a * h / 100)} m³`)]) } });
    else out.push({ h: 'Cât încape într-o basculantă', p: `Densitatea orientativă a materialului în vrac este de ${n1(m.density[0])}–${n1(m.density[1])} tone pe metru cub. Umiditatea și compactarea o schimbă, iar sarcina legală depinde de vehicul.`, table: { head: ['Vehicul', 'Sarcină utilă', 'Volum aproximativ'], rows: truckRows(m) } });
    if (m.section === 'beton') out.push({ h: 'Ce scrii în cerere', list: ['Clasa betonului și, dacă le știi, consistența și expunerea', 'Data și ora turnării și ritmul de livrare de care are nevoie echipa', 'Dacă ai nevoie de pompă și până unde trebuie să ajungă brațul', 'Accesul pentru autobetonieră și locul de spălare'] });
    if (m.section === 'asfalt') out.push({ h: 'Ce scrii în cerere', list: ['Suprafața și grosimea stratului sau cantitatea în tone', 'Tipul mixturii, dacă îl știi din proiect', 'Pe ce se așterne: balast compactat, asfalt vechi, beton', 'Dacă vrei doar mixtura, mixtura cu transport sau lucrarea completă'] });
    if (!c) out.push({ h: { beton: 'Clase și sortimente', asfalt: 'Tipuri de mixturi' }[m.section] || 'Granulații uzuale', list: m.gran });
  }
  if (pg.kind === 'transport') {
    out.push({ h: 'Cum se tarifează transportul', list: ['Pe cursă: preț fix pentru un drum, potrivit pentru cantități mici', 'Pe kilometru: se ține cont și de drumul de întoarcere, întreabă dacă este inclus', 'Pe tonă: util la cantități mari, cu bon de cântar la fiecare cursă', 'Pe oră: pentru șantiere cu mai multe drumuri scurte într-o zi'] });
    out.push({ h: 'Ce vehicul ți se potrivește', p: 'Verifică lățimea drumului, podurile cu limită de tonaj și spațiul de basculare. O semiremorcă are nevoie de loc drept și de înălțime liberă când ridică bena.', table: { head: ['Vehicul', 'Sarcină utilă orientativă'], rows: Object.values(VEHICLES).filter((v) => v.payload).map((v) => [v.label, `circa ${n1(v.payload)} t`]) } });
  }
  if (pg.kind === 'asfaltare') {
    out.push({ h: 'Ce poate include oferta', list: ['Mixtura asfaltică și transportul de la stație', 'Finisorul, compactorul și celelalte utilaje', 'Manopera echipei', 'Pregătirea stratului suport, dacă o ceri în observații'] });
    out.push({ h: 'Cantitatea orientativă de asfalt', p: 'Calcul la 2,35 t/m³. Grosimea stratului se stabilește după trafic și după stratul de dedesubt.', table: { head: ['Suprafață', '4 cm', '5 cm', '6 cm'], rows: [100, 250, 500, 1000].map((a) => [`${n1(a)} m²`, ...[4, 5, 6].map((h) => `${n1(asphaltTonnes(a, h, 2.35))} t`)]) } });
  }
  if (pg.kind === 'pompe') out.push({ h: 'Cum alegi pompa', list: ['Măsoară distanța orizontală și înălțimea până la cel mai îndepărtat punct de turnare', 'Verifică locul de calare: teren stabil, fără linii electrice deasupra', 'Întreabă ce include prețul: deplasare, timp minim, amorsare, spălare', 'Potrivește ritmul pompei cu sosirea autobetonierelor'] });
  if (pg.kind === 'general' || (c && !m)) out.push({ h: 'Ce material îți trebuie', links: MATERIALS.filter((x) => x.slug !== 'alte-materiale' && (pg.kind !== 'general' || !x.section)).map((x) => [`${x.name}: ${x.short}`, c && MAIN.includes(x.slug) ? `${x.slug}/${slugify(c.name)}/` : `${x.slug}/`]) });
  if (place || c) {
    const from = place || PLACES.find((x) => x.county === c.code && x.seat);
    out.push({ h: `Localități apropiate de ${from.name}`, p: `Transportul contează mult în prețul final, așa că un furnizor din apropiere poate fi mai ieftin chiar cu un preț pe tonă mai mare. Distanțele de mai jos sunt în linie dreaptă; pe șosea sunt mai mari.`, links: near(from).filter((x) => x.county !== 'B').map((x) => [`${x.name}, circa ${x.km} km`, `livrare/${slugify(x.name)}/`]) });
    if (!place && placesIn(c.code).length > 1) out.push({ h: `Livrare ${where}`, links: placesIn(c.code).map((x) => [x.name, `livrare/${slugify(x.name)}/`]) });
  }
  if (pg.kind === 'material' && MAIN.includes(pg.m)) out.push({ h: `${m.name} pe județe`, links: COUNTIES.map((x) => [x.name, `${pg.m}/${slugify(x.name)}/`]) });
  if (pg.kind === 'general') out.push({ h: 'Livrare pe județe', links: COUNTIES.map((x) => [x.name, `livrare/${x.code === 'B' ? 'bucuresti' : 'judetul-' + slugify(x.name)}/`]) });
  out.push({ h: 'Cum ceri oferte', list: ['Publici cererea cu materialul, cantitatea și locul livrării. Nu trebuie să treci un buget.', 'Furnizorii și transportatorii din apropiere îți trimit prețul materialului și al transportului.', 'Compari totalul, distanța, termenul și recenziile, apoi alegi. Plătești direct furnizorului.'] });
  return out;
}
export function crumbs(pg) {
  const c = pg.c && COUNTIES.find((x) => x.code === pg.c), m = pg.m && materialOf(pg.m), r = [['Agregate', '']];
  if (m && pg.kind !== 'material') r.push([m.name, `${m.slug}/`]);
  if (!m && pg.kind === 'localitate' && c) r.push([c.name, `livrare/judetul-${slugify(c.name)}/`]);
  return [...r, [pg.h1, pg.path]];
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
// HTML static pentru roboți și pentru prima afișare; React îl înlocuiește la pornire
export function staticBody(pg, base) {
  const a = ([t, p]) => `<a href="${esc(base + p)}">${esc(t)}</a>`;
  if (!pg) return `<main class="agg-static"><h1>Agregate livrate direct la tine</h1><p>Compară prețurile furnizorilor și transportatorilor din zona ta.</p><h2>Materiale</h2><ul>${MATERIALS.filter((m) => m.slug !== 'alte-materiale').map((m) => `<li>${a([m.name, m.slug + '/'])}: ${esc(m.short)}</li>`).join('')}</ul><h2>Servicii</h2><ul><li>${a(['Lucrări de asfaltare', 'asfaltare/'])}</li><li>${a(['Pompe de beton', 'pompe-de-beton/'])}</li><li>${a(['Agregate de construcții cu transport', 'agregate-de-constructii-cu-transport/'])}</li><li>${a(['Transport basculantă', 'transport-basculanta/'])}</li></ul></main>`;
  return `<main class="agg-static"><nav>${crumbs(pg).slice(0, -1).map(a).join(' / ')}</nav><h1>${esc(pg.h1)}</h1><p>${esc(pg.desc)}</p>${seoBlocks(pg).map((b) => `<section><h2>${esc(b.h)}</h2>${b.p ? `<p>${esc(b.p)}</p>` : ''}${b.list ? `<ul>${b.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${b.table ? `<table><thead><tr>${b.table.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}${b.links ? `<ul>${b.links.map((x) => `<li>${a(x)}</li>`).join('')}</ul>` : ''}</section>`).join('')}</main>`;
}
// aggUrl = adresa absolută a aplicației (https://cargobursa.ro/agregate/ sau https://constructbursa.ro/)
export function renderSeoHtml(template, pg, aggUrl) {
  const url = `${aggUrl}${pg.path}`;
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs(pg).map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${aggUrl}${p}` })) };
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(pg.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + esc(pg.desc))
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url).replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + url)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + esc(pg.title)).replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + esc(pg.desc))
    .replace('</head>', () => `  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n  </head>`);
}
