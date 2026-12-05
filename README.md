# Bursa Transport (prototip)

Bursă de transport (încărcături + camioane libere), interfață în română, pe **model american cu licitație** (tip DAT One / uShip), adaptat la RO/UE (EUR, km, CUI, licență ARR, asigurare CMR). Vite + React, 100% static, date în `localStorage` (schema Supabase pregătită în `supabase/schema.sql`).

## Cum funcționează (model licitație)
- **Roluri:** comutator *Expeditor / Transportator* în antet (în prototip același browser joacă ambele firme demo: „Firma Mea Logistic SRL” și „Firma Mea Trans SRL”).
- **Mod de atribuire** per încărcare: `licitatie` (oferte până la termen), `licitatie_fix` (licitație + „Rezervă acum”), `fix` (doar „Rezervă acum”), `contact` (doar telefon – toate anunțurile din Facebook).
- **Transportatorul** ofertează (o ofertă activă per încărcare; o poate modifica/retrage), vede €/km față de media pieței, sau apasă **⚡ Rezervă acum** la prețul fix (atribuire imediată, obligatorie).
- **Expeditorul** vede ofertele cu rating și verificări, poate **accepta**, **refuza** sau trimite **contraofertă**; transportatorul acceptă/refuză contraoferta. Poate accepta și după expirarea termenului.
- **Statusuri:** Publicat / Licitație deschisă → **Atribuit** → **În tranzit** → **Livrat** (sau Anulat). Contactele complete se dezvăluie după atribuire.
- **Încredere:** profil de firmă cu rating (1–5 ★, după livrare, o dată per parte), curse finalizate, punctualitate, zile medii de plată, scor de credit, insigne CUI verificat (ANAF), licență transport, asigurare CMR.
- **Prețuri:** €/km pe carduri, termen cu countdown, „Media pe rută” (istoric curse atribuite pe aceeași rută / țări / tip vehicul, cu fallback pe estimare), preț sugerat la publicare. Distanța se estimează din coordonatele orașelor (`src/data/geo.js`).

```bash
npm install
npm run dev        # dezvoltare
npm run build      # build static (BASE_PATH=/bursa-transport/ pentru GitHub Pages)
```

## Structură
- `src/data/api.js` – **singurul** modul care accesează datele (localStorage + feed Facebook). Funcțiile sunt async și se pot înlocui cu Supabase (vezi comentariul din fișier).
- `src/data/seed.js` – date demo (20 încărcături, 12 camioane, 12 firme, oferte, recenzii, ~90 curse istorice pentru medii pe rută), marcate `DEMO`; buton „Resetează datele demo”.
- `src/data/market.js` – tarife €/km, medii pe rută, comparație cu piața. `src/data/geo.js` – estimare distanță rutieră.
- `src/components/LoadDetail.jsx` – pagina încărcării (licitație, oferte, contraoferte, Rezervă acum, statusuri, rating, întrebări). `src/components/CompanyProfile.jsx` – profil firmă.
- `supabase/schema.sql` – schema backend (firme, profiluri, încărcări, camioane, oferte, rezervări, ratinguri, mesaje, RLS, funcții RPC atomice). Testată local: `supabase/tests/`. Pași de activare: [`docs/BACKEND.md`](docs/BACKEND.md).
- `src/parser/facebookParser.js` – parser (reguli/regex, română + engleză) pentru texte de anunțuri; independent, rulează în browser și în Node. Contract documentat în fișier – poate fi înlocuit cu un parser AI.
- `src/parser/relevance.js` – clasifică dacă o postare e încărcare, camion liber, sau în afara domeniului (de exclus).
- `src/components/FacebookImport.jsx` – import manual (lipești una sau mai multe postări, verifici, salvezi).

## Feed Facebook (colector automat)
Aplicația citește la încărcare `public/data/facebook-posts.json` (array) și îl unește, read-only, cu anunțurile din localStorage (deduplicare după `id`/`postUrl`). Anunțurile apar cu „Preluat din Facebook” și „Vezi postarea originală”. Câmpurile pe care parserul nu le-a găsit se afișează „nespecificat” (nu sunt completate cu valori inventate). Dacă lipsește telefonul, butonul devine „Contact prin Facebook” (link către postare).

Parserul (`src/parser/facebookParser.js`) înțelege texte în română și, rezonabil, texte traduse automat de Facebook în engleză. Clasificatorul (`src/parser/relevance.js`) păstrează doar anunțurile de marfă (încărcare) și de camion/platformă liberă; elimină transportul de persoane, vânzările/cumpărările auto, anunțurile Marketplace, joburile și reclamele generice.

### Comanda colectorului
Pune fișierele JSON brute (unul sau mai multe) în `/workspace/bursa-transport-fb/raw/` (sau în directorul din `$BURSA_FB_RAW`), apoi, din repo-ul `bursa-transport`:

```bash
npm run import:fb
```

Această comandă:
- citește toate fișierele `*.json` din directorul raw (sau un fișier dat: `npm run import:fb -- cale/spre/fisier.json`);
- clasifică, parsează, deduplică după `postUrl`, elimină anunțurile mai vechi de 7 zile și scoate eventualele intrări demo fictive;
- face commit și push **doar dacă** `public/data/facebook-posts.json` s-a schimbat (GitHub Pages se republică singur).

Rulează de câte ori vrei pe aceleași fișiere: e idempotentă. Pentru un rezumat fără scriere: `npm run import:fb -- --dry-run` (adaugă `--no-commit` dacă vrei doar să scrii fișierul, fără git).

Formatul brut:

```json
[{ "groupName": "...", "postUrl": "https://www.facebook.com/groups/.../posts/...", "author": "...", "postedAt": "2026-12-05T09:15:00+02:00", "text": "..." }]
```

(`postedAt` poate fi și în formatul colectorului, ex. `Sat Dec 5 2026 5:17 PM`, interpretat în Europe/Bucharest.)

> Atenție: postările conțin date personale (nume, telefon). Colectarea automată din Facebook poate încălca termenii Facebook și necesită temei GDPR; publicarea în repo public face datele vizibile oricui.

## Backend (Supabase)
Vezi [`docs/BACKEND.md`](docs/BACKEND.md): ce trebuie creat, ce chei sunt necesare și cum se mapează funcțiile din `api.js` pe Supabase.

## Deploy
GitHub Actions (`.github/workflows/deploy.yml`) construiește și publică pe GitHub Pages la fiecare push pe `main`.
