# CargoBursa – lista de pregătire pentru lansare

Actualizat: 6 decembrie 2026. Marcaje:
- **[GATA]** – făcut în etapele anterioare.
- **[GATA ACUM]** – făcut în această etapă (backup `backup-pre-launch-2026-12-06`).
- **[CALIN]** – blocat până faci tu ceva (cont, cheie, plată sau decizie). Scrie exact ce, unde și cât costă.
- **[PANOU]** – un click în panoul Supabase, pe care îl pot face eu prin browser dacă ești logat.

## 1. Securitate
- [GATA] RLS pe toate tabelele. Scrierile sensibile (oferte, atribuiri, mesaje, verificări) trec doar prin funcții pe server. Istoricul ofertelor și jurnalul de audit nu pot fi modificate.
- [GATA] Blocarea acțiunilor comerciale până la aprobarea comercială se face pe server (cod P0403), nu doar în interfață.
- [GATA ACUM] Audit RLS și permisiuni pe baza live:
  - toate tabelele din `public` au RLS;
  - vizitatorii anonimi văd doar coloane publice (fără telefon sau persoană de contact);
  - bucket-ul de documente e privat.
- [GATA ACUM] Scorul de risc anti-fraudă nu mai e citibil public, ci doar de administratori (`admin_company_risk`).
- [GATA ACUM] `load_contact` nu mai poate fi apelat anonim.
- [GATA ACUM] Limitarea abuzurilor:
  - existau deja limite per utilizator pentru oferte (20/min), mesaje (20/min, 500/zi), conversații noi (30/oră), anunțuri (30/oră, 200/zi), înregistrare firmă (3/zi);
  - conturi multiple de pe același dispozitiv: NU se blochează (amprenta e grosieră – același model de telefon ar bloca clienți reali); se marchează „shared_device” și cresc scorul de risc pentru revizuire în Admin;
  - nou: plafon global de 200 de firme noi pe oră (frână la atacuri);
  - nou: jurnalul de erori e plafonat per IP și global.
- [GATA ACUM] Datele de contact din textele libere se ascund automat ca „[contact ascuns]”. Este vorba de observațiile la anunțuri, textul sursă și întrebările publice de pe curse; regula acoperă telefoane, emailuri, linkuri WhatsApp, Telegram și Messenger. Contactul se pune în câmpul dedicat, vizibil doar firmelor activate. Mesajele private nu se filtrează, pentru că ambele firme sunt deja aprobate comercial (altfel serverul refuză mesajul).
- [GATA ACUM] Notificările de mesaje private circulă pe un canal Realtime **privat**. Doar utilizatorii firmei destinatare se pot abona; alte firme și vizitatorii primesc refuz (testat).
- [GATA ACUM] CAPTCHA (Cloudflare Turnstile) e pregătit în cod pentru toate formularele de autentificare și **oprit implicit**.
- [CALIN] **CAPTCHA anti-roboți (gratuit):**
  1. Fă un cont pe dash.cloudflare.com → Turnstile → Add widget (domeniile: `calin555.github.io` și viitorul domeniu, mod Managed). Primești *Site Key* și *Secret Key*.
  2. Pune *Secret Key* în Supabase → Authentication → Attack Protection → Enable CAPTCHA protection → provider Turnstile. **[PANOU]**
  3. Pune *Site Key* în GitHub → repo → Settings → Secrets and variables → Actions → **Variables** → `TURNSTILE_SITE_KEY`. Apoi trebuie redeploy.
  4. Ordinea contează: întâi variabila GitHub plus redeploy, apoi activarea în Supabase. Altfel autentificarea refuză cererile fără token.
- [PANOU] **Leaked password protection** (blochează parolele apărute în scurgeri publice) cere **planul Pro** (25 $/lună). Pe Free comutatorul e dezactivat.
- [PANOU] Authentication → Sign In / Providers → Email:
  - **Secure password change** = ON (gratuit);
  - lungime minimă a parolei 10 (gratuit; interfața cere deja 10).
