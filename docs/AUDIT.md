# Audit cod – bursa-transport (5 decembrie 2026)

## Starea înainte de Etapa 1 (tag `backup-pre-backend-2026-12-05`, commit e6291eb)
- **Arhitectură:** Vite 5 + React 18, rutare cu hash, publicat pe GitHub Pages din `main` (workflow `deploy.yml`).
- **Date:** totul în `localStorage` (`src/data/api-local.js` + `seed.js`): firme, anunțuri, oferte, evaluări, mesaje.
  Comutator Expeditor/Transportator în UI, fără conturi.
- **Feed Facebook:** `scripts/import-facebook.mjs` (rulat la 2 h de un colector programat, `npm run import:fb`) scrie
  `public/data/facebook-posts.json` și face commit + push pe `main`. Parserul (`src/parser/*`) e pur și testabil.
- **Schema Supabase** exista doar ca fișier (`supabase/schema.sql`), neaplicată.

## Riscuri identificate
| Risc | Gravitate | Rezolvare în Etapa 1 |
|---|---|---|
| Datele comerciale în localStorage: fiecare browser are altă „realitate”, oricine își poate edita prețurile/ofertele | critic | Postgres (Supabase) + RLS pe toate tabelele; localStorage doar pentru preferința de rol |
| Fără autentificare; rolul se alege dintr-un buton | critic | Supabase Auth (email + parolă / link magic), firmă înregistrată prin `register_company()`; rolul vine din tipul firmei |
| Regulile licitației (preț, termen, atribuire) validate doar în browser | critic | Toate în funcții `SECURITY DEFINER` pe server, cu blocare de rând (`FOR UPDATE`) |
| Insignele „verificat” erau fictive (demo) | ridicat | Insigne doar din verificări reale (ANAF/VIES automat sau document aprobat de admin); firmele demo nu mai au insigne |
| Ceasul dispozitivului decide dacă licitația e deschisă | mediu | Offset față de `server_now()`; termenul e oricum validat de server |
| Colectorul Facebook face `git push` pe branch-ul curent | mediu | Pe alt branch decât `main` doar scrie fișierul, fără commit/push |
| Bundle JS > 500 kB | mic | Împărțit în chunk-uri (react / supabase / app) |
| Telefoane vizibile tuturor | ridicat | Permisiuni pe coloane: telefonul se vede doar după atribuire (`load_contact`, `my_deal_contacts`) |

## Ce rămâne demo / simulat (marcat explicit în UI)
- 10 firme, 20 de încărcări, 12 camioane, 51 de evaluări marcate **DEMO** (`is_demo = true`), reîmprospătate zilnic de pg_cron.
  Firmele demo NU au nicio insignă de verificare.
- „Tarif mediu pe rută” combină istoricul sintetic (`seed.js` → `buildHistory`, etichetat „date demo”) cu cursele reale atribuite.
- Nu există plăți, comisioane, facturi, GPS, PDF, i18n: vezi „În afara Etapei 1” în `docs/ETAPA1.md`.

## Arhitectura după Etapa 1
```
Browser (React)  ──supabase-js──►  PostgREST (RLS)  ──►  Postgres: tabele + funcții RPC SECURITY DEFINER
      │                              Realtime  ◄── realtime.send() din triggere (doar ID-uri, topicuri load:<id>, loads)
      │                              Storage   (bucket privat company-docs, politici per firmă)
      └──functions.invoke──►  Edge Function verify-company ──► ANAF PlatitorTvaRest v9 / VIES REST (gratuit)
pg_cron: închidere licitații expirate (1/min, atribuire automată), curățare rate-limit, reîmprospătare demo
GitHub Actions: main → /bursa-transport/ ; dev → /bursa-transport/dev/ (previzualizare)
```
