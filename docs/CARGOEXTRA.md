# CargoExtra – Colete pe traseu (modul nou în CargoBursa)

> „Oricum mergi într-acolo. Câștigă în plus.” · „Trimite colete cu șoferii care merg deja în direcția ta.”

Marketplace de colete mici transportate de șoferi (camion, dubă, autoturism) care fac deja o cursă.
Același cont și aceeași autentificare ca CargoBursa, dar **anunțuri, comenzi, ratinguri și statistici separate**.

## 0. Stare și feature flags

| Flag | Unde | Implicit | Efect |
|---|---|---|---|
| `cargoextra_enabled` | `private.app_settings` (server) | `false` | Când e `false`, doar administratorii pot scrie (publica, oferta, rezerva). Citirea publică rămâne goală în practică. |
| `cargoextra_require_verified_driver` | server | `true` | Șoferul trebuie să aibă profilul CargoExtra verificat de un administrator ca să poată primi o comandă. |
| `VITE_FEATURE_CARGOEXTRA=1` | build (client) | nesetat | Afișează secțiunea CargoExtra în meniu chiar dacă serverul o are oprită (previzualizare `dev`). Fără el, secțiunea apare doar când `extra_config().enabled = true` sau pentru administratori. |
| `VITE_OSRM_URL` | build (client) | nesetat | URL-ul unui server OSRM (propriu sau cu condiții de utilizare compatibile). Nesetat → traseu aproximat (linie între localitățile intermediare × factor rutier 1,22), marcat „estimat”. Serverul demo public OSRM NU se folosește în producție (condiții de utilizare). |

**Activarea comercială (prod) necesită validare juridică** – vezi §9.

**Geocodare:** localitățile care nu sunt în lista locală (`src/data/geo.js`) se caută prin Photon (`photon.komoot.io`, date OpenStreetMap, © OpenStreetMap contributors); `src/data/extra/geocode.js`, rezultatele alese se țin minte local (max. 200). CSP `connect-src` include `https://photon.komoot.io`.

## 1. Arhitectură

- Frontend: `src/components/extra/*.jsx` (rută `#/extra/...`), logică pură în `src/data/extra/*.js` (matching, tarif, statusuri, validare) cu teste în `tests/unit/extra-*.test.js`.
- Acces la date: doar prin `src/data/api-remote.js` (funcții `extra*`).
- Backend: migrația `supabase/migrations/20261214090000_cargoextra_mvp.sql`, teste `supabase/tests/sql/17_cargoextra.sql`.
- Identitate: **pe utilizator** (`auth.uid()`), nu pe firmă – persoanele fizice pot trimite colete fără firmă. `company_id` e opțional (firme expeditoare/transportatoare).
- Matching: motorul complet (scor, profit, combinație optimă) rulează în client pe datele publice; **serverul recalculează autoritar** proiecția pe traseu și capacitatea pe segmente la acceptarea ofertei (tranzacție atomică, `FOR UPDATE` pe traseu și colet).
- Pagină SEO statică: `public/cargoextra/index.html` (servită la `/cargoextra/`), cu link spre aplicație.

## 2. Model de date (schema `public`, RLS activat pe toate)

Coordonate: `lat`/`lon` `double precision`. Traseu: `path jsonb` = `[[lat,lon], ...]` (2–600 puncte), `waypoints jsonb` = `[{"name","country","lat","lon"}, ...]` (2–12).

### `extra_profiles`
`user_id uuid pk → auth.users`, `role text` ∈ `persoana_expeditor, firma_expeditor, sofer_independent, sofer_angajat, firma_transport, destinatar`, `company_id uuid null → companies`, `display_name text` (prenume + inițială; 2–40), `verification text` ∈ `neverificat, in_verificare, verificat, respins` (implicit `neverificat`), `verification_note text`, `employer_authorized boolean default false` (șofer angajat: autorizarea firmei care exploatează vehiculul – confirmată de admin pe baza documentului), `driver_share_pct numeric(5,2) null` (procent șofer configurat de firmă), `created_at`, `updated_at`.
RLS: select propriu + admin. Scrieri doar prin RPC.

