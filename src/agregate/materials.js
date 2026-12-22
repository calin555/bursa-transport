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
];
const BY = Object.fromEntries(MATERIALS.map((m) => [m.slug, m]));
export const materialOf = (slug) => BY[slug] || null;
export const avgDensity = (slug) => { const d = BY[slug]?.density; return d ? (d[0] + d[1]) / 2 : null; };

export const VEHICLES = {
  basc_3_5: { label: 'Basculantă 3,5 tone', payload: 1.3, big: false }, basc_7_5: { label: 'Basculantă 7,5 tone', payload: 3.5, big: false },
  camion_4x2: { label: 'Camion 4x2', payload: 9, big: true }, camion_6x4: { label: 'Camion 6x4', payload: 15, big: true }, camion_8x4: { label: 'Camion 8x4', payload: 20, big: true },
  semiremorca: { label: 'Cap tractor cu semiremorcă basculabilă', payload: 25, big: true }, alt: { label: 'Alt vehicul', payload: null, big: true },
};
