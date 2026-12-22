# CLAUDE.md – Bursa Transport

Bursă de transport RO/UE (încărcături + camioane libere, model licitație). Vite 6 + React 18 (JSX, fără TypeScript), backend Supabase (Postgres + RLS + RPC + Edge Functions), deploy static pe GitHub Pages. Interfața și documentația sunt în **română**.

## Comenzi
```bash
npm run dev          # server dezvoltare
npm run build        # build static (BASE_PATH=/bursa-transport/ pentru Pages)
npm run lint         # ESLint – trebuie să treacă înainte de orice commit
npm test             # vitest (tests/unit)
npx vitest run tests/unit/<fisier>.test.js   # un singur test – preferă asta în iterații
npm run test:sql     # migrații + teste SQL/RLS pe Postgres 16 local cu pg_cron (PGBIN=... dacă e nevoie)
npm run test:e2e*    # Playwright (vezi package.json) – doar când se cere sau la schimbări de UI majore
```

## Arhitectură (unde e ce)
- `src/data/api.js` → re-exportă `api-remote.js`: **singurul** punct de acces la date din UI. Componentele nu apelează Supabase direct.
- `src/data/rules.js`, `clock.js`, `market.js`, `geo.js` – logică pură (licitații, timp server, €/km, distanțe). Testabilă fără rețea.
- `src/components/*.jsx` – UI. `src/validation.js`, `src/utils.js` – helperi.
- `src/parser/` – parser anunțuri Facebook (regex RO+EN), `relevance.js` (clasificare), `privacy.js` (eliminare date personale).
- `supabase/migrations/` – sursa de adevăr pentru schemă. `supabase/tests/sql/` – teste RLS/RPC. `supabase/functions/` – Edge Functions (Deno/TS).
- `src/agregate/` + `agregate/index.html` – modul separat `/agregate` (tabele și RPC-uri `agg_*`); vezi `docs/AGREGATE.md`. Nu se leagă din meniul platformei fără acordul proprietarului.
- `scripts/import-facebook.mjs` – colector feed → `public/data/facebook-posts.json`.
- `docs/` – BACKEND, LAUNCH, AUDIT, MESAGERIE, INREGISTRARE etc. Citește documentul relevant înainte de a modifica zona respectivă.
- Notă: README menționează încă `localStorage`; realitatea curentă este Supabase (vezi antetul din `src/data/api.js`).

## Reguli obligatorii
1. **Securitate și date personale (GDPR)**
   - Nu comite niciodată chei secrete (`service_role`, `sb_secret_…`, parole DB). `.env` conține DOAR cheia publishable.
   - Orice tabel nou are RLS activat + politici + test în `supabase/tests/sql/`.
   - Feed-ul public nu conține nume, autori sau emailuri; textele trec prin `privacy.js`. Telefonul anunțului se păstrează (Sună / WhatsApp), decizia proprietarului din 15.12.2026. Linkurile externe se validează (doar `https://…facebook.com/` pentru postări).
   - Nu folosi `dangerouslySetInnerHTML` și nu construi HTML din input utilizator.
2. **Baza de date**
   - Schimbări de schemă = **migrație nouă** `supabase/migrations/YYYYMMDDHHMMSS_descriere.sql`. Nu edita migrații deja comise.
   - Funcțiile `SECURITY DEFINER` au `set search_path = ''` (sau explicit) și verifică `auth.uid()`.
   - Operațiile critice (ofertă, rezervare, atribuire) se fac prin RPC atomice pe server, nu în client.
   - Nu rula SQL pe proiectul Supabase de producție fără acordul explicit al utilizatorului.
3. **Cod**
   - Schimbări minime, în stilul existent (JS modern, componente funcționale, hooks). Fără dependențe noi fără motiv clar.
   - Textele din UI în română, cu diacritice corecte (ș, ț, ă, î, â).
   - Logica nouă de business merge în module pure (`src/data/rules.js` etc.) și primește test unitar.
   - Nu inventa valori: câmpurile lipsă se afișează „nespecificat”.
4. **Verificare înainte de „gata”**: `npm run lint` + `npm test`; la migrații și `npm run test:sql`; la UI `npm run build`. Raportează exact ce a trecut / ce nu.
5. **Git**: branch-uri `dev` (previzualizare `/dev/`, proiect Supabase separat) și `main` (producție, deploy automat). Nu face push pe `main`/`dev` fără acord. Commit-uri mici, mesaje în română, la imperativ/descriptiv. Nu comite `dist/`.

## Orchestrare: Opus orchestrează, sub-agenții execută
Sesiunea principală rulează pe **Opus** (`.claude/settings.json`) și are rol de **orchestrator**: înțelege cererea, planifică, împarte munca, integrează și verifică rezultatul final. Sub-agenții sunt în `.claude/agents/`:

| Agent | Model | Când îl folosești |
|---|---|---|
| `explorer` | haiku | Căutări largi în cod, „unde e X?”, inventar de fișiere. Read-only. |
| `test-runner` | haiku | Rulează lint/teste/build și rezumă doar erorile. |
| `docs-writer` | haiku | Actualizează `README.md`/`docs/*.md` după o schimbare. |
| `implementer` | sonnet | Implementează o sarcină bine definită în frontend/JS (cu teste). |
| `db-engineer` | sonnet | Migrații Supabase, RLS, RPC, teste SQL, Edge Functions. |
| `reviewer` | sonnet | Revizuiește diff-ul (corectitudine, regresii, stil). Read-only. |
| `security-auditor` | sonnet | Audit RLS, XSS, date personale, secrete. Read-only. |

Reguli de orchestrare:
- Sarcini mici (1–2 fișiere, clare) → fă-le direct, fără sub-agenți. Sub-agenții costă context de pornire.
- Dă fiecărui sub-agent un brief complet: obiectiv, fișiere relevante, constrângeri, criteriu de „gata”, ce să raporteze.
- Rulează în paralel doar sarcini independente (fișiere diferite). Nu lăsa doi agenți să editeze același fișier.
- Flux tipic pentru o funcționalitate: `explorer` → plan (Opus) → `implementer` / `db-engineer` → `test-runner` → `reviewer` (+ `security-auditor` dacă atinge auth, RLS, date personale) → `docs-writer`.
- Orchestratorul verifică singur rezultatul (citește diff-ul, rulează testele) înainte să raporteze utilizatorului; nu prelua orbește raportul unui sub-agent.
- Deciziile de arhitectură, securitate și schemă rămân la Opus.
