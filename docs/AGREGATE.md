# CargoBursa Agregate (`/agregate`)

Modul separat pentru comerțul și transportul agregatelor. Folosește conturile și firmele existente, dar are aplicație, tabele și funcții proprii. **Nu este legat din meniul platformei** (un test unitar verifică asta).

## Unde este ce
| Zonă | Fișiere |
|---|---|
| Intrare și ecrane | `agregate/index.html`, `src/agregate/main.jsx`, `App.jsx`, `components/` |
| Acces la date | `src/agregate/api.js` (doar RPC `agg_*` + stocare) |
| Logică pură | `logic.js`, `geo.js`, `materials.js`, `seo.js` (teste: `tests/unit/agregate.test.js`) |
| Bază de date | `supabase/migrations/20261222200000_agregate_schema.sql`, `…201000_agregate_rpc.sql`, `…210000_agregate_beton_asfalt.sql` (teste: `19_agregate.sql`, `20_agregate_beton_asfalt.sql`) |
| Ilustrații | `public/agregate/mat/*.webp`, generate de `scripts/make-agregate-images.py` și `make-agregate-machines.mjs`; se pot înlocui cu fotografii (640×420) |

Rute: ecranele aplicației sunt în hash (`/agregate/#/cereri`), paginile locale au adrese proprii (`/agregate/nisip/cluj/`).

## Beton, asfalt, utilaje (migrația `20261222210000_agregate_beton_asfalt.sql`)
- **Secțiuni** (`agg_categories.section`): agregate, beton, asfalt, utilaje. „Transport” este un mod de cerere, nu o categorie. Clasele de beton și mixturile sunt rânduri în `agg_granulations`, legate de categorie; se administrează din Setări → Catalog.
- **Stații** (`agg_plants`): o firmă poate avea mai multe, fiecare cu locație, capacitate, rază, certificări și timp maxim de transport. Distanța se calculează de la cea mai apropiată stație potrivită.
- **Componente** (`needs` pe cerere, `covers` pe ofertă și comandă): material, transport, pompare, manoperă, utilaje. Clientul poate accepta oferte de la firme diferite; cererea rămâne deschisă până sunt acoperite toate (`private.agg_open_needs`).
- **Cine poate oferta**: `private.agg_caps`. Betonul se transportă doar de firme cu autobetonieră înscrisă; șapa și mortarul la fel.
- **Fezabilitate**: la categoriile cu `time_critical`, cine livrează confirmă timpul de transport. Peste limita stației, condițiile tehnologice sunt obligatorii. Estimarea = linie dreaptă × factor de drum ÷ viteza medie (ambele din Setări).
- **Asfalt**: tone = suprafață × grosime × densitate. Densitățile inițiale (2,35 t/m³ la mixturile la cald) sunt orientative.
- **Livrări programate** (`agg_deliveries`): programul clientului devine plan, furnizorul îl împarte pe curse. După ultima cursă, cantitatea comenzii devine suma curselor.
- **Fluxul comenzii** (`agg_orders.flow`): `livrare`, `ridicare` sau `lucrare` (confirmată → în execuție → executat).
- **Hartă**: `agg_map` (public, fără telefoane) și `agg_count_eligible`, care întoarce doar numărul de firme. Cererea ajunge la firmele eligibile din raza aleasă, cel mult 200.

## Verificarea firmelor la ANAF și a reprezentantului (migrația `20261226210000_agregate_anaf.sql`)
- **Sursa:** serviciul web oficial ANAF `PlatitorTvaRest/v9/tva`, apelat prin POST, cu CUI-ul și data curentă, **doar pe server**, din funcția edge `anaf-verify`. Nu există date simulate.
- **Formular:** CUI cu sau fără prefixul RO, verificarea cifrei de control și butonul „Verifică firma la ANAF”. Denumirea și nr. de registru vin din ANAF și nu se pot modifica. Se afișează adresa sediului social, județul și localitatea, codul CAEN, statutul fiscal și statutul de plătitor TVA. Contactul, telefonul și punctele de lucru se completează manual.
- **Reguli pe server** (`agg_save_provider`; nu se pot ocoli din interfață sau prin apel direct la API):
  - CUI invalid → refuzat;
  - CUI negăsit la ANAF sau firmă radiată → înscriere blocată;
  - firmă inactivă fiscal → se salvează, dar nu se activează;
  - ANAF indisponibil → ciornă cu statusul „Verificare în așteptare”, iar cron-ul reîncearcă;
  - CUI schimbat → statusul se recalculează pentru noul CUI;
  - firmele neplătitoare de TVA sunt acceptate.
