import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classifyPost } from '../../src/parser/relevance.js';
import { parseFacebookPost } from '../../src/parser/facebookParser.js';
import { feedQuality } from '../../src/parser/quality.js';
import { dedupeFeed, isDuplicate, textFingerprint, isForeignLanguage, looksRomanian, looksEnglish } from '../../src/parser/dedupe.js';
import { authorHashOf, phoneHashOf } from '../../scripts/fb-hash.mjs';
import { runImport } from '../../scripts/import-facebook.mjs';
import { COUNTY_SEATS, CITIES } from '../../src/parser/cities.js';

// anunț complet: clasificare + parsare + filtru de calitate, ca în scripts/import-facebook.mjs
function ad(text) {
  const c = classifyPost(text);
  if (!c.relevant) return { ok: false, why: c.label, kind: null };
  const r = parseFacebookPost(text, { kind: c.kind });
  const f = r.fields;
  const q = feedQuality({ ...f, type: c.kind, text });
  return { ok: q.ok, why: q.reason, kind: c.kind, f };
}
const place = (city, country) => (city ? city + '/' : '') + (country || '');
const fromOf = (a) => place(a.f.fromCity || a.f.locCity, a.f.fromCountry || a.f.locCountry);
const toOf = (a) => place(a.f.toCity || a.f.destCity, a.f.toCountry || a.f.destCountry);

describe('clasificator: formulări românești de marfă (încărcare)', () => {
  const loads = [
    ['Salut am de adus un tractor din Italia zona Rovigo la Bacau', 'Rovigo/IT', 'Bacău/RO'],
    ['Am de trimis din Germania Eltmann un pat în cutii în Săcălaz jud Timiș, cine are loc?', 'Eltmann/DE', 'Săcălaz/RO'],
    ['Am de luat acest generator din Germania în România. Greutate 3-4 tone. Aștept preț transport.', 'DE', 'RO'],
    ['Salutare! As avea de adus un utilaj din Viena la Cluj. Rog oferte de preț.', 'Viena/AT', 'Cluj-Napoca/RO'],
    ['Buna ziua Avem de încărcat azi o sobă din Krenglbach spre Sibiu, 1 palet 278 kg', 'Krenglbach/AT', 'Sibiu/RO'],
    ['Caut urgent platforma Slovenia- Romania orice locatie', 'SI', 'RO'],
    ['Am nevoie de 20 camioane bena din Slovacia la Iași, încărcare de mâine', 'SK', 'Iași/RO'],
    ['Salutare, necesit transport pentru un frigider din Cluj spre Oradea', 'Cluj-Napoca/RO', 'Oradea/RO'],
    ['Pentru transport Iași - București pentru 2 boxe de 14 kg/buc ce preț îmi puteți oferi?', 'Iași/RO', 'București/RO'],
    ['Cine mă poate ajuta să tractez remorca până în România? Olanda-Romania, am un VW Touareg încărcat', 'NL', 'RO'],
    ['CAUTĂM TRANSPORTATORI PENTRU COLABORARE LUNARĂ (4–5 CURSE / LUNĂ): ROMÂNIA -> SLOVACIA, lemn rotund 24 tone', 'RO', 'SK'],
    ['Am de tractat o semiremorcă goală din Ungaria 2800 Tata până la Margina Timiș.', 'HU', 'Margina/RO'],
    ['Va rog recomandari transport mutare doar dus, din Brasov in Bucuresti, cine are masina libera, în data de 15.12.2026', 'Brașov/RO', 'București/RO'],
  ];
  it.each(loads)('încărcare: %s', (text, from, to) => {
    const a = ad(text);
    expect(a.ok, a.why).toBe(true);
    expect(a.kind).toBe('load');
    expect(fromOf(a)).toBe(from);
    expect(toOf(a)).toBe(to);
  });
});

