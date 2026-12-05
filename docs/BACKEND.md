# Backend real (Supabase) – cum se activează

Acum aplicația e statică: totul stă în `localStorage`, iar feed-ul Facebook vine din `public/data/facebook-posts.json`. Toate accesările de date trec prin `src/data/api.js`, deci trecerea pe Supabase înseamnă rescrierea doar a acelui fișier.

## Ce e gata
- `supabase/schema.sql`: tipuri, tabele, view-uri, funcții RPC și politici RLS. Fișierul poate fi rulat de mai multe ori.
  - **Tabele:** `companies`, `profiles` (legat de `auth.users`), `loads`, `trucks`, `bids`, `bookings`, `load_status_events`, `ratings`, `messages`.
  - **View-uri publice cu agregate:** `companies_public` (rating, curse), `loads_with_bid_stats` (nr. oferte, cea mai mică ofertă), `lane_rates` (€/km mediu pe rută).
  - **Funcții atomice** (`security definer`, cu blocare pe rând, deci nu pot exista două atribuiri):
    - `register_company`, `place_bid`, `withdraw_bid`, `counter_bid`, `decline_bid`;
    - `accept_bid`, `accept_counter`, `book_now`, `set_load_status`.
  - **Reguli RLS:**
    - Oricine vede încărcările și camioanele.
    - Ofertele le văd doar expeditorul încărcării și transportatorul care a ofertat.
    - Rezervările le văd doar cele două părți.
    - Statusul și atribuirea se schimbă doar prin funcțiile RPC.
    - Câmpurile `*_verified` le poate seta doar adminul sau `service_role`.
    - Un utilizator nu se poate muta în altă firmă.
    - Ratingul se poate da doar după livrare, o singură dată, și doar celeilalte părți.
- Testat pe PostgreSQL 17 local, cu o imitație minimă a Supabase (`supabase/tests/supabase-stub.sql` + `supabase/tests/flow.sql`):
  - Flux complet: ofertă, contraofertă, acceptare, în tranzit, livrat, rating.
  - Încercări blocate: a doua atribuire, acceptare de către transportator, modificarea directă a statusului, setarea verificărilor, rating fals, citirea ofertelor ca anonim.

## Ce trebuie de la Calin
1. **Un proiect Supabase** (planul gratuit e suficient), creat de tine pe supabase.com. Alege regiunea Frankfurt (eu-central-1) pentru GDPR.
2. **Din Project Settings → API**, trimite-mi:
   - `Project URL` și cheia `anon` (publice; ajung în frontend, protejate de RLS);
   - cheia `service_role` (**secretă**), doar dacă vrei ca importul Facebook să scrie direct în baza de date. Ea merge doar în variabila de mediu a colectorului de pe box, niciodată în frontend sau în repo.
3. **Rulează `supabase/schema.sql`** în SQL Editor (sau dă-mi acces și îl rulez eu).
4. **Authentication → Providers**: activează Email (magic link sau parolă). La Site URL / Redirect URLs pune `https://calin555.github.io/bursa-transport/`.
5. **Decizii de business:**
   - Cine verifică CUI, licența ARR și asigurarea CMR: manual, de un admin (`profiles.is_admin`), sau automat prin API-ul public ANAF pentru CUI.
   - Ce se întâmplă dacă cineva renunță după o acceptare: penalizare sau rating.
   - Politica de confidențialitate / GDPR, pentru telefoane și pentru datele preluate din Facebook.

## Ce fac eu după ce am cheile
- Adaug `@supabase/supabase-js` și variabilele `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (ca secrete în GitHub Actions, transmise la build).
- Rescriu `src/data/api.js` după maparea de mai jos. Componentele rămân aceleași.
- Adaug ecranele de autentificare și „Înregistrează firma” (`register_company`). Rolul nu mai e un comutator, ci tipul firmei (`shipper` / `carrier` / `both`).
- Import Facebook: `scripts/import-facebook.mjs` continuă să scrie `public/data/facebook-posts.json` (formatul nu se schimbă). Opțional, poate face și upsert în `loads`, cu cheia `service_role`:
  - `source='facebook'`, `bid_mode='contact'`, `shipper_company_id = null`;
  - `on conflict (source_url)`;
  - încărcările expirate se șterg tot după 7 zile.

## Mapare `api.js` → Supabase
| api.js | Supabase |
|---|---|
| `getSession`, `setRole` | `supabase.auth.getSession()` + `profiles` / `companies.type` |
| `listCompanies`, `getCompany` | `from('companies_public').select()` |
| `listRatings` | `from('ratings').select().eq('company_id', id)` |
| `fetchFacebookFeed` | rămâne (JSON static) sau `from('loads').eq('source','facebook')` |
| `listListings('load')` | `from('loads_with_bid_stats').select()` + oferta mea din `bids` |
| `listListings('truck')` | `from('trucks').select()` |
| `createListing(s)`, `updateListing`, `deleteListing` | `insert` / `update` / `delete` pe `loads` / `trucks` (RLS: doar firma proprie; editare doar fără oferte) |
| `listBids`, `listMyBids` | `from('bids').select()` (RLS filtrează) |
| `placeBid` | `rpc('place_bid', { p_load, p_price, p_note })` |
| `withdrawBid` / `counterBid` / `declineBid` | `rpc('withdraw_bid')` / `rpc('counter_bid')` / `rpc('decline_bid')` |
| `acceptBid` / `acceptCounter` / `bookNow` | `rpc('accept_bid')` / `rpc('accept_counter')` / `rpc('book_now')` |
| `setLoadStatus` | `rpc('set_load_status', { p_load, p_status })` |
| `rateCounterparty`, `myRatingFor` | `insert` / `select` pe `ratings` |
| `listMessages`, `sendMessage` | `messages` (+ Realtime pentru actualizări live) |
| `laneInsights` | `from('lane_rates')` + fallback local din `market.js` |
| `resetDemo` | dispare (sau un script de seed separat) |

## Ce am verificat pe box (fără conturi noi)
- **Lipsesc:** Supabase CLI, Docker și orice cheie Supabase.
- **Există:** `gh` (autentificat ca calin555) și PostgreSQL 17, pe care am testat schema.
- Nu am creat niciun cont.
