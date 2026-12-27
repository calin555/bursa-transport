// Materialele din modulul Agregate: descrieri, granulații uzuale și densități în vrac (orientative; umiditatea și compactarea le schimbă).
// `slug` = cheia din tabelul agg_categories. Imaginile: public/agregate/mat/<slug>.webp.
export const MATERIALS = [
  { slug: 'nisip', name: 'Nisip', density: [1.4, 1.7], gran: ['0–4 mm', '4–8 mm'], art: 'nisipul',
    short: 'Pentru mortar, tencuieli, șape, beton și pat de pavaj.',
    uses: ['Mortar de zidărie și tencuieli', 'Șape și betoane', 'Pat de așezare pentru pavele', 'Pozarea conductelor și a cablurilor'],
    tip: 'Pentru tencuieli se cere de regulă nisip fin, sortat și spălat. Pentru beton și șape, sortul 0–4 mm este cel obișnuit.' },
  { slug: 'balast', name: 'Balast', density: [1.7, 2.0], gran: ['0–63 mm', '0–32 mm'], art: 'balastul',
    short: 'Amestec natural de nisip și pietriș pentru fundații și drumuri.',
    uses: ['Strat de fundație pentru drumuri și platforme', 'Umpluturi compactate sub plăci de beton', 'Alei și căi de acces', 'Nivelarea terenului'],
    tip: 'Se așterne în straturi și se compactează. După compactare volumul scade, așa că se comandă o rezervă față de volumul săpăturii.' },
  { slug: 'pietris', name: 'Pietriș', density: [1.5, 1.7], gran: ['4–8 mm', '8–16 mm', '16–32 mm'], art: 'pietrișul',
    short: 'Piatră de râu rotunjită, sortată, pentru beton, drenaj și alei.',
    uses: ['Beton turnat pe șantier', 'Drenaje și filtre', 'Alei și amenajări exterioare', 'Strat de rupere a capilarității'],
    tip: 'La drenaje se alege un sort fără parte fină, ca apa să circule. La beton se combină de obicei cel puțin două sorturi cu nisip.' },
  { slug: 'piatra-sparta', name: 'Piatră spartă', density: [1.4, 1.6], gran: ['0–63 mm', '16–32 mm', '32–63 mm'], art: 'piatra spartă',
    short: 'Piatră de carieră concasată, cu muchii vii, pentru drumuri și platforme.',
    uses: ['Strat de bază pentru drumuri', 'Platforme pentru utilaje și parcări', 'Drumuri forestiere și agricole', 'Drenaje și gabioane, în funcție de sort'],
    tip: 'Muchiile se încleștează la compactare, deci suportă mai bine traficul greu decât pietrișul rotunjit.' },
  { slug: 'refuz-de-ciur', name: 'Refuz de ciur', density: [1.6, 1.8], gran: ['peste 63 mm', '63–150 mm'], art: 'refuzul de ciur',
    short: 'Piatra mare rămasă după cernere, pentru umpluturi și consolidări.',
    uses: ['Umpluturi groase pe teren moale', 'Drumuri provizorii de șantier', 'Consolidări de maluri', 'Drenaje de adâncime'],
    tip: 'Dimensiunea bolovanilor diferă mult între balastiere. Cere o fotografie sau dimensiunea maximă înainte de comandă.' },
  { slug: 'sorturi-de-agregate', name: 'Sorturi de agregate', density: [1.5, 1.7], gran: ['0–4 mm', '4–8 mm', '8–16 mm', '16–32 mm'], art: 'sorturile de agregate',
    short: 'Agregate spălate și sortate, pentru betoane după rețetă.',
    uses: ['Betoane după rețetă', 'Prefabricate din beton', 'Mixturi și straturi cu granulometrie controlată'],
    tip: 'Pentru lucrări cu cerințe de calitate, cere declarația de performanță a agregatului înainte să accepți oferta.' },
  { slug: 'pamant-vegetal', name: 'Pământ vegetal', density: [1.1, 1.4], gran: ['cernut', 'necernut'], art: 'pământul vegetal',
    short: 'Strat fertil pentru gazon, grădini și spații verzi.',
    uses: ['Gazon și grădini', 'Spații verzi și taluzuri', 'Plantarea arborilor și arbuștilor'],
    tip: 'Pământul cernut se întinde mai ușor și are mai puține pietre și rădăcini. Pentru gazon se folosește de obicei un strat de 10–15 cm.' },
  { slug: 'pamant-de-umplutura', name: 'Pământ de umplutură', density: [1.5, 1.8], gran: ['nesortat'], art: 'pământul de umplutură',
    short: 'Pentru ridicarea cotei terenului și umplerea excavațiilor.',
    uses: ['Ridicarea cotei terenului', 'Umplerea excavațiilor', 'Sistematizarea curții'],
    tip: 'Întreabă de proveniență: pământul din demolări poate conține moloz. Sub construcții se folosește doar cu acordul proiectantului.' },
  { slug: 'agregate-reciclate', name: 'Agregate reciclate', density: [1.2, 1.6], gran: ['0–63 mm', '0–32 mm'], art: 'agregatele reciclate',
    short: 'Beton și cărămidă concasate, pentru umpluturi și drumuri provizorii.',
    uses: ['Drumuri provizorii și platforme', 'Umpluturi fără cerințe ridicate', 'Strat de formă, dacă proiectul permite'],
    tip: 'Verifică dacă materialul este sortat și fără resturi de lemn, plastic sau metal. Cere documentele de proveniență.' },
  { slug: 'alte-materiale', name: 'Alte materiale', density: [1.4, 1.8], gran: ['la cerere'], art: 'materialele',
    short: 'Concasaj, savură, piatră decorativă, bolovani sau alt material în vrac.',
    uses: ['Savură și concasaj', 'Piatră decorativă', 'Bolovani și anrocamente'],
    tip: 'Descrie materialul la observații și atașează o fotografie, ca furnizorii să știe exact ce cauți.' },
  { slug: 'beton', section: 'beton', name: 'Beton preparat', density: [2.3, 2.5], gran: ['C8/10', 'C12/15', 'C16/20', 'C20/25', 'C25/30', 'C30/37', 'C35/45'], art: 'betonul',
    short: 'Beton de stație, livrat cu autobetoniera, cu sau fără pompă.',
    uses: ['Fundații, plăci și stâlpi', 'Pardoseli și platforme', 'Beton de egalizare'],
    tip: 'Clasa de rezistență, expunerea și consistența le stabilește proiectantul. Dacă nu le ai, spune ce torni și cere recomandarea stației.' },
  { slug: 'sapa', section: 'beton', name: 'Șapă', density: [2.0, 2.2], gran: ['după rețetă'], art: 'șapa', short: 'Șapă preparată la stație, livrată la șantier.',
    uses: ['Pardoseli interioare', 'Suport pentru finisaje', 'Înglobarea încălzirii în pardoseală'], tip: 'Spune grosimea, suprafața și dacă există încălzire în pardoseală.' },
  { slug: 'mortar', section: 'beton', name: 'Mortar', density: [1.8, 2.1], gran: ['după rețetă'], art: 'mortarul', short: 'Mortar de zidărie sau tencuială, gata preparat.',
    uses: ['Zidărie', 'Tencuieli'], tip: 'Întreabă cât timp rămâne lucrabil mortarul după preparare, ca să potrivești cantitatea cu echipa.' },
  { slug: 'asfalt-la-cald', section: 'asfalt', name: 'Asfalt la cald', density: [2.3, 2.45], gran: ['BA 8', 'BA 16', 'BAD 22,4', 'AB 31,5', 'mixtură asfaltică stabilizată'], art: 'asfaltul la cald',
    short: 'Mixturi pentru strat de uzură, de legătură și de bază.',
    uses: ['Drumuri și străzi', 'Parcări și platforme', 'Curți și alei carosabile'], tip: 'Mixtura se așterne caldă, deci contează distanța față de stație și ca utilajele să fie pregătite la sosire.' },
  { slug: 'asfalt-la-rece', section: 'asfalt', name: 'Asfalt la rece', density: [1.9, 2.2], gran: ['după producător'], art: 'asfaltul la rece', short: 'Pentru plombări și reparații, inclusiv pe vreme rece.',
    uses: ['Plombarea gropilor', 'Reparații punctuale', 'Refacerea unor zone mici'], tip: 'Pentru suprafețe mari se folosește de regulă asfalt la cald. Respectă instrucțiunile producătorului la compactare.' },
];
// utilaje cu operator sau servicii: fără densitate și granulații
export const MACHINES = [
  { slug: 'pompa-beton', name: 'Pompă de beton', short: 'Pompare cu braț, la oră sau la metru cub.' }, { slug: 'finisor-asfalt', name: 'Finisor asfalt', short: 'Așternerea mixturii, cu operator.' },
  { slug: 'compactor', name: 'Compactor', short: 'Cilindru compactor pentru asfalt sau terasamente.' }, { slug: 'excavator', name: 'Excavator', short: 'Săpături, încărcare și nivelare.' },
];
export const SECTIONS = [
  { key: 'agregate', name: 'Agregate', img: 'balast', sub: 'Nisip, balast, pietriș, piatră spartă' }, { key: 'beton', name: 'Beton', img: 'beton', sub: 'Beton preparat, șape, mortare' },
  { key: 'asfalt', name: 'Asfalt', img: 'asfalt-la-cald', sub: 'Mixturi la cald și la rece' },
  { key: 'utilaje', name: 'Utilaje', img: 'excavator', sub: 'Excavatoare, buldozere, macarale, pompe' },
  { key: 'transport', name: 'Transport', img: 'basculanta', sub: 'Basculante și autobetoniere', db: false },
  // „Lucrări și servicii” = categoriile din secțiunea utilaje cu service = 'lucrare' (pe server, aceeași secțiune)
  { key: 'lucrari', name: 'Lucrări și servicii', img: 'compactor', sub: 'Săpături, terasamente, demolări, drumuri', db: false },
];
// secțiunea afișată a unei categorii: lucrările au secțiunea lor în interfață
export const secOf = (c) => (!c ? null : c.section === 'utilaje' && c.service === 'lucrare' ? 'lucrari' : c.section);
const ART = new Set([...MATERIALS, ...MACHINES].map((m) => m.slug).concat('basculanta', 'autobetoniera'));
// utilajele și lucrările fără ilustrație proprie folosesc ilustrația cea mai apropiată
const ART_ALIAS = { miniexcavator: 'excavator', buldoexcavator: 'excavator', buldozer: 'excavator', 'incarcator-frontal': 'excavator', macara: 'pompa-beton',
  sapaturi: 'excavator', terasamente: 'compactor', demolari: 'excavator', 'drumuri-platforme': 'compactor', 'alte-lucrari': 'excavator' };