### `extra_routes` (trasee publicate de șoferi)
`id uuid pk`, `driver_user uuid not null`, `company_id uuid null`, `from_city, from_country, to_city, to_country text`, `waypoints jsonb`, `path jsonb`, `route_km numeric(8,1)` (lungimea path × factor, calculată pe server), `route_source text` ∈ `estimat, osrm`, `depart_at timestamptz`, `arrive_at timestamptz` (> depart_at, max 10 zile), `vehicle_type text` ∈ `autoturism, duba, camion_mic, camion, tir`, `space_note text` (compartiment autorizat), `max_weight_kg numeric(8,1)` (1–5000), `max_volume_l numeric(9,1)` (1–50000), `max_length_cm, max_width_cm, max_height_cm int`, `accepted_categories text[]` (subset din categorii), `max_detour_km int` ∈ `0,5,10,20,50`, `pickup_at_address bool`, `delivery_at_address bool`, `meet_at_parking bool`, `min_price_eur numeric(8,2)` (≥ 0), `recurrence text` ∈ `none, weekly`, `recurrence_until date null`, `favorite bool default false`, `status text` ∈ `activ, plin, finalizat, anulat, ascuns` (implicit `activ`), `hidden_reason text`, `created_at`, `updated_at`.
RLS: select propriu + admin. Public prin view-ul `extra_routes_public`.

### `extra_parcels` (colete publicate de clienți)
`id uuid pk`, `code text unique` (ex. `CX-7K3P-9Q2M`, alfabet fără 0/O/1/I), `sender_user uuid`, `company_id uuid null`, `from_city, from_country, to_city, to_country`, `from_lat, from_lon, to_lat, to_lon` (nivel de localitate – publice), `available_from date`, `deliver_by date` (≥ available_from), `category text` ∈ `documente, haine, bagaje, colete_personale, cadouri, piese_auto, biciclete, electronice, scule, obiecte_mici, altele_permise`, `description text` (20–1000; conținutul exact), `weight_kg numeric(7,2)` (0,05–1000), `length_cm, width_cm, height_cm int` (1–400), `declared_value_eur numeric(10,2)` (0–20000), `fragile bool`, `budget_eur numeric(8,2)` (1–5000), `pickup_mode text` ∈ `adresa, parcare`, `delivery_mode text` ∈ `adresa, parcare`, `meeting_flexible bool`, `content_declared bool` (trebuie `true`: declarație că nu e conținut interzis/necunoscut), `status text` ∈ `publicat, oferta_primita, rezervat, livrat, anulat, ascuns` (implicit `publicat`), `hidden_reason`, `created_at`, `updated_at`.
RLS: select propriu + admin + șoferul comenzii active. Public prin `extra_parcels_public`.

### `extra_parcel_private` (date personale – GDPR)
`parcel_id pk → extra_parcels on delete cascade`, `pickup_address text`, `delivery_address text`, `recipient_name text`, `recipient_phone text`, `photos text[]` (căi în Storage, faza 2).
RLS select: expeditorul; șoferul **doar după ce există comandă confirmată** pe colet; admin. Scriere doar prin RPC.

### `extra_offers` (negociere)
`id uuid pk`, `parcel_id`, `route_id null`, `driver_user`, `sender_user` (copiat din colet), `direction text` ∈ `sofer_oferta` (șoferul oferă pentru colet) / `client_cerere` (clientul cere transport pe un traseu), `price_eur numeric(8,2)`, `counter_price_eur numeric(8,2) null`, `countered_by text null` ∈ `sofer, client`, `message text null` (≤ 500), `status text` ∈ `activa, contraoferta, acceptata, refuzata, retrasa, expirata`, `created_at`, `updated_at`. Unic: o ofertă deschisă (`activa`/`contraoferta`) per `(parcel_id, driver_user)`.
RLS select: cele două părți + admin.