describe('clasificator: formulări românești de camion liber', () => {
  const trucks = [
    'Am remorcă liberă de la Vâlcea +-100 km spre Bihor,Cluj sau Sălaj, pot încarca 400 kg',
    'Salut, Mercedes Sprinter liber Timișoara - Brașov, sâmbătă 12.12 pentru cine are nevoie de transport marfă',
    'Cap tractor liber, plecare din Belgia, pot agăța remorca luni 14/12',
    'Azi am Platformă și Dubă xxl libere în Germania zona Köln-Frankfurt spre Romania-Sibiu-Bucuresti',
    '2 poziți libere zona Alsfeld DE➡️RO',
    'Transport Disponibil - 28 Decembrie. Traseu: Târgu Mureș – Cluj-Napoca – Oradea – Budapesta – Viena',
    'Plecare Sibiu-București în 2 ore. Loc pt marfă, colete, etc.',
    'Maine plec cu remorca de la Râmnicu Valcea spre Bihor. Am loc pentru colete, marfă (400 kg max.)',
    'Buna seara! Am un container maritim care merge spre România, Arad, Timișoara, Craiova, mai este disponibil, camionul este în zona Duisburg',
    'Bună ziua! Camion 7.5t disponibil transport marfă si bunuri personale Anglia România. Acum in Londra',
    'Azi am Duba xxl pt Bagaje-Mutari—si Platforma 5m și 2,7t—libere în Germania pt Romania—Sibiu-Buzau-Bucuresti',
    'Loc disponibil pentru transport auto! Încărcare sâmbătă din Arad, Timișoara. Destinații: Viena, Salzburg',
  ];
  it.each(trucks)('camion liber: %s', (text) => {
    const c = classifyPost(text);
    expect(c.relevant, c.label).toBe(true);
    expect(c.kind).toBe('truck');
  });
});

describe('clasificator: „caut cursă / marfă / încărcare / retur” = transportator care caută marfă (camion liber)', () => {
  it('„Caut cursă astăzi de la Botoșani la Dusseldorf” este camion liber, cu ruta Botoșani → Düsseldorf', () => {
    const a = ad('Caut cursă astăzi de la Botoșani la Dusseldorf');
    expect(a.ok, a.why).toBe(true);
    expect(a.kind).toBe('truck');
    expect(fromOf(a)).toBe('Botoșani/RO');
    expect(toOf(a)).toBe('Düsseldorf/DE');
  });
  const trucks = [
    'Caut o cursă pentru mâine Cluj - Viena',
    'Caut urgent cursă din Arad spre Germania, prelată',
    'Caut curse Timișoara - Italia',
    'Caut marfă din Germania spre România',
    'Caut încărcare pentru luni din Arad spre Germania',
    'Caut retur din Italia spre România, Sibiu',
    'Caut încărcătură Oradea - Budapesta',
    'Caut colaborare, am camion liber în Cluj spre București',
    '[Distribuire, postare originală CMR TOUR] PLECĂM ASTĂZI, 13 DECEMBRIE!\nDIN OLANDA ȘI GERMANIA CĂTRE ROMÂNIA!\nTRANSPORT COLETE\nAi colete de trimis acasă?\nTU TRIMIȚI, NOI LIVRĂM!',
  ];
  it.each(trucks)('camion liber: %s', (text) => {
    const c = classifyPost(text);
    expect(c.relevant, c.label).toBe(true);
    expect(c.kind).toBe('truck');
  });
  const loads = [
    'Caut transport din Walluf, Germania, către județul Harghita',
    'Caut urgent platforma Slovenia- Romania orice locatie',
    'Caut transport retur, Weert NL catre Timisoara, marfa nepaletizata 1-1.2t',
    'CAUTĂM TRANSPORTATORI PENTRU COLABORARE LUNARĂ (4–5 CURSE / LUNĂ): ROMÂNIA -> SLOVACIA',
    'Am de încărcat un Mercedes din Danemarca spre Cluj',
    'Bună ziua! Dacă ajută pe cineva, aș avea de dus un Ford transit de la Satu Mare la Bacău. Nu vreau cursa expres.',
  ];
  it.each(loads)('încărcare (expeditor): %s', (text) => {
    const c = classifyPost(text);
    expect(c.relevant, c.label).toBe(true);
    expect(c.kind).toBe('load');
  });
});