export const artOf = (slug) => (ART.has(slug) ? slug : ART_ALIAS[slug] || 'alte-materiale');     // categoriile adăugate din administrare primesc ilustrația generală
const BY = Object.fromEntries(MATERIALS.map((m) => [m.slug, m]));
export const materialOf = (slug) => BY[slug] || null;
export const avgDensity = (slug) => { const d = BY[slug]?.density; return d ? (d[0] + d[1]) / 2 : null; };

export const VEHICLES = {
  basc_3_5: { label: 'Basculantă 3,5 tone', payload: 1.3, big: false }, basc_7_5: { label: 'Basculantă 7,5 tone', payload: 3.5, big: false },
  camion_4x2: { label: 'Camion 4x2', payload: 9, big: true }, camion_6x4: { label: 'Camion 6x4', payload: 15, big: true }, camion_8x4: { label: 'Camion 8x4', payload: 20, big: true },
  semiremorca: { label: 'Cap tractor cu semiremorcă basculabilă', payload: 25, big: true }, alt: { label: 'Alt vehicul', payload: null, big: true },
  autobetoniera: { label: 'Autobetonieră', payload: null, volume: 'Volum tobă, m³' },
  // utilajele (rolul „Utilaje și servicii”); cat = categoria de cerere pentru închirierea lor
  excavator: { label: 'Excavator', payload: null, machine: true, cat: 'excavator' }, miniexcavator: { label: 'Miniexcavator', payload: null, machine: true, cat: 'miniexcavator' },
  buldoexcavator: { label: 'Buldoexcavator', payload: null, machine: true, cat: 'buldoexcavator' }, buldozer: { label: 'Buldozer', payload: null, machine: true, cat: 'buldozer' },
  incarcator: { label: 'Încărcător frontal', payload: null, machine: true, cat: 'incarcator-frontal' }, compactor: { label: 'Compactor', payload: null, machine: true, cat: 'compactor' },
  pompa: { label: 'Pompă de beton', payload: null, boom: true, machine: true, cat: 'pompa-beton' }, macara: { label: 'Macara', payload: null, machine: true, cat: 'macara' },
  finisor: { label: 'Finisor asfalt', payload: null, machine: true, cat: 'finisor-asfalt' },
};
// ce include tariful: null = nespecificat (nu afișăm nimic)
export const inclText = (x, k = {}) => [x.operator_included != null && (x.operator_included ? (k.machine ? 'cu operator' : 'cu șofer') : (k.machine ? 'fără operator' : 'fără șofer')), x.fuel_included != null && (x.fuel_included ? 'cu motorină' : 'fără motorină')].filter(Boolean).map((t) => ', ' + t).join('');