### `extra_orders` (comenzi de transport)
`id uuid pk`, `ref text unique` (`CXO-2026-000001`), `parcel_id unique` (previne rezervarea dublă), `offer_id unique`, `route_id null`, `driver_user`, `sender_user`, `company_id` (al șoferului, null), `price_eur`, `commission_pct`, `commission_eur`, `net_eur` (= price − commission), `pickup_km numeric`, `drop_km numeric` (poziția pe traseu, calculată pe server), `weight_kg`, `volume_l` (copiate din colet), `status text` ∈ `rezervat, confirmat, asteapta_preluarea, preluat, in_tranzit, aproape_destinatie, asteapta_predarea, livrat, anulat, incident`, `confirmed_by_sender bool`, `confirmed_by_driver bool`, `terms_version text`, `terms_snapshot jsonb` (condițiile acceptate: preț, comision, moduri de predare, date, categorie, descriere, politica de anulare), `pickup_confirmed_at`, `pickup_weight_kg`, `pickup_content_ok bool`, `delivered_at`, `cancelled_at`, `cancelled_by text`, `cancel_reason text`, `payment_status text default 'neintegrat'` (faza 2), `created_at`, `updated_at`.
RLS select: cele două părți + admin.

### `extra_order_secrets`
`order_id pk`, `pickup_pin text` (6 cifre), `delivery_pin text` (6 cifre), `tracking_token text unique` (32 hex), `pin_attempts int default 0`.
RLS select: **doar expeditorul** (îi dă șoferului PIN-ul de preluare și destinatarului linkul de urmărire cu PIN-ul de livrare) + admin. Șoferul nu vede niciodată PIN-urile.

### `extra_order_events` (imuabil, `private.forbid_change`)
`id bigint`, `order_id`, `at`, `actor_user`, `actor_role` ∈ `sofer, client, admin, sistem, destinatar`, `event`, `from_status`, `to_status`, `details jsonb`.

### `extra_messages` (mesagerie internă)
`id bigint`, `parcel_id`, `driver_user` (cheia firului: colet + șofer), `author_user`, `body` (1–2000, `assert_clean`), `created_at`, `read_at`. Imuabil la update (cu excepția `read_at` – prin RPC). RLS select: expeditorul coletului, `driver_user`, admin.

### `extra_ratings`
`id`, `order_id`, `rater_user`, `ratee_user`, `ratee_role` ∈ `sofer, client`, `stars int 1–5`, `criteria jsonb` (șofer: `punctualitate, comunicare, stare_colet, respectare_pret`; client: `descriere_corecta, respectare_intalnire, comunicare, plata`; fiecare 1–5), `comment text ≤ 1000`, `disputed bool`, `dispute_reason`, `dispute_status` ∈ `null, deschisa, mentinuta, ascunsa`, `hidden bool`, `flagged_abuse bool`, `created_at`. Unic `(order_id, rater_user)`. Doar după `livrat`.
RLS select: autor, evaluat, admin. Agregatele publice doar prin `extra_user_rating(uuid)` (fără `hidden`).

### `extra_incidents`
`id`, `order_id`, `reporter_user`, `kind` ∈ `colet_deteriorat, colet_pierdut, colet_nelivrat, intarziere, neprezentare_client, neprezentare_sofer, continut_diferit, greutate_dimensiuni_incorecte, neplata, bani_suplimentari, suspiciune_frauda`, `description` (20–4000), `status` ∈ `deschis, raspuns_primit, in_analiza, rezolvat, respins`, `response text`, `responded_at`, `decision_note`, `decided_by`, `decided_at`, `created_at`. RLS select: părțile comenzii + admin. **Nicio vină automată**: deschiderea doar trece comanda în `incident` și anunță administratorii; decizia e a unui admin.

### Setări (`private.app_settings`)
`cargoextra_enabled` (false), `cargoextra_require_verified_driver` (true), `cargoextra_commission_pct` (10), `cargoextra_commission_pct_firma` (10), `cargoextra_commission_min_eur` (1), `cargoextra_promo_zero_until` (null), `cargoextra_tariffs` (jsonb – benzile de tarif, vezi §5), `cargoextra_cancel_free_hours` (24).

Audit: trigger `private.audit()` pe `extra_profiles, extra_routes, extra_parcels, extra_offers, extra_orders, extra_ratings, extra_incidents`.

## 3. RPC (toate `SECURITY DEFINER`, `search_path` explicit, verifică `auth.uid()`; `private.rate_limit` pe scrieri)

Gardă comună `private.extra_guard()`: utilizator autentificat; `cargoextra_enabled` sau admin; profil CargoExtra existent.