- **Oferte:** trigger-ul `agg_offer_gate` pe `agg_offers` refuză ofertele noi dacă firma nu e „Verificată ANAF” sau dacă reprezentantul nu e aprobat.
- **Reprezentant:** documentele de reprezentare (vizibile doar titularului și adminului) se aprobă din Admin → Firme. Dacă firma e deja activată comercial în CargoBursa, reprezentantul e considerat verificat. E-mailul folosește confirmarea platformei. Verificarea prin SMS apare ca „neactivă” până se configurează un furnizor SMS (vezi `docs/INREGISTRARE.md`).
- **Același CUI:** nu se creează o firmă duplicată. Utilizatorul trimite o cerere de acces (`agg_request_access`), iar adminul o aprobă. Utilizatorii autorizați lucrează în contul aceleiași firme (`agg_provider_users`).
- **Reverificare:** la 30 de minute, cron-ul `agg-anaf-reverify` cheamă `anaf-verify` cu `mode=reverify` pentru CUI-urile verificate acum 7 zile sau mai mult. Loturile au cel mult 100 de CUI, cu o cerere pe secundă. La erori, reîncercările se rar progresiv (de la 15 minute la 12 ore). Dacă firma devine inactivă, ofertele noi se blochează automat, iar adminul și reprezentantul primesc notificare. Comenzile și istoricul rămân.
- **Protecții:**
  - limită de 10 verificări la 10 minute pentru fiecare utilizator și 300 la 10 minute în total;
  - cache de o oră pentru căutări;
  - timeout de 10 s și o reîncercare;
  - jurnal de audit în `private.anaf_audit`, păstrat 400 de zile;
  - datele oficiale și răspunsul brut se păstrează în `private.anaf_cache`, inaccesibil din API.
- **Feature flag:** `private.app_settings.agg_anaf_required` (activ pe dev). Adresa pentru cron se setează în `anaf_reverify_url`.
- **Observație:** ANAF răspunde cu HTTP 404 când niciun CUI nu e găsit, dar trimite corpul normal (`notFound`). Funcția tratează acest caz ca „negăsit”, nu ca „indisponibil”.

## Roluri: cumpărător, furnizor, transportator (migrația `20261227100000_agregate_roluri.sql`)
- **Rolurile** se calculează pe server din datele existente, fără coloane noi și fără mutarea datelor (`private.agg_roles`, întoarse în `agg_me.roles`):
  - `BUYER`: membru cu rol de client persoană fizică sau firmă, nesuspendat;
  - `SUPPLIER`: firmă activă cu „Furnizor” bifat;
  - `CARRIER`: firmă activă cu „Transportator” sau cu servicii (pompare, asfaltare, utilaje).
- Un cont poate avea mai multe roluri. **Rolul activ** se alege din selectorul din antet, fără delogare. E doar contextul interfeței (culoare, meniu, panou) și se ține în browser (`agg:rol`).
- **Permisiuni pe server**, după rolurile deținute:
  - cererile cer rolul BUYER;
  - catalogul cere tipul de furnizor potrivit;
  - flota (`agg_save_vehicle`) cere CARRIER, transport propriu sau o stație de betoane ori asfalt;
  - ofertele trebuie acoperite de rolurile firmei, plus verificarea ANAF și aprobarea reprezentantului.
