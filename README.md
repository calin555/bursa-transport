# Bursa Transport (prototip)

Bursă de transport (încărcături + camioane libere), interfață în română. Vite + React, 100% static, date în `localStorage`.

```bash
npm install
npm run dev        # dezvoltare
npm run build      # build static (BASE_PATH=/bursa-transport/ pentru GitHub Pages)
```

## Structură
- `src/data/api.js` – **singurul** modul care accesează datele (localStorage + feed Facebook). Funcțiile sunt async și se pot înlocui cu Supabase (vezi comentariul din fișier).
- `src/data/seed.js` – date demo (20 încărcături, 12 camioane), marcate `DEMO`; buton „Resetează datele demo”.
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

## Deploy
GitHub Actions (`.github/workflows/deploy.yml`) construiește și publică pe GitHub Pages la fiecare push pe `main`.
