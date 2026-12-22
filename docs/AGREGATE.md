# CargoBursa Agregate (`/agregate`)

Modul separat pentru comerțul și transportul agregatelor. Folosește conturile și firmele existente, dar are aplicație, tabele și funcții proprii. **Nu este legat din meniul platformei** (un test unitar verifică asta).

## Unde este ce
| Zonă | Fișiere |
|---|---|
| Intrare și ecrane | `agregate/index.html`, `src/agregate/main.jsx`, `App.jsx`, `components/` |
| Acces la date | `src/agregate/api.js` (doar RPC `agg_*` + stocare) |
| Logică pură | `logic.js`, `geo.js`, `materials.js`, `seo.js` (teste: `tests/unit/agregate.test.js`) |
| Bază de date | `supabase/migrations/20261222200000_agregate_schema.sql`, `…201000_agregate_rpc.sql` (teste: `supabase/tests/sql/19_agregate.sql`) |
| Ilustrații | `public/agregate/mat/*.webp`, generate de `scripts/make-agregate-images.py`; se pot înlocui cu fotografii (640×420) |

Rute: ecranele aplicației sunt în hash (`/agregate/#/cereri`), paginile locale au adrese proprii (`/agregate/nisip/cluj/`).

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
1. Aplică cele două migrații, în ordine, pe proiectul de dezvoltare, apoi pe producție. Doar adaugă obiecte; singurul element legat de un tabel existent este triggerul de pe `auth.users`.
2. Publică codul. Build-ul scrie `dist/agregate/**/index.html` și `dist/agregate/sitemap.xml`.
3. Administrare: `/agregate/#/admin`, pentru conturile cu `profiles.is_admin`.

## Limitări cunoscute
- Distanțele sunt în linie dreaptă, nu pe șosea.
- Mesajele se reîmprospătează la 8 secunde, notificările la 45 de secunde (fără Realtime). Nu există notificări push.
- Emailurile folosesc coada platformei (`email_outbox`) și pleacă doar dacă furnizorul de email este configurat.
- Emailul de confirmare la cont nou duce pe prima pagină CargoBursa, nu pe `/agregate`.
- Exportul GDPR existent (`my_data_export`) nu include încă datele din Agregate.
- Abonamentul se activează manual de administrator.