// utilaje: câmpurile formularului pe tip [cheie, etichetă, unitate, obligatoriu]; aceleași chei și limite ca pe server (agg_machine_specs)
const W = ['weight_t', 'Greutate operațională', 't', true], BUCKET = ['bucket_m3', 'Capacitate cupă', 'm³'], DEPTH = ['dig_depth_m', 'Adâncime de săpare', 'm'], POWER = ['power_cp', 'Putere', 'CP'];
export const MACHINE_SPECS = {
  excavator: [W, BUCKET, DEPTH, POWER], miniexcavator: [W, BUCKET, DEPTH], buldoexcavator: [W, BUCKET, DEPTH, POWER],
  buldozer: [W, ['blade_m', 'Lățime lamă', 'm'], POWER], incarcator: [W, BUCKET, POWER], compactor: [W, ['drum_m', 'Lățime cilindru', 'm']],
  pompa: [['boom_m', 'Lungime braț', 'm', true], ['flow_m3h', 'Debit', 'm³/oră']], macara: [['lift_t', 'Capacitate de ridicare', 't', true], ['reach_m', 'Lungime braț', 'm']],
  finisor: [['width_m', 'Lățime de așternere', 'm', true]],
};
export const COMPACTOR_TYPES = { cilindru: 'Cilindru vibrator', picior_oaie: 'Picior de oaie', pneuri: 'Pe pneuri', placa: 'Placă compactoare' };
export const MACHINE_BASIS = ['ora', 'zi', 'm2', 'mc', 'lucrare'];
export const isMachine = (kind) => !!VEHICLES[kind]?.machine;
const n1 = (v) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');
// rezumatul utilajului: marcă și model, apoi câmpurile tipului (doar cele completate)
export function machineText(x) {
  const s = x.specs || {}, out = [[s.brand, s.model].filter(Boolean).join(' '), s.year && `din ${s.year}`];
  for (const [k, l, u] of MACHINE_SPECS[x.kind] || []) { const v = k === 'boom_m' ? x.boom_m : s[k]; if (v != null && v !== '') out.push(`${l.toLowerCase()} ${n1(v)} ${u}`); }
  if (s.compactor_type) out.push(COMPACTOR_TYPES[s.compactor_type]?.toLowerCase());
  return out.filter(Boolean).join(', ');
}
// ce include tariful utilajului, pe lângă operator și motorină: mobilizarea
export const mobilText = (x) => (x.mobilization_ron == null ? '' : Number(x.mobilization_ron) === 0 ? 'mobilizare inclusă' : `mobilizare ${n1(x.mobilization_ron)} lei`);
