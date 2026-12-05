# Mesagerie privată și parolă

## Mesagerie privată între firme (migrarea `20261205200000_private_messaging`)
- Tabele noi (aditiv): `conversations` (legată opțional de o încărcare și/sau ofertă; perechea de firme e unică per încărcare),
  `conversation_participants` (la nivel de firmă, cu `last_read_at`), `conversation_messages` (imuabile).
- Citire: RLS — doar firmele participante; administratorii pot citi pentru moderare. Nicio scriere directă.
- Scriere doar prin RPC `security definer`:
  - `start_conversation(load, firmă, mesaj?)` — transportator → expeditorul unei încărcări **deschise**; expeditor → orice firmă care a
    ofertat la încărcarea lui; după atribuire, ambele părți. Refolosește conversația existentă. Limită: 30 conversații noi / oră.
  - `send_direct_message(conversație, text)` — participant, firmă neblocată, cealaltă firmă neblocată, 1–2000 caractere,
    respingere XSS (`assert_clean`), limite 20 / minut și 500 / zi.
  - `mark_conversation_read`, `my_conversations()` (cu necitite), `unread_message_count()`.
- Audit: inserările în conversații și mesaje intră în `audit_log` (vizibil doar administratorilor).
- Realtime: la fiecare mesaj serverul trimite pe `company:<id>` doar id-ul conversației și al mesajului; textul se recitește prin RLS.
  Topicul e public (ca `load:<id>`), deci cine cunoaște id-ul unei firme poate afla *că* a primit un mesaj, nu și ce scrie.
- Datele de contact nu sunt incluse automat în mesaje; interfața afișează un avertisment până la atribuire.
  Textul scris de utilizatori nu este filtrat automat.
- Întrebările publice de pe încărcări (`messages`) rămân neschimbate (fila „Întrebări pe curse”).

## Parolă
- Cont → „Parolă și securitate”: parola actuală (verificată), parola nouă de minim 10 caractere cu indicator de putere, confirmare;
  `supabase.auth.updateUser({ password })`.
- „Ai uitat parola?” (pe ecranul de autentificare): `resetPasswordForEmail(email, { redirectTo: <site>?reset=1 })`.
  Linkul (PKCE) trebuie deschis în același browser în care s-a cerut resetarea; site-ul deschide direct „Setează parola nouă”.
- Livrare email (testat 5 dec. 2026 pe o adresă externă): serverul de email inclus în Supabase **a livrat** emailul de resetare,
  dar are o limită foarte mică (câteva emailuri pe oră pentru tot proiectul) și nu e destinat producției.
  Pentru producție: Supabase → Authentication → Emails → SMTP Settings, cu un furnizor (ex. Resend sau Brevo):
  host (`smtp.resend.com` / `smtp-relay.brevo.com`), port 465 sau 587, utilizator, parolă/cheie API, adresa expeditorului
  pe un domeniu propriu verificat (SPF + DKIM), apoi mărește limita în Authentication → Rate Limits.