| RPC | Cine | Efect |
|---|---|---|
| `extra_config() → jsonb` | anon + auth | `{enabled, commission_pct, commission_pct_firma, commission_min_eur, promo_zero_until, tariffs, require_verified_driver, cancel_free_hours}` |
| `extra_upsert_profile(p_role text, p_display_name text) → extra_profiles` | auth | creează/actualizează profilul; `company_id` = firma utilizatorului dacă rolul e de firmă |
| `extra_request_verification(p_note text) → extra_profiles` | auth | `verification = in_verificare`, anunță adminii |
| `extra_publish_route(p jsonb) → extra_routes` | șofer (rol `sofer_*`/`firma_transport`) | validează toate câmpurile, recalculează `route_km` din `path`, rate limit 20/zi; `sofer_angajat` necesită `employer_authorized`; după inserare **notifică șoferul** cu numărul de colete compatibile (vezi `private.extra_route_candidates`) |
| `extra_update_route_status(p_route uuid, p_status text)` | proprietar | `activ ↔ plin`, `finalizat`, `anulat` (nu se poate anula cu comenzi active; le anulează întâi) |
| `extra_set_route_favorite(p_route uuid, p_on bool)` | proprietar | |
| `extra_republish_route(p_route uuid, p_depart timestamptz, p_arrive timestamptz) → extra_routes` | proprietar | copie a traseului (favorit/recurent) cu date noi |
| `extra_publish_parcel(p jsonb) → extra_parcels` | orice profil | validează; respinge `content_declared ≠ true`; respinge descrieri cu termeni interziși (`private.extra_forbidden(text)`: droguri, arme, muniție, exploziv, artificii, benzină, gaz, acid, bani cash, țigări de contrabandă, „conținut necunoscut” etc.); salvează datele private în `extra_parcel_private`; generează `code`; rate limit 20/zi; **notifică șoferii** cu trasee active compatibile (dedupe `extra-match:<route>:<parcel>`) |
| `extra_cancel_parcel(p_parcel uuid)` | expeditor | doar fără comandă activă; ofertele deschise devin `expirata` |
| `extra_make_offer(p_parcel uuid, p_route uuid, p_price numeric, p_message text) → extra_offers` | șofer | `direction = sofer_oferta`; traseul trebuie să fie al lui și activ; nu pe coletul propriu; colet `publicat/oferta_primita`; preț 1–5000; colet → `oferta_primita`; notifică expeditorul |
| `extra_request_transport(p_route uuid, p_parcel uuid, p_price numeric, p_message text) → extra_offers` | expeditor | `direction = client_cerere`; prețul ≥ `min_price_eur` al traseului; categoria acceptată; notifică șoferul |
| `extra_counter_offer(p_offer uuid, p_price numeric) → extra_offers` | partea care NU a făcut ultima propunere | `status = contraoferta`, `counter_price_eur`, `countered_by` |
| `extra_decline_offer(p_offer uuid)` / `extra_withdraw_offer(p_offer uuid)` | destinatarul ultimei propuneri / autorul ei | |
| `extra_accept_offer(p_offer uuid) → extra_orders` | partea care NU a făcut ultima propunere | **atomic**: `FOR UPDATE` pe ofertă, colet și traseu; preț final = contraoferta dacă există; verifică profil șofer verificat (setare), categorie, greutate/volum/dimensiuni, ordinea pe traseu (`pickup_km < drop_km`), abaterea ≤ `max_detour_km` (cu toleranță 2 km), **capacitatea pe segmente** (suma comenzilor active care se suprapun + coletul ≤ max pe orice punct), unicitatea comenzii per colet; calculează comisionul (procent din setări, minim, promoție 0); creează comanda (`rezervat`, `confirmed_by_<acceptant> = true`), secretele (PIN-uri, token), `terms_snapshot`; celelalte oferte pe colet → `expirata`; colet → `rezervat`; eveniment + notificări |
| `extra_confirm_order(p_order uuid) → extra_orders` | cealaltă parte | când ambele confirmă: `confirmat` |
| `extra_advance_order(p_order uuid, p_status text) → extra_orders` | șofer | doar tranzițiile permise: `confirmat→asteapta_preluarea`, `preluat→in_tranzit`, `in_tranzit→aproape_destinatie`, `aproape_destinatie→asteapta_predarea`, `in_tranzit→asteapta_predarea` |
| `extra_confirm_pickup(p_order uuid, p_pin text, p_weight_kg numeric, p_content_ok bool) → extra_orders` | șofer | din `confirmat/asteapta_preluarea`; PIN corect (max 5 încercări greșite, apoi blocat + admin); `p_content_ok = false` → refuz: comanda se anulează (`cancelled_by = 'sofer'`, motiv „conținut neconform”), fără penalizare; altfel `preluat` |
| `extra_confirm_delivery(p_order uuid, p_pin text) → extra_orders` | șofer | din `preluat/in_tranzit/aproape_destinatie/asteapta_predarea`; PIN de livrare corect → `livrat`, colet `livrat`, `delivered_at` |
| `extra_cancel_order(p_order uuid, p_reason text) → extra_orders` | oricare parte | doar înainte de `preluat`; motiv obligatoriu (≥ 5 car.); notifică cealaltă parte; colet înapoi la `publicat` |
| `extra_track(p_token text) → jsonb` | **anon** + auth | pentru destinatar: `{code, status, from_city, to_city, deliver_by, delivery_pin, events:[{at,to_status}]}`; fără nume, telefoane, poziții; rate limit pe IP indisponibil → limită pe token (nu dezvăluie dacă tokenul există decât la potrivire exactă) |
| `extra_send_message(p_parcel uuid, p_driver uuid, p_body text) → extra_messages` | expeditor sau șofer | rate limit 60/oră; notifică cealaltă parte (dedupe pe oră) |
| `extra_mark_thread_read(p_parcel uuid, p_driver uuid)` | participant | |
| `extra_rate(p_order uuid, p_stars int, p_criteria jsonb, p_comment text) → extra_ratings` | părțile, după `livrat` | ≥ 3 note de 1 stea date în 24 h → `flagged_abuse` |
| `extra_dispute_rating(p_rating uuid, p_reason text)` | evaluatul | `dispute_status = deschisa`, anunță adminii |
| `extra_user_rating(p_user uuid) → jsonb` | anon + auth | `{avg, count, delivered}` fără recenziile ascunse |
| `extra_report_incident(p_order uuid, p_kind text, p_description text) → extra_incidents` | părțile | comanda → `incident`; anunță cealaltă parte și adminii |
| `extra_respond_incident(p_incident uuid, p_response text)` | cealaltă parte | `raspuns_primit` |
| `extra_my_activity() → jsonb` | auth | `{profile, routes, parcels, offers, orders, secrets (doar ale mele ca expeditor), threads}` |
| `admin_extra_settings(p jsonb) → jsonb` | admin | actualizează cheile `cargoextra_*` permise |
| `admin_extra_stats() → jsonb` | admin | șoferi activi, clienți activi, colete publicate/transportate, trasee active, comenzi pe status, valoare totală, comisioane, incidente deschise, profile în verificare, top rute (from→to, nr. colete), rata de conversie (comenzi livrate / colete publicate) |
| `admin_extra_queue() → jsonb` | admin | profile `in_verificare`, incidente deschise, recenzii contestate/marcate, anunțuri recente pentru moderare |
| `admin_extra_verify_profile(p_user uuid, p_status text, p_employer_authorized bool, p_note text)` | admin | |
| `admin_extra_moderate(p_kind text, p_id uuid, p_hide bool, p_reason text)` | admin | ascunde/re-afișează traseu sau colet |
| `admin_extra_decide_incident(p_incident uuid, p_status text, p_note text)` | admin | `rezolvat/respins/in_analiza`; comanda revine la statusul anterior dacă e cazul |
| `admin_extra_resolve_rating(p_rating uuid, p_hide bool, p_note text)` | admin | |

