# Etapa 1 – backend real, licitații inverse avansate, verificări, securitate, teste

Branch: `dev` · previzualizare: https://calin555.github.io/bursa-transport/dev/ · backup: tag `backup-pre-backend-2026-12-05`
Supabase: proiect `bursa-transport` (ref `svvjzzumhnapeizgszdh`, eu-central-1, plan Free).

## Implementat
- **Backend:** Postgres + Auth + Realtime + Storage + Edge Functions. Migrații în `supabase/migrations/` (5 fișiere, toate aplicate live).
  RLS pe toate tabelele; rolurile expeditor / transportator / ambele vin din firmă, admin din `profiles.is_admin`.
  localStorage nu mai conține date comerciale (doar preferința de rol pentru firmele „ambele”).
- **Licitații inverse:** publice sau confidențiale (sealed); pas minim configurabil; licitare automată (proxy) până la minimul
  transportatorului; anti-sniping +60 s (max. 60 prelungiri); „Rezervă acum”; atribuire manuală sau automată la închidere
  (pg_cron la 1 min); istoric imuabil (`bid_events`, fără UPDATE/DELETE); atribuire atomică (blocare rând + unicitate booking);
  ceas sincronizat cu serverul (`server_now()`); toate validările în funcții SECURITY DEFINER – clientul nu poate seta
  prețuri, statistici, statut sau termen (gardă pe scrieri directe).
- **Verificări / antifraudă:** tabele `company_verifications`, `company_documents`, bucket privat `company-docs`.
  Automat (REAL, gratuit): CUI la ANAF (PlatitorTvaRest v9) și cod TVA în VIES, prin Edge Function `verify-company`;
  se salvează sursa, ora și răspunsul brut; „verificat” doar dacă sursa confirmă ȘI denumirea se potrivește strict,
  altfel „în revizuire”/„eșuat”/„sursă indisponibilă”. Manual (document + admin): licență ARR, asigurare CMR, titular IBAN,
  reprezentant legal. Scor de risc, detectare duplicate (CUI/telefon), blocare firmă (retrage ofertele active),
  denumirea nu se mai poate schimba după verificarea oficială.
- **Securitate:** rate limiting (oferte 20/min, Rezervă acum 10/min, anunțuri 30/h, mesaje 20/min, firme 3/zi, evaluări 20/zi,
  verificări 5/h per firmă), jurnal de audit imuabil pe 9 tabele (doar admin), validare anti-XSS pe server
  (+ React escapează), PostgREST parametrizat (fără SQL injection), telefoane ascunse până la atribuire.
- **Frontend:** login email+parolă / link magic, înregistrare firmă, Realtime + resincronizare la revenirea online,
  formular cu tip licitație / pas minim / atribuire automată, licitare automată, istoric oferte, insigne doar din
  verificări reale („declarat, neverificat” altfel), panou de verificare în profilul firmei, pagină Admin.
- **Feed Facebook:** neschimbat (`public/data/facebook-posts.json`, `npm run import:fb`); pe alt branch decât `main`
  scriptul nu mai face push.

## Teste (toate trec)
| Comandă | Ce | Rezultat |
|---|---|---|
| `npm test` | unitare (vitest): ceas server, reguli licitație, validare, feed Facebook, parser, piață | 16/16 |
| `npm run test:sql` | Postgres 17 local cu toate migrațiile + seed: fluxuri, RLS, manipulare preț/termen, proxy, sealed, anti-sniping, auto-award, rate limit, XSS, verificări, blocare, audit, gărzi | 82 verificări (24 + 58) |
| `npm run test:load` | 120 ofertanți simultan (conexiuni paralele): 240 oferte, 120 proxy, 120× Rezervă acum, 50 acceptări paralele, anti-sniping | 11/11; 0 erori neașteptate, 1 singur câștigător la fiecare cursă, p95 ≈ 320 ms |
| `npm run test:live` | proiectul real prin HTTP + Realtime, 7 conturi de test | 52/52 (Realtime ≈ 0,5 s; 20 Rezervă acum simultane → 1 booking; 40 oferte simultane consistente) |
| `npm run test:e2e` | Chrome pe previzualizarea /dev/: vizitator, login, ofertă din UI, actualizare în timp real, offline→online, ceas decalat +2 h | 11/11 |

Conturile de test se generează cu `node tests/live/create-users.mjs <folder>` și se șterg cu `tests/live/cleanup.sql`.

## Ce trebuie configurat manual (Supabase Dashboard → proiectul bursa-transport)
1. **Authentication → Sign In / Providers → Email:** dezactivează „Confirm email” SAU configurează SMTP propriu
   (Authentication → Emails → SMTP, ex. Resend/Brevo). Fără asta, serverul de email inclus trimite doar către membrii
   organizației, deci firmele noi nu își pot confirma contul.
2. **Authentication → URL Configuration:** Site URL `https://calin555.github.io/bursa-transport/`; Redirect URLs:
   `https://calin555.github.io/bursa-transport/` și `https://calin555.github.io/bursa-transport/dev/`.
3. (Opțional, plan Pro) **Leaked password protection** (advisor).
4. Fă-ți cont pe site și spune-mi emailul: îți setez `is_admin` (nu dăm admin automat după email).

## În afara Etapei 1 – ce ar fi nevoie
- Plăți cu comision 1%: cont Stripe (Connect) sau Mangopay, KYC firmă, chei API (secret doar în Edge Functions), decizie legală (escrow/PSP).
- Estimare preț AI: istoric real de curse + cheie API model; hărți/GPS: cheie Mapbox/Google, aplicație șofer.
- Comenzi PDF, PWA, 8 limbi, EUR/RON/PLN (curs BNR), 2FA (Supabase MFA), dashboard venituri, import CSV/API, analiză juridică (GDPR, termeni, contract de transport).