- [PANOU] Authentication → Rate Limits: verifică „Sign-ups and sign-ins per 5 min per IP” (implicit 30) și „Token verifications”. Valorile implicite sunt rezonabile pentru lansare.
- [CALIN] **URGENT:** parola contului de admin a fost scrisă în acest fișier (repo public, rămâne în istoricul git). Schimb-o imediat din Cont → Parolă și securitate (minimum 12 caractere, unică) și activează passkey. Nu scrie parole în repo.

## 2. Juridic și GDPR
- [GATA] Consimțămintele (termeni + confidențialitate, cu versiune, dată și browser) se salvează la înregistrare și nu pot fi modificate.
- [GATA] Export de date („Cont → Datele mele” → descarcă JSON), cerere de ștergere și coadă GDPR în Admin.
- [GATA] Ștergerea unui cont nu mai e blocată de tabelele de consimțăminte.
- [GATA] Termenii și Politica de confidențialitate (versiunea 2026-12-05) sunt publicate ca versiune finală, la decizia operatorului (20.12.2026); mențiunea „Document în curs de revizuire juridică” a fost scoasă.
- [GATA ACUM] Politica de confidențialitate explică stocarea din browser și jurnalul de erori (păstrat 30 de zile, fără IP).
- [GATA ACUM] Informare despre stocare la prima vizită. Site-ul folosește doar stocare strict necesară (sesiune, temă, preferințe) și **nicio** urmărire sau reclamă, deci nu e nevoie de banner de consimțământ, doar de informare (ePrivacy art. 5(3)). Dacă vei adăuga Google Analytics, Meta Pixel etc., va fi nevoie de un banner de consimțământ real.
- [CALIN] **Avocat:** revizuirea Termenilor, a Politicii de confidențialitate și a unui DPA cu furnizorii.
  - Furnizori: Supabase = procesator UE (Frankfurt); GitHub Pages = SUA; Cloudflare dacă activezi Turnstile.
  - Datele firmei operatoare trebuie trecute în pagini: denumire, CUI, sediu, email de contact pentru GDPR.
  - Cost estimativ: 1.500–4.000 lei, o singură dată.
  - Trimite-mi textele finale și le public cu o versiune nouă; utilizatorilor li se va cere acordul din nou.
- [GATA ACUM] Pagina **Contact** (`#/contact`, link în subsol): email + cine operează site-ul. Termenii și Politica de confidențialitate au secțiunea „Cine operează platforma” / „Operatorul datelor”. Toate citesc din `src/data/site-info.js`.
- [GATA ACUM] Operator: Oldwood Transilvania SRL, CUI RO37435055, telefon 0733 804 323 (în `src/data/site-info.js`).
- [GATA ACUM] Datele operatorului sunt complete: Reg. Com. J2017001831120, sediul în Huedin, Av. Iancu nr. 108A, jud. Cluj (`src/data/site-info.js`).
- [GATA ACUM] `contact@cargobursa.ro` se redirecționează prin ImprovMX către Gmail (MX + SPF comun cu Resend: `v=spf1 include:spf.improvmx.com include:amazonses.com ~all`), testat pe 7 decembrie 2026.
- Detalii (pentru referință) – **Adresa `contact@cargobursa.ro`** (redirecționare gratuită către Gmail-ul tău, ~10 minute). Alege UNA dintre variante:
  - **Cloudflare Email Routing** – doar dacă DNS-ul domeniului e (sau îl muți) la Cloudflare: Cloudflare → `cargobursa.ro` → Email → Email Routing → Get started → Custom address `contact` → Destination = Gmail-ul tău → confirmi emailul primit → „Add records and enable” (adaugă singur MX + SPF).
  - **ImprovMX** (DNS rămâne la firma de la care ai cumpărat domeniul): cont pe improvmx.com cu domeniul `cargobursa.ro`, alias `contact` → Gmail-ul tău. În panoul DNS al domeniului adaugi:
    - `MX` `@` → `mx1.improvmx.com` (prioritate 10) și `MX` `@` → `mx2.improvmx.com` (prioritate 20);
    - `TXT` `@` → `v=spf1 include:spf.improvmx.com ~all` (dacă există deja un TXT `v=spf1`, adaugi doar `include:spf.improvmx.com` în el – un domeniu are voie la UN singur SPF).
  - Test: trimite un email la `contact@cargobursa.ro` din alt cont; trebuie să ajungă în Gmail (propagarea DNS poate dura până la câteva ore).
  - **Răspuns ca `contact@`:** Gmail → Setări → Conturi → „Trimite e-mail ca” → adaugi `contact@cargobursa.ro` cu serverul SMTP al furnizorului de trimitere (Resend: `smtp.resend.com`, port 465, user `resend`, parola = cheia API; vezi secțiunea 3). Fără asta, răspunsurile pleacă de pe Gmail-ul personal.
  - MX-ul de pe `@` nu intră în conflict cu Resend/Brevo pentru trimitere (Resend folosește subdomeniul `send.`).