**Adăugări și abateri față de contractul inițial (implementate în migrație):**
- `extra_thread(p_parcel uuid, p_driver uuid) → jsonb` – lista mesajelor firului (`[{id, author_user, mine, body, created_at, read_at}]`), doar participanți/admin.
- `extra_parcel_detail(p_parcel uuid) → jsonb` – `{role: admin|sender|driver|viewer, parcel, sender_name, ...}`; expeditor/admin: `offers, private, order, secrets`; șofer: `my_offers, order, private` (private doar după confirmarea comenzii); terți: doar coletul (dacă e `publicat/oferta_primita`).
- `extra_my_activity()` întoarce în plus `incidents` și `ratings` (fără `flagged_abuse`); fiecare ofertă/comandă are `my_role`, `parcel` (cod, orașe, date, status), `route`, `counterparty_name`; comenzile șoferului confirmate au `private`.
- `extra_orders.parcel_id`: unicitate **parțială** (`where status <> 'anulat'`), altfel un colet anulat nu ar mai putea fi rezervat din nou; `extra_orders.pin_error text` (nou).
- PIN greșit la `extra_confirm_pickup` / `extra_confirm_delivery` NU aruncă excepție (ar anula contorul `pin_attempts`): întoarce comanda neschimbată cu `pin_error` setat; după 5 greșeli → 42501 + notificare admini.
- `extra_ratings.admin_note text` (nou); `extra_parcels_public` are în plus `status, created_at`; `extra_routes_public` are în plus `max_weight_kg, max_volume_l`.

