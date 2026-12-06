# Înregistrare în 3 etape – ce e făcut și ce trebuie configurat

Ultima actualizare: 5 decembrie 2026.

## Pe scurt
1. **Etapa 1 – cont gratuit (sub 60 s):** se completează CUI-ul firmei (primul câmp), tipul de cont (Transportator / Expeditor / Casă de expediții), numele, telefonul, emailul și acordul T&C. Denumirea, localitatea și statutul fiscal vin **live din ANAF** (pentru RO) sau din **VIES** (pentru celelalte țări UE), printr-o funcție edge. Dacă registrul nu răspunde, utilizatorul scrie denumirea de mână. Contul se deschide imediat, iar utilizatorul ajunge în panou. Vede anunțurile, dar **nu vede datele de contact**.
2. **Etapa 2 – activare comercială:** i se cere abia la prima publicare, licitare, rezervare sau mesaj. Pașii sunt: email confirmat, firmă activă în registrul oficial (verificată automat), identitatea reprezentantului, dreptul de reprezentare (automat pentru PFA/II/IF), licența de transport/expediție (pentru transportatori și case de expediții) și asigurarea CMR (pentru transportatori). Documentele se pot fotografia direct din telefon. Câmpurile se precompletează prin OCR și sunt marcate „extras automat – verifică”. Verificarea finală o face un admin. Blocarea este aplicată **pe server** (cod P0403), nu doar în interfață.
3. **Etapa 3 – plăți:** IBAN-ul se validează cu cifra de control, iar titularul apare „neverificat”, fiindcă nu există încă un furnizor SurePay/VoP. Plățile către un IBAN neverificat sunt blocate. Schimbarea IBAN-ului cere reautentificare recentă (step-up) și reverificare, și apare în jurnalul de audit.

## Ce trebuie să configurezi tu (exact unde dai click)
Toate setările de mai jos sunt în Supabase Dashboard → proiectul **svvjzzumhnapeizgszdh**.

### 1. SMS (codul pe telefon) – acum apare „neconfigurat”
1. Authentication → **Sign In / Providers** → **Phone** → Enable.
2. Alege furnizorul (Twilio, Twilio Verify, MessageBird, Vonage sau Textlocal) și completează cheile din contul furnizorului (de exemplu, la Twilio: Account SID, Auth Token, Message Service SID). Contul la furnizor și costurile SMS sunt ale tale.
3. După ce SMS-ul de test ajunge, rulează în **SQL Editor**:
   `update private.app_settings set value = 'true' where key = 'sms_enabled';`
   Pasul „Telefon confirmat” devine activ în pagina de activare. Până atunci nu e obligatoriu și nu apare niciodată ca „verificat”.

### 2. Email (SMTP propriu) – recomandat imediat
Emailul implicit Supabase trimite doar câteva mesaje pe oră.
1. Authentication → **Emails** → **SMTP Settings** → Enable custom SMTP. Completează datele de la Resend, Brevo, Postmark etc.: host, port 465 sau 587, utilizator, parolă și expeditor de pe un **domeniu verificat** la furnizor.
2. Authentication → **Rate Limits** → mărește „emails sent per hour”.
3. Authentication → **Emails** → **Templates** → **Magic Link**: adaugă în text `Codul tău: {{ .Token }}`. Așa merge și confirmarea prin cod. Confirmarea prin link merge deja.
4. Lasă **„Confirm email” oprit** (Authentication → Sign In / Providers → Email). Așa contul se deschide imediat, iar emailul se confirmă din pagina de activare (link sau cod), înainte de orice acțiune comercială.

### 3. Emailuri de notificare (aprobare, respingere, IBAN schimbat)
Acum se pun în coada `email_outbox` cu starea „neconfigurat”. Notificările din aplicație (clopoțel) funcționează. Funcția edge `send-email-outbox` este pregătită, dar **rămâne oprită** până există o cheie. Ca să o pornești: secret `RESEND_API_KEY` (sau `BREVO_API_KEY`) + `EMAIL_FROM` + `EMAIL_FLUSH_SECRET` în Supabase → Edge Functions → Secrets; în Vault, `email_flush_url` și `email_flush_secret`; apoi
`update private.app_settings set value = '"resend"' where key = 'email_provider';`
Detaliile sunt în `docs/LAUNCH.md`. Utilizatorii pot dezactiva emailul din Contul meu.

### 4. Verificarea titularului IBAN (SurePay / Verification of Payee)
Nu există un serviciu gratuit sau public. E nevoie de un contract cu un furnizor (SurePay, sau VoP prin banca ta ori prin un PSP) și de cheile API. Până atunci titularul rămâne „neverificat”, iar plățile către acel IBAN sunt blocate.

### 5. Passkeys (intrare cu amprentă / Face ID)
Butoanele există, dar serviciul e oprit în proiect.
1. Authentication → **Passkeys** (sau Sign In / Providers → Passkey / WebAuthn) → Enable.
2. Relying Party ID: `calin555.github.io`. Origin: `https://calin555.github.io`.
3. Dacă muți site-ul pe un domeniu propriu, schimbă RP ID-ul și originea.

### 6. Securitate (recomandat)
- Authentication → **Sign In / Providers** → Email → activează **Secure password change**.
- Authentication → **Attack Protection** (Password security) → activează **Leaked password protection**. Advisorul Supabase o semnalează ca dezactivată.

### 7. Texte juridice
Paginile `#/termeni` și `#/confidentialitate` sunt un draft clar, în română, legat de ce face efectiv platforma. **Trebuie revizuite de un avocat** înainte de lansare.

## Ce se întâmplă cu utilizatorii existenți
- **Contul tău de admin:** rămâne admin, cu aceeași parolă (neschimbată). Firma ta „Oldwood transilvania” are statutul **„În așteptare”**, adică cont creat înainte de noul sistem. Registrul oficial e deja verificat. O aprobi din **Administrare → Activări → Aprobă**. Până atunci, din contul tău de firmă nu poți publica, licita sau trimite mesaje (ca orice firmă neactivată). Funcțiile de admin merg normal.
- **Cele 10 firme demonstrative:** sunt marcate automat „activate” (inclusiv la regenerarea zilnică), deci datele demo funcționează ca înainte. Rămân marcate „Date demonstrative”.
- **Firmele noi** pornesc din Etapa 1 cu statutul „neactivat”.

## Limitări cunoscute (spuse direct)
- Anunțurile importate din grupurile de Facebook vin dintr-un fișier JSON static, public, al site-ului. Telefonul e ascuns în interfață pentru conturile neactivate, dar fișierul în sine rămâne public, ca să nu se schimbe formatul importului.
- ANAF răspunde uneori lent sau deloc. Atunci formularul trece la completarea manuală a denumirii, iar verificarea oficială se reia automat după creare. Nu apare niciodată „verificat” fără un răspuns real.
- Căutarea publică de firmă e limitată la 20 de interogări la 10 minute de la aceeași adresă IP și nu păstrează datele căutate.
- OCR-ul (tesseract.js) doar precompletează câmpurile. Decizia o ia adminul pe baza documentului încărcat.

## Unde e codul
- Baza de date: `supabase/migrations/20261205210000_*` … `20261205215000_*`.
- Funcția edge: `supabase/functions/company-lookup/`.
- Interfața: `src/components/SignupWizard.jsx`, `ActivationPage.jsx`, `LegalPage.jsx`, `AdminPage.jsx` (tabul Activări), `src/data/ocr.js`.
- Teste: `supabase/tests/sql/04_onboarding.sql`, `tests/unit/onboarding.test.js`, `tests/e2e/registration.mjs`.