describe('excluderi stricte (nu intră în feed)', () => {
  const rejected = [
    ['transport de persoane', 'Transport persoane și colete România – Germania, plecare joi, bilet 170€'],
    ['animal de companie', 'Bună ziua, necesit transport ptr domiciliu cățelus de la Harghita la Sibiu, 120/100/80 kg'],
    ['câine', 'Salut m-ar putea ajuta cineva cu un transport pentru un câine de la Timișoara la Suceava'],
    ['vânzare camion', 'Vând cap tractor cu macara 0753051891'],
    ['vânzare remorcă', 'Vând 30 unități remorci Berger Standard an 2019, plecare din Craiova'],
    ['cumpărare', 'Cumpăr DAF euro 5 XF standard, plată imediată, 0728369526'],
    ['angajare șofer', 'Mărim flota 2,4 t. Angajez conducător auto din Rm Vâlcea RO-UE-RO'],
    ['piese camioane', 'Piese iveco noi: lampă stop 100 lei, sticlă oglindă 50 lei, avem sau aducem piese pentru iveco daily'],
    ['piesă cerută', 'Cineva pe traseul Polonia Ungaria? Aș avea nevoie de un furtun la intercooler Mercedes sprinter'],
    ['țeapă', 'Să nu aveți și voi parte de aceeași țeapă ca mine, a spus că încarcă marfa doar dacă îi achit în avans'],
    ['ambiguu fără rută (are cineva de adus o semiremorcă)', 'Salut ! Are cineva de adus o semiremorcă în țară? Traseu: Oradea,TG Mureș,Reghin,Toplița,Neamt, Suceava'],
  ];
  it.each(rejected)('%s', (_, text) => {
    expect(ad(text).ok).toBe(false);
  });

  it('două ridicări și nicio destinație (Nantes / Lorient) nu e o rută', () => {
    const a = ad('Salutare! As avea de adus 2 masini din Franta, una din Nantes si una din Lorient. Obligatoriu factura fiscala si CMR.');
    expect(a.ok).toBe(false);
  });
  it('„caut transport pentru România (tecuci, jud. galați)” – județul nu devine destinație, ruta rămâne neclară', () => {
    expect(ad('Buna ziua, caut transport pentru România, (tecuci,jud.galati) 0741391238').ok).toBe(false);
  });
});