**Corecții (migrația `20261214100000_cargoextra_fixes.sql`):**
- `cargoextra_tariffs` are formatul clientului: `{"documente":[5,10],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":60,"peste_30kg_pe_kg":1.5,"maxim":250}`; `admin_extra_settings` validează formatul (toate cheile, benzi `[min,max]`, scalari ≥ 0) și `promo_zero_until` ca dată calendaristică reală.
- `extra_report_incident` acceptă și comenzi `livrat` (doar `colet_deteriorat, colet_pierdut, continut_diferit, greutate_dimensiuni_incorecte, neplata, bani_suplimentari, suspiciune_frauda`) fără a schimba statusul comenzii. `extra_confirm_delivery` acceptă și `incident` dacă coletul a fost preluat (incidentul rămâne deschis).
- Contorul `pin_attempts` se resetează după preluarea reușită; `admin_extra_reset_pin(p_order uuid)` (doar admin) îl resetează manual și șterge `pin_error`.
- `extra_parcel_detail`: ofertele au `driver_verified`; non-participanții primesc doar coloane publice ale coletului. `admin_extra_queue` include trasee/colete `ascuns`.
- `extra_track`: fără evenimente duplicate sau `incident`; întoarce `null` la peste 30 de zile după livrare/anulare.
- `extra_routes_public`: `driver_user`, `driver_name`, `space_note` sunt `null` pentru anon; câmpuri noi `rating_avg`, `rating_count`. `extra_parcels_public.sender_user` e `null` pentru anon. `extra_ratings` nu mai are acces direct (doar `extra_my_activity` și `extra_user_rating`).
- `extra_upsert_profile`: `display_name` fără cifre, `@`, `http`, `www`; schimbarea numelui unui profil verificat îl readuce la `neverificat`. `extra_make_offer` cere profil verificat când `cargoextra_require_verified_driver` e activ.
- `waypoints` se reconstruiesc pe server (`name`, `country` de 2 litere majuscule, `lat`, `lon`; chei lipsă = eroare). Coordonatele coletului se rotunjesc la 2 zecimale.
- GDPR: ștergerea contului nu e blocată; referințele către utilizator devin `null` (`ON DELETE SET NULL`), adresele/destinatarul expeditorului șters se șterg, iar actorul din `extra_order_events` se anonimizează. Retenție: `private.extra_purge_private()` (pg_cron zilnic) șterge adresele și destinatarul coletelor `livrat/anulat/ascuns` mai vechi de 90 de zile.

**Profil public și repostare (migrația `20261215090000_cargoextra_public_profile.sql`, teste `19_cargoextra_public_profile.sql`):**
- `extra_profiles.languages text[]` (implicit `{}`, max. 8 coduri ISO din: ro, en, de, it, es, fr, hu, pl, bg, uk, ru, pt, nl, tr, el, cs, sk, sr, hr, sv, da, no, fi; verificat prin `private.extra_langs_ok`).
- `extra_set_languages(p_langs text[]) → extra_profiles` (auth, profil propriu): deduplică, litere mici, validează.
- `extra_public_profile(p_user uuid) → jsonb` (doar auth, modul activ sau admin; anon → 42501; `null` fără profil): `{user_id, display_name, role, kind, member_since, verified, languages, code, rating_avg, rating_count, delivered_as_driver, active_routes}`; fără email, telefon, CUI, note de verificare.
- `extra_repost_parcel(p_parcel uuid, p_available_from date, p_deliver_by date) → extra_parcels` (expeditor; colet `publicat/oferta_primita`; `p_available_from ≥ azi`, `p_deliver_by ≤ azi + 120`; ofertele rămân; rate limit 30/zi).
- `extra_send_message`: expeditorul poate porni un fir nou cu un șofer care are cel puțin un traseu `activ`, cât timp coletul e `publicat/oferta_primita`.

