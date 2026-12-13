# Centrul de incidente

Modul pentru incidente de **plată** și de **transport** legate de comenzile din platformă (curse atribuite = `bookings`).

- **Baza de date:** migrația `supabase/migrations/20261213200000_incident_center.sql`.
- **Teste SQL:** `supabase/tests/sql/16_incident_center.sql` (79 de verificări).
- **Logică pură:** `src/data/incidents.js`, testată în `tests/unit/incidents.test.js` și `tests/unit/incidents-ui.test.jsx`.
- **Interfață:**
  - `src/components/IncidentsPage.jsx`: ruta `#/incidente`, plus tabul *Administrare → Incidente*;
  - `src/components/TrustCard.jsx`: cardul din profilul firmei;
  - butonul „Raportează incident” din `LoadDetail.jsx`.

## Flux

| Pas | Cine | Ce se întâmplă |
|---|---|---|
| 1. Raportare | doar firmele din comandă | Se creează o ciornă privată (`raportat`). Neplata o raportează **doar transportatorul**; la plată, factura, suma și scadența sunt obligatorii. Duplicatele (aceeași comandă + tip, încă deschis) sunt blocate; limită de 10 rapoarte/zi. |
| 2. Dovezi | părțile, administratorul | Fișierele (PDF/JPG/PNG/WebP, max. 10 MB, max. 30 per firmă) ajung în bucket-ul privat `incident-docs`, la `<incident>/<firmă>/…`, cu amprentă SHA-256. Documentele nu pot fi modificate sau șterse. |
| 3. Trimitere | raportorul | Necesită cel puțin un document; la plată, obligatoriu factura. Starea devine `asteapta_raspuns`. Firma reclamată și administratorii sunt notificați (în aplicație și pe email). Termenul de răspuns este de **72 h** implicit și se configurează global sau per incident (24–720 h). |
| 4. Răspuns | firma reclamată | Poate **contesta** (→ `contestat`), **recunoaște** (→ `in_mediere`) sau declara **plătit** (→ `in_verificare`, cu dovada plății obligatorie). Primește reamintire cu 24 h înainte de termen. |
| 5. Termen expirat | job `bursa-incident-deadlines` (la 10 min) | Starea devine `in_verificare`. **Nu se confirmă niciodată automat.** |
| 6. Analiză | asistent automat (reguli) | Calculează zilele de întârziere și suma restantă. Semnalează: sumă diferită de prețul comenzii, scadență înaintea termenului din anunț, factură înainte de livrare, cursă nelivrată, documente lipsă, duplicate (aceeași cursă, factură sau fișier). Propune pași următori. **Nu stabilește vinovăția**; analiza o văd doar administratorii. |
| 7. Decizie | administrator | `confirmat` / `respins` cu motivare obligatorie, comunicată ambelor părți. Un incident nu poate fi confirmat cât timp firma reclamată mai are termen de răspuns. `in_recuperare` este posibil doar după confirmare. |
| 8. Contestarea deciziei | oricare parte | O singură dată, în **7 zile** (configurabil, 3–60). |
| 9. Corectare | oricare parte | Cererea de corectare poate fi trimisă oricând; ajunge la administrator și intră în istoric. |
| 10. Închidere | raportorul sau administratorul | `rezolvat` (încasat / remediat) sau retras (→ `respins`). |

Stări: Raportat, În verificare, Așteaptă răspuns, Contestat, În mediere, Confirmat, Rezolvat, Respins, În recuperare.

## Confidențialitate și permisiuni (RLS)

- Incidentele, documentele, mesajele și istoricul le văd **doar cele două firme și administratorii**. Firma reclamată vede incidentul abia după trimitere.
- Toate scrierile se fac prin RPC (`SECURITY DEFINER`, `search_path` explicit, `auth.uid()`). Rolurile `anon` și `authenticated` nu au drept de scriere directă în tabele.
- Mesajele au destinatari: toți; doar administratorul; sau, de la administrator, doar raportorul ori doar firma reclamată.
- Istoricul (`incident_events`) e imuabil. Evenimentele interne, cum ar fi deciziile despre sancțiuni, nu se afișează părților. Toate modificările intră și în `audit_log`.