- **Panouri:**
  - `#/cumparator`: solicită ofertă, cererile mele, oferte primite (`agg_received_offers`), comenzi, furnizori din apropiere;
  - `#/furnizor`: cereri disponibile (filtrul `needs_any` din `agg_list_requests`), oferte trimise, catalog, prețuri și stocuri, puncte de lucru, vânzări;
  - `#/transportator`: curse disponibile, oferte de transport, flotă, transporturi active, istoric și încasări.
- **Încasările** sunt suma comenzilor livrate sau finalizate. Clientul plătește direct firmei; CargoBursa nu încasează banii.
- **Culori:** cumpărător portocaliu, furnizor albastru, transportator verde (`src/agregate/roles.css`). Fiecare rol are și pictogramă și text, deci nu se distinge doar prin culoare.
- **Limitare:** „Puncte de lucru” arată punctul principal al firmei și stațiile de betoane sau asfalt. Pentru balastiere, cariere și depozite nu există încă puncte de lucru suplimentare.

## Fluxul unei comenzi
`publicata → oferte_primite → acceptata` (cerere), apoi `oferta_acceptata → confirmata → incarcare → in_transport → livrat → finalizat` (comandă), plus `anulat` și `in_disputa`. La „doar material” nu există `in_transport`.

- Totalul ofertei se calculează pe server. Acceptarea trimite totalul văzut de client; dacă oferta s-a schimbat între timp, este refuzată.
- Recalculare: `real` = se plătește cantitatea cântărită, iar peste toleranță doar cu acordul clientului; `fix` = preț neschimbat.
- Livrarea se confirmă cu PIN (5 încercări) sau din aplicație, de client.
- Dacă furnizorul anulează, cererea se redeschide.

## Cine ce vede
- Tabelele `agg_*` nu au drepturi pentru `anon` / `authenticated`. Totul trece prin RPC-uri `security definer`.
- Vizitatorii văd localitatea. Adresa exactă, telefonul, numele și coordonatele ajung doar la ofertantul ales, cât timp comanda e deschisă.
- Un ofertant nu vede ofertele celorlalți.
- Fotografiile și documentele stau în bucketul privat `agg-files`; pozele firmelor, în `agg-public`.
- La ștergerea contului (GDPR), triggerul `agg_user_delete` anonimizează datele. Fișierele se elimină din Administrare → Statistici.

## Plăți și comision
Plata este directă între părți. `agg_payments` și `agg_payment_splits` țin evidența și sunt pregătite pentru un procesator marketplace. Cardul nu poate fi activat cât timp `needs_processor = true`. Nu există sold sau portofel.
Comisionul (procent, sumă fixă sau abonament) pornește de la 0% și se copiază pe comandă la acceptare. Plafoanele de numerar (Legea 70/2015: 10.000 lei persoane fizice, 5.000 lei firme) și cota TVA se schimbă din Administrare → Setări.

## Publicare
1. Aplică cele trei migrații, în ordine, pe proiectul de dezvoltare, apoi pe producție. Doar adaugă obiecte; singurul element legat de un tabel existent este triggerul de pe `auth.users`.
2. Publică codul. Build-ul scrie `dist/agregate/**/index.html` și `dist/agregate/sitemap.xml`.
3. Administrare: `/agregate/#/admin`, pentru conturile cu `profiles.is_admin`.

## Limitări cunoscute
- Distanțele sunt în linie dreaptă, nu pe șosea.
- Mesajele se reîmprospătează la 8 secunde, notificările la 45 de secunde (fără Realtime). Nu există notificări push.
- Emailurile folosesc coada platformei (`email_outbox`) și pleacă doar dacă furnizorul de email este configurat.
- Emailul de confirmare la cont nou duce pe prima pagină CargoBursa, nu pe `/agregate`.
- Exportul GDPR existent (`my_data_export`) nu include încă datele din Agregate.
- Abonamentul se activează manual de administrator.
- Platforma nu validează tehnic clasa betonului, mixtura sau condițiile de punere în operă; le confirmă furnizorul.