### View-uri publice (fără date personale; `grant select` anon + authenticated)
- `extra_routes_public`: traseele `activ` cu `depart_at > now() - 1 day`: id, orașe/țări, waypoints, path, route_km, route_source, depart_at, arrive_at, vehicle_type, capacitatea **rămasă** pe cel mai încărcat segment (`free_weight_kg`, `free_volume_l`), dimensiuni max, categorii, max_detour_km, opțiuni de predare, min_price_eur, recurrence, `driver_user` (uuid, pentru rating), `driver_name` (display_name), `driver_verified`.
- `extra_parcels_public`: coletele `publicat/oferta_primita`: id, code, orașe/țări + coordonate de localitate, date, categorie, `description` (doar pentru `authenticated`, altfel null), greutate, dimensiuni, volum (l), fragil, buget, moduri de predare, meeting_flexible, `declared_value_eur` (doar authenticated), `sender_user`, nr. oferte deschise.

## 4. Matching (logică pură, `src/data/extra/matching.js`)

Pentru un traseu (polilinie + km cumulați) și un colet:
1. Proiecția punctului de preluare și a celui de livrare pe polilinie → `pickupKm`, `dropKm`, distanța perpendiculară `dP`, `dD` (km, aproximare echirectangulară locală).
2. Ordine: `pickupKm < dropKm` (altfel incompatibil – ex. colet în sens opus).
3. Abatere: `extraPickupKm = adresa ? 2·dP·1,22 : (parcare + flexibil ? 0 : 2·dP·1,22)`, analog livrarea. Incompatibil dacă `max(dP, dD) > max_detour_km + 2`.
4. Timp suplimentar: `abatere / 60 km/h + 15 min / oprire`.
5. Program: ora estimată la preluare (interpolare liniară `depart_at → arrive_at` pe km) ≥ `available_from` − 12 h și ora la livrare ≤ `deliver_by` 23:59.
6. Capacitate pe segmente: `[pickupKm, dropKm]` + comenzile deja rezervate; maximul încărcării pe orice punct ≤ capacitate (greutate și volum); dimensiunile ≤ max.
7. Venit = buget (sau tarif recomandat), comision conform setărilor, net = venit − comision; cost suplimentar = abatere × cost/km pe tip de vehicul (autoturism 0,25; dubă 0,35; camion mic 0,45; camion 0,6; TIR 0,8 €/km) + 3 € / oprire în afara traseului; profit = net − cost.
8. Scor 0–100: abatere 35, profitabilitate 30, program 15, capacitate 10, potrivire categorie/predare 10. Incompatibil → 0 + motivele.
9. Combinația optimă: maximizează Σ profit − 0,1·Σ abatere cu constrângerea de capacitate pe segmente; exact (branch & bound) până la 18 candidați, greedy peste.

Serverul (`private.extra_project(path, lat, lon)`) refolosește aceeași formulă pentru verificarea autoritară.

**Rutare reală**: `src/data/extra/routing.js` cere geometria de la OSRM (`VITE_OSRM_URL`) și o reduce la ≤ 600 de puncte; fără server configurat folosește linia între localitățile intermediare (marcat „estimat”). Distanțele pe drum sunt aproximate prin factorul 1,22 când nu există geometrie reală.

## 5. Calculator de tarif (`src/data/extra/pricing.js`)

Benzi orientative (configurabile de admin în `cargoextra_tariffs`):
documente 5–10 €, ≤ 5 kg 10–20 €, 5–15 kg 20–35 €, 15–30 kg 35–60 €, biciclete 40–70 €, bagaje mari 30–50 €, > 30 kg: 60 € + 1,5 €/kg peste 30 (max. 250 €).
Greutatea taxabilă = max(greutate reală, volumetrică L·l·h/5000). Multiplicatori: distanță (< 300 km ×0,6; < 800 ×0,8; < 1500 ×1; < 2500 ×1,2; altfel ×1,4), abatere +0,5 €/km, fragil +15 %, valoare declarată +1 % din ce depășește 200 € (manipulare, nu asigurare), urgență (termen ≤ 3 zile) +20 %, predare la adresă +5 € la fiecare capăt.
Rezultat: interval min–max, recomandat (mijloc), comision platformă, net transportator. Negocierea e liberă.