describe('rute: localități noi, variante de scriere, coduri de județ, sens', () => {
  it('localități și variante adăugate', () => {
    const r = (t) => { const a = ad(t); return [fromOf(a), toOf(a)]; };
    expect(r('Caut transport de la Aiud la Mărișel jud Cluj, porumb, 20 tone')).toEqual(['Aiud/RO', 'Mărișel/RO']);
    expect(r('Caut transport din hungaria orasul debresen pana la ilfov magurele 34 tone')).toEqual(['Debrecen/HU', 'Măgurele/RO']);
    expect(r('Caut transport retur, Weert NL catre Timisoare, marfa 1-1.2t, 18-20 decembrie')).toEqual(['Weert/NL', 'Timișoara/RO']);
    expect(r('Caut transport pentru acest strung din Soerendonk, NL până la Zalău. Vineri 18 dec.')).toEqual(['Soerendonk/NL', 'Zalău/RO']);
    expect(r('Vă salut, am de dus această mașină de la Pipirig, Jud. Neamț până la Arad, ofer 600 lei')).toEqual(['Pipirig/RO', 'Arad/RO']);
    expect(r('Caut transport pentru un WV Transporter din Vigo- Spania-Brașov')).toEqual(['Vigo/ES', 'Brașov/RO']);
    expect(r('Caut transport mini escavator de 3,5 tone din Ancona Italia la Valcea.')).toEqual(['IT', 'Râmnicu Vâlcea/RO']);
  });
  it('„până lângă X” e destinația', () => {
    const a = ad('Bună ziua, am de trimis din zona Margina două blaturi de masă, 2m, până lângă Suceava, vă las poză.');
    expect(fromOf(a)).toBe('Margina/RO');
    expect(toOf(a)).toBe('Suceava/RO');
  });
  it('coduri de județ după Încărcare / Predare', () => {
    const a = ad('Încărcare Feldru BN  PREDARE SM  GRUPAJ  0741 649 268');
    expect(a.ok, a.why).toBe(true);
    expect(fromOf(a)).toBe('Feldru/RO');
    expect(toOf(a)).toBe('Satu Mare/RO');
    const b = ad('Încărcare BN predare CJ grupaj paleți, caut transport');
    expect(fromOf(b)).toBe('Bistrița/RO');
    expect(toOf(b)).toBe('Cluj-Napoca/RO');
    // fără cuvântul-cheie, un cod de două litere nu e un loc
    expect(ad('Caut transport Cluj - Oradea, 2 paleți. Cod BN SM').ok).toBe(true);
    for (const seat of Object.values(COUNTY_SEATS)) expect(CITIES.some((c) => c[0] === seat), seat).toBe(true);
  });
  it('sens corect: camion în zona Duisburg spre Arad (nu invers)', () => {
    const a = ad('Buna seara! Am un container maritim care merge spre România, mai exact Arad, Timișoara, si Craiova, mai este disponibil. Camionul este in zona Duisburg momentan.');
    expect(a.kind).toBe('truck');
    expect(fromOf(a)).toBe('Duisburg/DE');
    expect(toOf(a)).toBe('Arad/RO');
  });
  it('sens corect: „spre vama Nădlac cu trecere prin Brașov” = Brașov → Nădlac', () => {
    const a = ad('Buna ziua Pleaca cineva spre vama nadlac cu trecere prin Brasov am un plic cu acte de trimis !!! 0722896566');
    expect(a.ok, a.why).toBe(true);
    expect(fromOf(a)).toBe('Brașov/RO');
    expect(toOf(a)).toBe('Nădlac/RO');
  });
  it('„libere în Germania pt România – Sibiu-Buzău-București”: plecarea e țara, nu Sibiu', () => {
    const a = ad('Azi am Duba xxl pt Bagaje-Mutari—si Platforma 5m și 2,7t—libere în Germania pt Romania—Sibiu-Buzau-Bucuresti-Giurgiu—0040754385882');
    expect(fromOf(a)).toBe('DE');
    expect(toOf(a)).toMatch(/\/RO$/);
  });
  it('„Ploiești/București → Franța (de preferat Calais)”', () => {
    const a = ad('Pleacă cineva weekendul acesta din România (încărcarea Ploiești/Bucuresti) către Franța (de preferat Cales)? Aștept o ofertă de preț pentru un geam din lemn, 500kg');
    expect(a.ok, a.why).toBe(true);
    expect(fromOf(a)).toBe('Ploiești/RO');
    expect(toOf(a)).toBe('Calais/FR');
  });
});