- [CALIN] Înregistrarea ANSPDCP nu mai e obligatorie, dar e nevoie de un registru al prelucrărilor (art. 30). Îl poate face avocatul.
- [GATA ACUM] Feed-ul din grupurile de Facebook (`public/data/facebook-posts.json`) nu mai conține nume, telefoane sau autori; textele trec prin aceeași mascare „[contact ascuns]” (import și afișare). Contactul se face prin postarea originală. [CALIN] Versiunile vechi ale fișierului, cu telefoane, rămân în istoricul git: ștergerea lor cere rescrierea istoricului (`git filter-repo`) și un push forțat pe `main` – decizia ta, de discutat cu avocatul.

## 3. Autentificare și email
- [GATA] Cont fără parolă (link pe email), confirmare email prin link, reautentificare (step-up) pentru IBAN și telefon.
- [GATA ACUM] Clientul Supabase are activată opțiunea experimentală pentru passkeys (`auth.experimental.passkey`). Fără ea, butoanele de passkey nu ar fi mers nici după activarea din panou.
- [GATA ACUM] Passkeys activate pe 7 decembrie 2026 (RP ID `cargobursa.ro`, origini `https://cargobursa.ro`, `https://www.cargobursa.ro`), testate pe telefon.
- Detalii (pentru referință) – **Passkeys** (gratuit, beta): Authentication → Passkeys → Enable.
  - Relying Party Display Name: „CargoBursa”.
  - RP ID: `calin555.github.io` (sau domeniul tău, dacă îl cumperi **înainte**).
  - Origins: `https://calin555.github.io`.
  - Passkey-urile sunt legate de RP ID: dacă schimbi domeniul după activare, utilizatorii trebuie să-și refacă passkey-ul. **Recomandare:** activează passkeys abia după ce ai domeniul.
- [GATA ACUM] SMTP propriu prin Resend (domeniul `cargobursa.ro` verificat, regiunea UE), configurat pe 7 decembrie 2026. [CALIN] Rămâne de mărit „emails per hour” în Rate Limits.
- Detalii (pentru referință) – **SMTP propriu:** emailul inclus în Supabase trimite doar câteva mesaje pe oră.
  - Resend (gratuit până la 3.000 emailuri/lună, apoi 20 $/lună) sau Brevo (gratuit 300/zi).
  - Necesită domeniul tău, verificat prin DNS (SPF, DKIM).
  - Supabase → Authentication → Emails → SMTP Settings: host `smtp.resend.com`, port 465, user `resend`, parolă = cheia API, expeditor `noreply@<domeniu>`. **[PANOU]**
  - Apoi Authentication → Rate Limits → „emails per hour” = 100 sau mai mult. **[PANOU]**
  - Template Magic Link: adaugă `{{ .Token }}` pentru confirmarea prin cod. **[PANOU]**