## 6. Statusuri

Colet: `publicat → oferta_primita → rezervat → livrat` (sau `anulat`/`ascuns`).
Comandă: `rezervat → confirmat → asteapta_preluarea → preluat → in_tranzit → aproape_destinatie → asteapta_predarea → livrat`; `anulat` doar înainte de `preluat`; `incident` din orice status activ.

## 7. Siguranță și conformitate (implementat în MVP)

- Declarație obligatorie a conținutului + listă de categorii permise + filtru de termeni interziși (server).
- Șoferul poate refuza la preluare coletele neconforme (anulare fără penalizare).
- PIN la preluare și la livrare; șoferul nu vede PIN-urile; încercările greșite sunt limitate.
- Datele personale (adrese, destinatar) sunt vizibile șoferului doar după confirmarea comenzii.
- Poziția șoferului nu se publică; nu există tracking GPS în MVP.
- UI: niciun pas nu cere interacțiune în timpul condusului (mesaj explicit pe ecranele șoferului).

## 8. Faze

**Faza 1 (MVP – în acest modul):** profile/roluri, publicare trasee (+ recurente, favorite, republicare), publicare colete, matching geografic + combinație optimă, oferte/contraoferte/acceptare atomică cu rezervarea capacității pe segmente, mesagerie, comenzi cu PIN, link de urmărire pentru destinatar, rating separat + contestare, incidente de bază, administrare (setări, statistici, verificare, moderare), pagină SEO, calculator de tarif, simulator de venit.

**Faza 2:** plăți prin furnizor autorizat (marketplace / split payments), tracking GPS opțional (doar pe comanda activă, cu acord), notificări push/e-mail configurabile, conturi de firme transportatoare cu șoferi și vehicule + procent șofer, integrarea incidentelor CargoExtra în Centrul de incidente, fotografii colet (Storage), cod QR, coduri promoționale, abonamente.

**Faza 3:** asistent AI, marketing automat (Meta, buget max. 5 lei/zi, 150 lei/lună, cu aprobare admin), i18n (ro, en, de, it, fr, es) și RON/EUR, aplicații mobile, asigurări prin parteneri, rețea de puncte de predare.

## 9. Necesită validare juridică înainte de activarea comercială

- Modelul de comandă/contract de transport (persoană fizică ↔ șofer; firmă ↔ firmă) – `terms_snapshot` folosește un text provizoriu marcat „model provizoriu, nevalidat juridic”.
- Transportul de colete de către șoferi angajați (acordul angajatorului, licență, asigurarea CMR nu acoperă de regulă coletele terților).
- Statutul fiscal al veniturilor șoferilor persoane fizice; facturarea comisionului.
- Cabotaj, vamă (colete în afara UE), protecția consumatorilor (dreptul de retragere), GDPR (DPIA pentru datele destinatarului).
- Furnizorul de plăți (nu se păstrează fonduri ale clienților de către CargoBursa).

## Rutare pe drumuri reale (Edge Function `extra-route`)
- La publicarea unui traseu, clientul cere traseul real prin Edge Function `extra-route` (OpenRouteService Directions; `driving-hgv` pentru camion/TIR, altfel `driving-car`). Potrivirea coletelor se face apoi pe drumul real, nu pe linia dreaptă dintre localități.
- Cheia stă doar pe server, în secretul `ORS_API_KEY` (Supabase → Edge Functions → Secrets). Fără cheie, funcția răspunde 503 și clientul folosește estimarea (linie între localități × 1,22).
- Acces: doar utilizatori autentificați; limită 30 de trasee/oră per utilizator (în memoria instanței) + cota contului ORS (plan gratuit ~2000 cereri/zi). În baza de date traseul pe drum are `route_source = 'osrm'` (valoare istorică pentru „traseu pe drum”).
- Instalare: `supabase functions deploy extra-route` (proiect dev deja instalat), apoi `supabase secrets set ORS_API_KEY=...`.