describe('deduplicare: [shared], amprente de autor/telefon, română față de engleză', () => {
  const secret = 'test-secret';
  const base = { type: 'load', fromCountry: 'DE', toCountry: 'IT', postedAt: '2026-12-12T11:49:00+02:00' };
  const ro = '🚛 CAUT TRANSPORT – Germania ➡️ Italia. Încărcare: Wegberg, Descărcare: Ghisalba. 14 europaleți, 2.500 kg. Plata la descărcare. Aștept ofertele pe telefon.';
  const en = 'LOOKING FOR TRANSPORT – Germany → Italy. Loading: Wegberg, Unloading: Ghisalba. 14 euro pallets, 2,500 kg. Payment upon download. Waiting for offers by phone.';

  it('prefixul [shared] nu schimbă amprenta textului', () => {
    expect(textFingerprint('[shared] ' + ro)).toBe(textFingerprint(ro));
    expect(dedupeFeed([{ ...base, id: 'a', text: ro }, { ...base, id: 'b', text: '[shared] ' + ro }]).kept).toHaveLength(1);
  });

  it('amprentele sunt ireversibile: depind de cheia secretă și nu conțin telefonul sau numele', () => {
    const h = phoneHashOf(secret, 'sună la 0742 111 222', '');
    expect(h).toMatch(/^[0-9a-f]{10}$/);
    expect(h).not.toContain('742111222');
    expect(phoneHashOf('alta', 'sună la 0742 111 222', '')).not.toBe(h);
    expect(phoneHashOf(secret, '+40 742-111-222', '')).toBe(h);   // același număr, altă scriere
    const a = authorHashOf(secret, 'Ion Danut');
    expect(a).toBe(authorHashOf(secret, '  ion   DANUT '));
    expect(a).not.toMatch(/ion|danut/i);
    expect(authorHashOf(secret, 'Anonymous participant')).toBe('');
  });

  it('română + engleză ale aceluiași anunț, în grupuri diferite, se unesc după authorHash și rămâne româna', () => {
    const authorHash = authorHashOf(secret, 'Ion Danut');
    const a = { ...base, id: 'en', groupName: 'G1', text: en, authorHash };
    const b = { ...base, id: 'ro', groupName: 'G2', text: ro, authorHash, postedAt: '2026-12-12T11:46:00+02:00' };
    expect(isDuplicate(a, b)).toBe(true);
    expect(dedupeFeed([a, b]).kept.map((e) => e.id)).toEqual(['ro']);
    expect(dedupeFeed([b, a]).kept.map((e) => e.id)).toEqual(['ro']);
  });

  it('română + engleză după phoneHash (telefonul mascat în text), fără autor', () => {
    const phoneHash = phoneHashOf(secret, 'tel 0742 111 222', '');
    const a = { ...base, id: 'en', text: en + ' [contact ascuns]', phoneHash };
    const b = { ...base, id: 'ro', text: ro + ' [contact ascuns]', phoneHash };
    expect(dedupeFeed([a, b]).kept.map((e) => e.id)).toEqual(['ro']);
  });

  it('același autor, rute diferite: se păstrează ambele', () => {
    const authorHash = authorHashOf(secret, 'Ion Danut');
    const a = { ...base, id: 'a', text: ro, authorHash };
    const b = { ...base, id: 'b', text: 'Altceva: caut transport din Germania în Spania, 3 paleți, plata la descărcare.', toCountry: 'ES', authorHash };
    expect(dedupeFeed([a, b]).kept).toHaveLength(2);
  });

  it('camion liber: același telefon, aceeași țară de plecare, aceeași zi = o singură disponibilitate', () => {
    const phoneHash = phoneHashOf(secret, '0040754385882', '');
    const t = (id, o) => ({ type: 'truck', id, locCountry: 'DE', postedAt: '2026-12-12T11:05:00+02:00', phoneHash, ...o });
    const r = dedupeFeed([
      t('a', { locCity: 'Köln', destCity: 'Giurgiu', destCountry: 'RO', text: 'Azi am Platformă și Dubă xxl libere în Germania zona Koln spre Giurgiu [contact ascuns]' }),
      t('b', { destCity: 'Sibiu', destCountry: 'RO', text: 'Azi am Duba xxl și Platformă libere în Germania pt Romania Sibiu [contact ascuns]' }),
    ]);
    expect(r.kept).toHaveLength(1);
    // două localități diferite din aceeași țară = două camioane
    const two = dedupeFeed([t('c', { locCity: 'Köln', text: 'Platformă liberă la Köln spre România, sună' }), t('d', { locCity: 'Hamburg', text: 'Dubă liberă la Hamburg spre România, sună' })]);
    expect(two.kept).toHaveLength(2);
  });

  it('detectarea limbii: diacriticele singure nu fac un text românesc, iar engleza cu nume românești rămâne engleză', () => {
    const t = 'Free platform 3 positions from Germany to Romania starting with the date of 18-22 Arad Timisoara Caransebeși Orșova';
    expect(looksEnglish({ text: t })).toBe(true);
    expect(looksRomanian({ text: t })).toBe(false);
    expect(isForeignLanguage({ text: t })).toBe(true);
    expect(isForeignLanguage({ text: 'Caut transport pentru mobilă din Cluj spre Viena, marfă paletizată.' })).toBe(false);
    expect(isForeignLanguage({ text: '(Auto-translated by Facebook) Salut' })).toBe(true);
  });
});