## Scorul de încredere (public)

`company_trust(firmă)` poate fi apelat și de vizitatori anonimi. Folosește **doar incidentele confirmate în ultimele 24 de luni**:

```
100 − 20 × incidente de plată confirmate nerezolvate
    − 12 × incidente de transport confirmate nerezolvate
    −  6 × incidente de plată rezolvate după confirmare
    −  3 × incidente de transport rezolvate după confirmare
    − 10 × plăți confirmate restante de peste 60 de zile        (minimum 0)
```

- Nivelurile sunt: Bun (≥ 80), Atenție (≥ 60) și Risc ridicat.
- Sub 3 curse livrate și fără incidente, scorul nu se calculează: se afișează „Istoric insuficient”, fără o valoare inventată.
- Scorul nu publică sume, facturi, documente, descrieri sau numele partenerilor. Întârzierea medie apare doar pe intervale.

## Sancțiuni proporționale

| Situație (incidente confirmate nerezolvate, ultimele 12 luni) | Ce face sistemul |
|---|---|
| orice confirmare | **avertisment** automat (doar informativ) |
| ≥ 2 incidente sau ≥ 5 000 € restanți | **propune** restricție: publicare de încărcări (plată) / licitare (transport) |
| ≥ 3 incidente sau ≥ 20 000 € restanți | **propune** suspendarea contului |

- Restricțiile și suspendarea **se aplică doar după aprobarea unui administrator**, cu motivare.
- Restricțiile se ridică automat când nu mai există incidente confirmate nerezolvate. Suspendarea se ridică doar manual.

## Notificare de plată și dosar

- **Notificare de plată:** o pagină tipăribilă pe care raportorul o salvează ca PDF din browser, cu diacritice corecte. Este disponibilă doar pentru incidentele de plată. Fiecare generare intră în istoric.
- **Export dosar (ZIP):** conține `dosar.txt` (rezumat), `incident.json` și documentele. Arhiva e construită în browser, fără servicii externe. Exportul intră în istoric.

## ⚠️ De validat juridic înainte de lansare

1. **Textul notificării de plată** (punere în întârziere): formularea, termenul de plată (5 zile), mențiunea despre penalități (Legea 72/2013) și modul de comunicare (email simplu, recomandat sau executor).
2. **Scorul public și marcarea firmelor**:
   - riscul de defăimare sau de concurență neloială;
   - temeiul pentru publicarea unor informații despre persoane juridice; la PFA/II, CUI-ul identifică o persoană fizică, deci se aplică GDPR;
   - formularea etichetelor.
3. **Sancțiunile automate și propuse**: trebuie introduse în Termeni și condiții, cu proporționalitate și cale de contestare (Regulamentul P2B 2019/1150, art. 3–4 și 11, pentru utilizatorii profesioniști).
4. **Retenția datelor**: cât păstrăm incidentele, documentele și istoricul după închidere (propunere: 5 ani, termenul de prescripție + arhivare). Trebuie trecut în Politica de confidențialitate. Deocamdată nimic nu se șterge automat.
5. **Temeiul GDPR pentru prelucrare**: interes legitim (art. 6 alin. 1 lit. f), cu test de echilibru. Transmiterea dosarului către avocat sau firmă de recuperare cere informarea persoanelor vizate.
6. **Analiza cu AI generativ** (de ex. citirea facturilor cu un LLM): **neactivată**. Analiza actuală e bazată pe reguli, pe server. Pentru un LLM e nevoie de DPA cu furnizorul, de o evaluare a transferului de date în afara UE și de actualizarea politicii de confidențialitate.
7. **Rolul platformei**: clauză că CargoBursa nu este parte în raportul comercial și nu garantează existența creanței. Mediere doar informală; medierea propriu-zisă este reglementată de Legea 192/2006.
8. **Raportările abuzive**: o politică explicită și o sancțiune pentru raportări false, de introdus în Termeni.

## Aplicare pe producție

Migrația **nu este aplicată** pe proiectul Supabase de producție. Pașii, după acordul explicit:

1. aplicarea migrației;
2. verificarea creării bucket-ului `incident-docs` și a job-ului cron `bursa-incident-deadlines`;
3. un test cu două conturi de test.