- [GATA ACUM] Emailurile de notificare pleacă prin Resend din 7 decembrie 2026 (`pg_net` + Vault + `EMAIL_FLUSH_SECRET`; test trimis cu succes). Cele 16 emailuri vechi cu starea „neconfigurat” nu se mai trimit.
- Detalii (pentru referință) – **Emailuri de notificare** (depășire ofertă, închiderea licitației, câștig/pierdere, aprobat, respins, IBAN schimbat): stau în `email_outbox` cu starea „neconfigurat”. Notificările din aplicație (clopoțel) funcționează fără nicio cheie. Ca să pornească și emailul:
  1. Cont la [Resend](https://resend.com) (gratuit până la 3.000/lună) sau [Brevo](https://www.brevo.com) (gratuit 300/zi). Verifică domeniul `cargobursa.ro` (sau, până atunci, folosește expeditorul de test al furnizorului).
  2. Supabase → Edge Functions → Secrets:
     - `RESEND_API_KEY` = cheia Resend **sau** `BREVO_API_KEY` = cheia Brevo;
     - `EMAIL_FROM` = `CargoBursa <noreply@cargobursa.ro>` (după verificarea domeniului);
     - `EMAIL_FLUSH_SECRET` = un șir aleator (parolă lungă), folosit de jobul din bază ca să apeleze funcția.
  3. În SQL Editor: `update private.app_settings set value = '"resend"' where key = 'email_provider';` (sau `'"brevo"'`).
  4. În Vault (Database → Vault): secretul `email_flush_url` = `https://svvjzzumhnapeizgszdh.supabase.co/functions/v1/send-email-outbox` și `email_flush_secret` = aceeași valoare ca `EMAIL_FLUSH_SECRET`. Fără aceste două secrete, jobul `bursa-flush-email` nu face nimic (nu trimite emailuri false).
  5. Deploy-ul funcției edge `send-email-outbox` (dacă nu e deja pe proiect). Utilizatorii pot opri emailul din Contul meu → „Notificări pe email”.
- [GATA ACUM] **Alertă admin la client nou** (13 decembrie 2026): la fiecare firmă nouă înregistrată (profilul primește `company_id`), toți administratorii (`profiles.is_admin`) primesc notificare în aplicație + email `CargoBursa: Client nou: <firmă>` prin `email_outbox` (migrația `20261213100000_admin_new_company_notification.sql`). Firma nouă nu primește nimic. Înainte nu exista această alertă.
- [CALIN] **SMS (opțional la lansare):**
  - Twilio: cont + număr expeditor, aproximativ 0,05–0,08 $/SMS în RO.
  - Supabase → Authentication → Sign In / Providers → Phone: Account SID, Auth Token, Message Service SID. **[PANOU]**
  - Apoi: `update private.app_settings set value='true' where key='sms_enabled';`
  - Până atunci pasul „Telefon” apare „neconfigurat” și nu e obligatoriu.

## 4. Monitorizare
- [GATA ACUM] Jurnal de erori propriu, fără servicii externe:
  - erorile JavaScript din browserele vizitatorilor ajung în baza de date (fără IP, fără parametri din URL, plafonat) și se văd în **Admin → Erori site**;
  - se șterg automat după 30 de zile;
  - ecran prietenos „A apărut o eroare” în loc de pagină albă.
- [GATA ACUM] Verificare de disponibilitate la 30 de minute (GitHub Actions, gratuit): site, bază de date, funcția ANAF/VIES. La eșec GitHub îți trimite email. Ajută și la ținerea proiectului Supabase Free „activ”.
- [CALIN] *Opțional*, **Sentry** (gratuit 5.000 erori/lună): creezi proiect Browser JavaScript → Settings → Loader Script → copiezi URL-ul `https://js.sentry-cdn.com/<cheie>.min.js` → GitHub Variables → `SENTRY_LOADER_URL` → redeploy. Fără variabilă, Sentry rămâne oprit.
- [PANOU] Supabase → Logs & Analytics: pe Free se păstrează 1 zi, pe Pro 7 zile.

## 5. Performanță
- [GATA ACUM] Lighthouse (build de producție, local):
  - mobil: performanță 89, accesibilitate 100, bune practici 100, SEO 100;
  - desktop: 100 / 100 / 100 / 100.
  - Corectat: deplasarea de layout la încărcare (CLS 0,15 → 0), contrastul din meniu, eticheta butonului de logo.
- [GATA] Test de concurență: 120 de transportatori licitează simultan; „Rezervă acum” are exact un câștigător; anti-sniping. Rezultat: p50 70 ms, p95 292 ms (local).
- [GATA] Indexuri. Advisorul de performanță arată doar indexuri „nefolosite încă”, normal pentru un proiect nou.

## 6. SEO
- [GATA ACUM] Titlu, descriere, canonical, Open Graph + Twitter Card cu imagine 1200×630 (`og-image.png`), JSON-LD (WebSite), `<noscript>`, `robots.txt`, `sitemap.xml`, manifest cu scurtături. Previzualizarea `/dev/` are `noindex`.
- [GATA ACUM] Pagină 404 pentru rute inexistente (atât `#/ceva`, cât și căi greșite pe server).
- [LIMITARE] Pe `calin555.github.io/bursa-transport/`, Google citește `robots.txt` doar din rădăcina domeniului, deci al nostru contează abia cu domeniu propriu. Site-ul folosește rute cu `#`, deci se indexează doar pagina principală (suficient pentru o aplicație). Pentru pagini indexabile per traseu ar fi nevoie de randare pe server, o etapă separată.
- [CALIN] După domeniu: Google Search Console → adaugi proprietatea (verificare DNS TXT) → trimiți `https://<domeniu>/sitemap.xml`. Gratuit.

## 7. Domeniu propriu: `cargobursa.ro`
- [GATA] Aplicația și workflow-ul sunt pregătite: calea de bază, adresa publică, canonical, OG, sitemap și robots se generează din variabila `CUSTOM_DOMAIN`. Funcțiile edge acceptă implicit `https://cargobursa.ro` și `https://www.cargobursa.ro` (după redeploy-ul lor).
- [GATA ACUM] Pe 7 decembrie 2026 site-ul rulează pe `https://cargobursa.ro`: DNS configurat, domeniu setat în GitHub Pages cu HTTPS, variabila `CUSTOM_DOMAIN`, republicare făcută. Funcțiile edge acceptă deja domeniul. De confirmat: Supabase → Authentication → URL Configuration (pasul 5).
- Pașii folosiți (pentru referință), **în ordinea asta** (dacă domeniul se activează în GitHub înainte de DNS, site-ul e inaccesibil până propagă DNS-ul):
  1. **DNS** la firma de la care ai cumpărat domeniul (panoul de administrare DNS al `cargobursa.ro`):
     - șterge înregistrările implicite `A`/`AAAA` pentru `@` și `www` (pagina de parcare a registrarului), dacă există;
     - 4 înregistrări `A` pentru `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`;
     - opțional 4 înregistrări `AAAA` pentru `@`: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`;
     - `CNAME` pentru `www` → `calin555.github.io` (fără `/bursa-transport`).
     Propagarea durează de obicei 15 min – câteva ore (la .ro uneori până la 24 h).
  2. GitHub → repo → **Settings → Pages → Custom domain** = `cargobursa.ro` → Save. Când verificarea DNS e verde, bifezi **Enforce HTTPS** (certificatul apare în până la ~1 h).
  3. GitHub → repo → **Settings → Secrets and variables → Actions → Variables** → New repository variable: `CUSTOM_DOMAIN` = `cargobursa.ro`.
  4. Redeploy: Actions → Deploy to GitHub Pages → Run workflow (sau orice push pe `main`). Abia acum site-ul se construiește pentru `/` în loc de `/bursa-transport/`.
  5. **[PANOU] Supabase → Authentication → URL Configuration:**
     - Site URL = `https://cargobursa.ro/`;
     - Redirect URLs: adaugi `https://cargobursa.ro/**` și `https://www.cargobursa.ro/**`. Le păstrezi pe cele cu `calin555.github.io` o perioadă, pentru linkurile din emailurile deja trimise.
  6. Funcțiile edge: redeploy (`supabase functions deploy`) ca să preia originile noi, sau secretul `ALLOWED_ORIGINS="https://cargobursa.ro,https://www.cargobursa.ro,https://calin555.github.io"`.
  7. Turnstile (dacă îl activezi): adaugi `cargobursa.ro` în widget. Passkeys: RP ID = `cargobursa.ro`.
  8. Vechea adresă `calin555.github.io/bursa-transport/` redirecționează automat la `cargobursa.ro` (o face GitHub).
  9. Google Search Console: proprietate `cargobursa.ro` (verificare DNS TXT) → trimiți `https://cargobursa.ro/sitemap.xml`.

## 8. Backup și date
- [LIMITARE] Planul Free Supabase **nu are backup automat** și **pune pe pauză** proiectul după aproximativ 7 zile cu activitate prea mică. Verificarea la 30 de minute ajută, dar nu e o garanție.
- [GATA ACUM] Backup zilnic **criptat** prin GitHub Actions (`db-backup.yml`), oprit până adaugi secretele:
  - GitHub → Settings → Secrets and variables → Actions → **Secrets**:
    - `SUPABASE_DB_URL` = Supabase → Connect → Session pooler → URI (cu parola bazei);
    - `BACKUP_PASSPHRASE` = o parolă lungă, păstrată separat.
  - Repo-ul e public, de aceea backup-ul e criptat AES-256. Fără parolă nu poate fi deschis de nimeni (nici de tine).
- [CALIN] **Recomandat la lansare: Supabase Pro (25 $/lună, aproximativ 115 lei).** Include:
  - backup zilnic păstrat 7 zile și fără pauză pentru inactivitate;
  - leaked password protection, loguri 7 zile, 8 GB;
  - posibilitatea unui proiect de dezvoltare separat (+10 $/lună) sau Branching.
  - Unde: Supabase → Organization → Billing → Upgrade to Pro.
- [GATA] Date demo marcate „Date demonstrative” și regenerate zilnic. Feed-ul Facebook se actualizează prin rutina de import.

## 9. Separarea dezvoltare / producție
- **Acum:** `/dev/` folosește aceeași bază ca producția. Conturile de test (`bt-smoke-*@example.com`) se șterg după fiecare rulare.
- **Planul Free** permite maximum **2 proiecte active** în organizație. Ai deja 2 active: `bursa-transport` și un alt proiect (`dynnchhopbrpafhjsxhn`); „Site Case Smart” e pe pauză. Un proiect de dezvoltare gratuit e posibil doar dacă pui pe pauză `dynnchhopbrpafhjsxhn` (decizia ta, nu l-am atins).
- **Recomandare:** la lansare treci pe Pro și creezi proiectul de dezvoltare (+10 $/lună) sau folosești Branching. Apoi construcția `/dev/` primește URL-ul și cheia publică ale proiectului de dezvoltare, prin variabilele `DEV_SUPABASE_URL` și `DEV_SUPABASE_PUBLISHABLE_KEY` (le leg eu). Migrațiile se aplică întâi pe dezvoltare, apoi pe producție.

## 10. Operare admin (zilnic)
- [GATA] Admin are filele:
  - Activări (aprobă, respinge, suspendă);
  - Documente;
  - Revendicări CUI;
  - Semnale de risc;
  - GDPR;
  - Firme și risc;
  - Duplicate;
  - Audit;
  - **Erori site** (nou).
- [CALIN] De făcut acum:
  - aprobă firma ta „Oldwood Transilvania” (Admin → Activări → Aprobă);
  - decide pentru „CORRETTO MED S.R.L.” (utilizator real, risc 70 din cauza unui telefon duplicat): verifică documentele, apoi aprobă sau respinge.
- [CALIN] Plăți cu comision 1% (Stripe Connect sau Mangopay): necesită cont de firmă la furnizor, KYC și o decizie juridică (fără custodie directă a banilor). Plățile către IBAN neverificat rămân blocate.
- [CALIN] Verificarea titularului IBAN (SurePay sau Verification of Payee prin bancă/PSP): contract plus chei API. Până atunci titularul apare „neverificat”.

## Remedieri după auditul din 6 decembrie 2026 (`docs/AUDIT-2026-12-06.md`)
În cod sunt gata. Pe proiectul live mai trebuie aplicate:
- [CALIN] Migrația `supabase/migrations/20261206130000_audit_fixes.sql` (SQL Editor sau `supabase db push`). Linkurile `source_url` care nu sunt `https://…facebook.com/` devin goale.
- [GATA, aplicată pe producție 06.12.2026] Migrația `supabase/migrations/20261206150000_city_country_check.sql`: orașele cunoscute nu mai pot fi salvate în altă țară (ex. „Iași, Grecia”), nici prin API. Anunțurile vechi greșite rămân, dar nu blochează alte modificări; se corectează din editare.
- [GATA, aplicată pe producție 06.12.2026] Migrația `supabase/migrations/20261206170000_groupage.sql`: grupaj (`loads.load_type`, `loads.ldm`, `trucks.free_pallets`, `trucks.free_ldm`); tipul se blochează după prima ofertă; `lane_rates` doar din curse complete.
- [GATA ACUM] **Expeditor anonim până la atribuire** (aplicat în producție pe 7 decembrie 2026), în 3 pași, în ordinea asta: (1) migrația `20261207080000_anonymous_shipper.sql` (view-urile `loads_public`, `load_messages`, reguli; compatibilă cu site-ul vechi); (2) publicarea frontend-ului; (3) migrația `20261207081000_anonymous_shipper_after_frontend.sql` (scoate dreptul de citire directă a expeditorului din `loads`, `messages`, `load_status_events` și tabelele din publicarea Realtime). Reputația se arată pe intervale și doar dacă cel puțin 3 expeditori au aceeași combinație. Conversațiile private pornesc doar după atribuire.
- [GATA ACUM] Republicate pe 7 decembrie 2026 Edge Functions `company-lookup` și `verify-company` (folosesc `supabase/functions/_shared/http.ts`): `supabase functions deploy company-lookup verify-company`.
- [OPȚIONAL] Secretul `ALLOWED_ORIGINS` pentru Edge Functions: `supabase secrets set ALLOWED_ORIGINS="https://calin555.github.io"` (adaugă domeniul propriu când îl ai, separat prin virgulă). Fără el se acceptă doar GitHub Pages și localhost.
- [CALIN] Previzualizarea `dev` nu se mai publică pe baza de producție. Pentru a o reporni: proiect Supabase separat, apoi variabilele de repo `DEV_SUPABASE_URL` și `DEV_SUPABASE_PUBLISHABLE_KEY`. Recomandat și o origine separată (alt repo sau subdomeniu), pentru că pe aceeași origine codul din dev poate citi stocarea site-ului principal.
- [CALIN] Activează CAPTCHA (Turnstile, secțiunea 1). Limita de 5 firme noi / IP / oră e activă, dar CAPTCHA oprește roboții înainte de ea.
- [GATA ACUM] Testele (lint, unitare, SQL) rulează în GitHub Actions înainte de fiecare publicare; dacă pică pe `main`, site-ul rămâne la versiunea anterioară.