describe('import: înlocuire engleză → română, --rebuild, --ro-only, fără date personale', () => {
  let dir;
  const recent = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const urlRo = 'https://www.facebook.com/groups/1/posts/111/';
  const urlEn = 'https://www.facebook.com/groups/2/posts/222/';
  const roText = 'Caut transport pentru mobilă din Cluj-Napoca spre Viena, marfă paletizată, 4 paleți. Sunați 0742 111 222';
  const enText = 'Looking for transport for furniture from Cluj to Vienna, palletized goods, 4 pallets. Call 0742 111 222 for the details';
  const run = (...args) => { const out = path.join(dir, 'feed.json'); runImport([...args, '--out', out, '--no-commit']); return JSON.parse(fs.readFileSync(out, 'utf8')); };
  const writeRaw = (name, posts) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(posts)); return f; };
  const post = (o) => ({ author: 'Ana Pop', postedAt: recent(2), groupName: 'G', ...o });

  beforeAll(() => { process.env.FB_DEDUPE_SECRET = 'test-secret'; });
  afterAll(() => { delete process.env.FB_DEDUPE_SECRET; });
  const fresh = () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbscale-')); };
  const clean = () => fs.rmSync(dir, { recursive: true, force: true });

  it('același URL: originalul românesc înlocuiește varianta tradusă în engleză din feed', () => {
    fresh();
    const rawEn = writeRaw('en.json', [post({ postUrl: urlRo, text: enText })]);
    const first = run(rawEn);
    expect(first).toHaveLength(1);
    expect(first[0].text).toContain('Looking for transport');
    const rawRo = writeRaw('ro.json', [post({ postUrl: urlRo, text: roText })]);
    const second = run(rawRo);
    expect(second).toHaveLength(1);
    expect(second[0].text).toContain('Caut transport');
    expect(second[0].id).toBe(first[0].id);
    clean();
  });

  it('română + engleză de la același autor, URL-uri diferite: rămâne o singură intrare, în română', () => {
    fresh();
    const raw = writeRaw('both.json', [post({ postUrl: urlEn, text: enText, groupName: 'G2' }), post({ postUrl: urlRo, text: roText, groupName: 'G1' })]);
    const res = run(raw, '--rebuild');
    expect(res).toHaveLength(1);
    expect(res[0].text).toContain('Caut transport');
    clean();
  });

  it('--ro-only scoate din fișiere brute și din feed-ul existent ce e tradus/engleză; --rebuild nu poartă nimic vechi', () => {
    fresh();
    const out = path.join(dir, 'feed.json');
    fs.writeFileSync(out, JSON.stringify([{ id: 'fb-old', type: 'load', fromCity: 'Cluj-Napoca', fromCountry: 'RO', toCity: 'Viena', toCountry: 'AT', text: enText, postUrl: urlEn, postedAt: recent(5) }]));
    const raw = writeRaw('ro.json', [post({ postUrl: urlRo, text: roText }), post({ postUrl: 'https://www.facebook.com/groups/3/posts/333/', text: '(Auto-translated by Facebook) Looking for transport from Cluj to Vienna, 4 pallets, tomorrow with the truck' })]);
    const res = run(raw, '--ro-only');
    expect(res.map((e) => e.postUrl)).toEqual([urlRo]);
    const rebuilt = run(raw, '--rebuild');
    expect(rebuilt.every((e) => e.id !== 'fb-old')).toBe(true);
    clean();
  });

  it('feed-ul public are amprente, dar nu telefon, nume sau autor', () => {
    fresh();
    const raw = writeRaw('ro.json', [post({ postUrl: urlRo, text: roText })]);
    const [e] = run(raw);
    expect(e.authorHash).toMatch(/^[0-9a-f]{10}$/);
    expect(e.phoneHash).toMatch(/^[0-9a-f]{10}$/);
    expect(e).not.toHaveProperty('phone');
    expect(e).not.toHaveProperty('author');
    expect(e).not.toHaveProperty('contactName');
    const json = JSON.stringify(e);
    expect(json).not.toContain('742 111 222');
    expect(json).not.toContain('742111222');
    expect(json).not.toContain('Ana');
    clean();
  });
});
