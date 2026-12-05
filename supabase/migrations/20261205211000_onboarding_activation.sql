-- =====================================================================
-- Înregistrare în 3 etape (aditiv): 1) cont rapid  2) activare comercială  3) activare financiară
-- + antifraudă (duplicate, revendicări de firmă, amprentă dispozitiv, semnale de risc), consimțăminte GDPR,
--   notificări, autentificare suplimentară (step-up) pentru operațiuni sensibile, documente expirate.
-- Reguli: nicio insignă „verificat” fără verificare reală; toate permisiunile se validează pe server.
-- =====================================================================

-- ---------- setări platformă (doar service role / migrații) ----------
create table if not exists private.app_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into private.app_settings(key, value) values
  ('terms_version', '"2026-12-05"'), ('privacy_version', '"2026-12-05"'),
  ('sms_enabled', 'false'),            -- devine true după configurarea unui furnizor SMS în Supabase Auth → Phone
  ('email_provider', 'null'),          -- ex. "resend" după configurarea unui furnizor de email tranzacțional
  ('auto_approve_max_risk', '60')
on conflict (key) do nothing;
create or replace function private.setting(p_key text) returns jsonb language sql stable security definer set search_path = public, private as $$
  select value from private.app_settings where key = p_key $$;

-- ---------- firme: stare comercială / financiară + date juridice preluate ----------
alter table companies add column if not exists commercial_status text not null default 'none'
  check (commercial_status in ('none','pending','approved','rejected','suspended'));
alter table companies add column if not exists commercial_note text;
alter table companies add column if not exists commercial_requested_at timestamptz;
alter table companies add column if not exists commercial_decided_at timestamptz;
alter table companies add column if not exists commercial_decided_by uuid references auth.users(id);
alter table companies add column if not exists financial_status text not null default 'none' check (financial_status in ('none','iban_unverified','iban_verified'));
alter table companies add column if not exists reg_com text;
alter table companies add column if not exists registered_address text;
alter table companies add column if not exists legal_data jsonb not null default '{}';   -- preluat la înregistrare (declarat până la verificarea ANAF/VIES)
create index if not exists companies_commercial_idx on companies(commercial_status) where commercial_status in ('pending','suspended');
create index if not exists companies_decided_by_idx on companies(commercial_decided_by);

-- migrarea conturilor existente: firmele demo rămân funcționale; firmele reale existente intră în coada de aprobare
update companies set commercial_status = 'approved', commercial_decided_at = now(),
       commercial_note = 'Firmă demonstrativă (date demo)' where is_demo and commercial_status = 'none';
update companies set commercial_status = 'pending', commercial_requested_at = now(),
       commercial_note = 'Cont creat înainte de noul sistem de activare: necesită aprobare' where not is_demo and commercial_status = 'none';

-- firmele demo (seed) sunt activate din start; utilizatorii nu pot crea firme demo (firmele se creează doar prin RPC-uri)
create or replace function private.demo_commercial() returns trigger language plpgsql as $$
begin
  if new.is_demo then new.commercial_status := 'approved'; new.commercial_note := coalesce(new.commercial_note, 'Firmă demonstrativă (date demo)'); end if;
  return new;
end $$;
drop trigger if exists demo_commercial on public.companies;
create trigger demo_commercial before insert on public.companies for each row execute function private.demo_commercial();

-- ---------- profiluri: date persoană + stări de verificare (scrise DOAR prin RPC) ----------
alter table profiles add column if not exists first_name text;
alter table profiles add column if not exists last_name text;
alter table profiles add column if not exists phone text;
alter table profiles add column if not exists phone_verified_at timestamptz;
alter table profiles add column if not exists email_verified_at timestamptz;
alter table profiles add column if not exists has_password boolean not null default true;
alter table profiles add column if not exists terms_version text;
alter table profiles add column if not exists terms_accepted_at timestamptz;
alter table profiles add column if not exists privacy_version text;

-- ---------- consimțăminte (istoric imuabil) ----------
create table if not exists consents (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('terms','privacy','marketing')),
  version     text not null,
  accepted    boolean not null,
  user_agent  text check (char_length(user_agent) <= 300),
  at          timestamptz not null default clock_timestamp()
);
create index if not exists consents_user_idx on consents(user_id);

-- ---------- progres salvat (ciornă pe server) ----------
create table if not exists onboarding_drafts (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  step        text,
  data        jsonb not null default '{}' check (pg_column_size(data) <= 20000),
  updated_at  timestamptz not null default clock_timestamp()
);

-- ---------- antifraudă ----------
create table if not exists fraud_signals (
  id          bigint generated always as identity primary key,
  company_id  uuid references companies(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  kind        text not null,
  severity    int not null default 1 check (severity between 1 and 3),
  details     jsonb not null default '{}',
  status      text not null default 'open' check (status in ('open','dismissed','confirmed')),
  created_at  timestamptz not null default clock_timestamp(),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  note        text
);
create index if not exists fraud_company_idx on fraud_signals(company_id);
create index if not exists fraud_user_idx on fraud_signals(user_id);
create index if not exists fraud_resolved_by_idx on fraud_signals(resolved_by);
create index if not exists fraud_open_idx on fraud_signals(status) where status = 'open';

create table if not exists company_claims (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  status      text not null default 'review' check (status in ('review','approved','rejected')),
  submitted   jsonb not null default '{}',
  created_at  timestamptz not null default clock_timestamp(),
  decided_by  uuid references auth.users(id),
  decided_at  timestamptz,
  note        text
);
create index if not exists claims_company_idx on company_claims(company_id);
create index if not exists claims_user_idx on company_claims(user_id);
create index if not exists claims_decided_by_idx on company_claims(decided_by);

create table if not exists device_fingerprints (
  user_id     uuid not null references auth.users(id) on delete cascade,
  fp_hash     text not null check (fp_hash ~ '^[0-9a-f]{64}$'),
  first_seen  timestamptz not null default clock_timestamp(),
  last_seen   timestamptz not null default clock_timestamp(),
  primary key (user_id, fp_hash)
);
create index if not exists fingerprints_hash_idx on device_fingerprints(fp_hash);

-- ---------- notificări în aplicație + coada de emailuri ----------
create table if not exists notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  company_id  uuid references companies(id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text,
  link        text,
  created_at  timestamptz not null default clock_timestamp(),
  read_at     timestamptz
);
create index if not exists notifications_user_idx on notifications(user_id, created_at desc);
create index if not exists notifications_company_idx on notifications(company_id);

create table if not exists email_outbox (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users(id) on delete cascade,
  to_email    text not null,
  subject     text not null,
  body        text not null,
  status      text not null default 'neconfigurat' check (status in ('queued','sent','failed','neconfigurat')),
  created_at  timestamptz not null default clock_timestamp(),
  sent_at     timestamptz,
  error       text
);
create index if not exists outbox_user_idx on email_outbox(user_id);
create index if not exists outbox_status_idx on email_outbox(status) where status = 'queued';

-- ---------- etapa 3: conturi bancare + plăți (blocate fără titular verificat) ----------
create table if not exists company_bank_accounts (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  iban         text not null check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  holder_name  text not null check (char_length(holder_name) between 2 and 140),
  status       text not null default 'neverificat' check (status in ('neverificat','verificat','respins','inlocuit')),
  provider     text,              -- serviciul autorizat care a verificat titularul (null = niciunul)
  provider_ref text,
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default clock_timestamp(),
  replaced_at  timestamptz
);
create index if not exists bank_company_idx on company_bank_accounts(company_id);
create index if not exists bank_created_by_idx on company_bank_accounts(created_by);
create unique index if not exists bank_one_active_uq on company_bank_accounts(company_id) where status <> 'inlocuit';

create table if not exists payouts (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id),
  bank_account_id  uuid not null references company_bank_accounts(id),
  amount_eur       numeric(12,2) not null check (amount_eur > 0),
  status           text not null default 'requested' check (status in ('requested','sent','failed','cancelled')),
  created_at       timestamptz not null default clock_timestamp()
);
create index if not exists payouts_company_idx on payouts(company_id);
create index if not exists payouts_bank_idx on payouts(bank_account_id);

create table if not exists gdpr_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('export','delete','rectify')),
  status      text not null default 'open' check (status in ('open','done','rejected')),
  note        text check (char_length(note) <= 1000),
  created_at  timestamptz not null default clock_timestamp(),
  done_at     timestamptz
);
create index if not exists gdpr_user_idx on gdpr_requests(user_id);

create table if not exists lookup_events (     -- limită pentru căutarea publică de CUI (doar hash IP + oră; fără date căutate)
  id       bigint generated always as identity primary key,
  ip_hash  text not null,
  at       timestamptz not null default clock_timestamp()
);
create index if not exists lookup_ip_idx on lookup_events(ip_hash, at desc);

-- ---------- RLS ----------
alter table consents enable row level security;
alter table onboarding_drafts enable row level security;
alter table fraud_signals enable row level security;
alter table company_claims enable row level security;
alter table device_fingerprints enable row level security;
alter table notifications enable row level security;
alter table email_outbox enable row level security;
alter table company_bank_accounts enable row level security;
alter table payouts enable row level security;
alter table gdpr_requests enable row level security;
alter table lookup_events enable row level security;

drop policy if exists consents_read on consents;
create policy consents_read on consents for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists drafts_read on onboarding_drafts;
create policy drafts_read on onboarding_drafts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists fraud_admin on fraud_signals;
create policy fraud_admin on fraud_signals for select to authenticated using ((select private.is_admin()));
drop policy if exists claims_read on company_claims;
create policy claims_read on company_claims for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));
drop policy if exists fp_admin on device_fingerprints;
create policy fp_admin on device_fingerprints for select to authenticated using ((select private.is_admin()));
drop policy if exists notif_read on notifications;
create policy notif_read on notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists outbox_admin on email_outbox;
create policy outbox_admin on email_outbox for select to authenticated using ((select private.is_admin()));
drop policy if exists bank_read on company_bank_accounts;
create policy bank_read on company_bank_accounts for select to authenticated using (company_id = (select private.my_company_id()) or (select private.is_admin()));
drop policy if exists payouts_admin on payouts;
create policy payouts_admin on payouts for select to authenticated using ((select private.is_admin()));
drop policy if exists gdpr_read on gdpr_requests;
create policy gdpr_read on gdpr_requests for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

revoke all on consents, onboarding_drafts, fraud_signals, company_claims, device_fingerprints, notifications, email_outbox,
  company_bank_accounts, payouts, gdpr_requests, lookup_events from anon, authenticated;
grant select on consents, onboarding_drafts, fraud_signals, company_claims, device_fingerprints, notifications, email_outbox,
  company_bank_accounts, payouts, gdpr_requests to authenticated;

-- audit pe tabelele sensibile
do $$ declare t text; begin
  foreach t in array array['consents','fraud_signals','company_claims','company_bank_accounts','payouts','gdpr_requests'] loop
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function private.audit()', t);
  end loop;
end $$;
drop trigger if exists consents_immutable on consents;
create trigger consents_immutable before update or delete on consents for each row execute function private.forbid_change();

-- ---------- utilitare de validare ----------
-- CUI românesc: cifra de control (cheia 753217532)
create or replace function private.ro_cui_valid(p text) returns boolean language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '^RO', '', 'i'); body text; s int := 0; k text := '753217532'; c int; i int;
begin
  if d !~ '^[0-9]{2,10}$' then return false; end if;
  body := lpad(left(d, length(d) - 1), 9, '0');
  for i in 1..9 loop s := s + substr(body, i, 1)::int * substr(k, i, 1)::int; end loop;
  c := (s * 10) % 11; if c = 10 then c := 0; end if;
  return c = right(d, 1)::int;
end $$;

-- IBAN: format + cifre de control (mod 97, ISO 13616); RO are 24 de caractere
create or replace function private.iban_valid(p text) returns boolean language plpgsql immutable as $$
declare s text := upper(regexp_replace(coalesce(p,''), '\s', '', 'g')); r text; n text := ''; ch text; rem bigint := 0; i int;
begin
  if s !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  if left(s, 2) = 'RO' and length(s) <> 24 then return false; end if;
  r := substr(s, 5) || left(s, 4);
  for i in 1..length(r) loop
    ch := substr(r, i, 1);
    n := n || case when ch ~ '[A-Z]' then (ascii(ch) - 55)::text else ch end;
  end loop;
  while length(n) > 0 loop
    rem := ((rem::text || left(n, 9))::numeric % 97)::bigint;
    n := substr(n, 10);
  end loop;
  return rem = 1;
end $$;

-- autentificare recentă (step-up): ultima autentificare primară (parolă / link / cod) în ultimele N minute, din tokenul semnat
create or replace function private.recent_auth(p_minutes int default 10) returns boolean language sql stable security definer set search_path = public, private as $$
  select coalesce((select max((e->>'timestamp')::bigint) from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) e
                    where e->>'method' in ('password','otp','magiclink','recovery','email/signup','passkey','webauthn','totp'))
                  >= extract(epoch from now())::bigint - p_minutes * 60, false)
$$;
create or replace function private.assert_recent_auth(p_minutes int default 10) returns void language plpgsql stable security definer set search_path = public, private as $$
begin
  if auth.uid() is null then return; end if;
  if not private.recent_auth(p_minutes) then
    raise exception 'Pentru această operațiune confirmă din nou identitatea (autentifică-te din nou cu parola sau cu linkul primit pe email).' using errcode = 'P0401';
  end if;
end $$;

-- Casa de expediții are capabilitățile ambelor roluri (publică mărfuri și licitează)
create or replace function private.my_company_type() returns company_type language sql stable security definer set search_path = public, private as $$
  select case when c.type = 'forwarder' then 'both'::company_type else c.type end
  from profiles p join companies c on c.id = p.company_id where p.id = auth.uid()
$$;

-- ---------- semnale + notificări ----------
create or replace function private.signal(p_company uuid, p_user uuid, p_kind text, p_sev int, p_details jsonb) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if exists (select 1 from fraud_signals where status = 'open' and kind = p_kind and company_id is not distinct from p_company
             and user_id is not distinct from p_user and details = coalesce(p_details, '{}')) then return; end if;
  insert into fraud_signals(company_id, user_id, kind, severity, details) values (p_company, p_user, p_kind, p_sev, coalesce(p_details, '{}'));
end $$;

create or replace function private.notify_company(p_company uuid, p_kind text, p_title text, p_body text, p_link text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare u record; prov jsonb := private.setting('email_provider');
begin
  for u in select p.id, au.email from profiles p join auth.users au on au.id = p.id where p.company_id = p_company loop
    insert into notifications(user_id, company_id, kind, title, body, link) values (u.id, p_company, p_kind, p_title, p_body, p_link);
    if u.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (u.id, u.email, 'Bursa Transport: ' || p_title, coalesce(p_body, ''), case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
  end loop;
end $$;

-- ---------- cerințele activării comerciale ----------
create or replace function private.required_steps(p_company uuid) returns text[] language plpgsql stable security definer set search_path = public, private as $$
declare c companies; steps text[] := array['terms','email','registry','representative','representation'];
begin
  select * into c from companies where id = p_company;
  if not found then return '{}'; end if;
  if coalesce(private.setting('sms_enabled'), 'false'::jsonb) = 'true'::jsonb then steps := steps || 'phone'::text; end if;
  if c.type in ('carrier','both') or (c.type = 'forwarder' and coalesce(c.vat_country, c.country) = 'RO') then steps := steps || 'licence'::text; end if;
  if c.type in ('carrier','both') then steps := steps || 'cmr'::text; end if;
  return steps;
end $$;

create or replace function private.step_kind(p_company uuid, p_step text) returns verification_kind language sql stable security definer set search_path = public, private as $$
  select case p_step
    when 'registry' then (case when coalesce((select vat_country from companies where id = p_company), 'RO') = 'RO' then 'cui_anaf' else 'vies' end)::verification_kind
    when 'representative' then 'representative_id'::verification_kind
    when 'representation' then 'representation_right'::verification_kind
    when 'licence' then 'arr_license'::verification_kind
    when 'cmr' then 'cmr_insurance'::verification_kind
  end
$$;

-- stare: verified | in_review | rejected | expired | unavailable | missing | neconfigurat
create or replace function private.step_status(p_company uuid, p_step text) returns text language plpgsql stable security definer set search_path = public, private as $$
declare k verification_kind; v company_verifications;
begin
  if p_step = 'terms' then
    return case when exists (select 1 from profiles where company_id = p_company and terms_accepted_at is not null) then 'verified' else 'missing' end;
  elsif p_step = 'email' then
    return case when exists (select 1 from profiles where company_id = p_company and email_verified_at is not null) then 'verified' else 'missing' end;
  elsif p_step = 'phone' then
    if coalesce(private.setting('sms_enabled'), 'false'::jsonb) <> 'true'::jsonb then return 'neconfigurat'; end if;
    return case when exists (select 1 from profiles where company_id = p_company and phone_verified_at is not null) then 'verified' else 'missing' end;
  end if;
  k := private.step_kind(p_company, p_step);
  if k is null then return 'missing'; end if;
  select * into v from company_verifications where company_id = p_company and kind = k and status <> 'superseded' order by created_at desc limit 1;
  if not found then return 'missing'; end if;
  if v.status = 'verified' and v.valid_until is not null and v.valid_until < current_date then return 'expired'; end if;
  return case v.status::text when 'verified' then 'verified' when 'manual_review' then 'in_review' when 'pending' then 'in_review'
    when 'failed' then 'rejected' when 'rejected' then 'rejected' when 'expired' then 'expired' when 'unavailable' then 'unavailable' else 'missing' end;
end $$;

-- drept de reprezentare automat DOAR când sursa oficială o permite: titularul unui PFA/II/IF (forma de organizare din răspunsul ANAF
-- obținut pe server) + identitatea reprezentantului verificată + numele persoanei apare în denumirea oficială. Altfel: document + revizuire.
create or replace function private.try_auto_representation(p_company uuid) returns void language plpgsql security definer set search_path = public, private as $$
declare a company_verifications; form text; official text; ok boolean := false; pr profiles;
begin
  if private.step_status(p_company, 'representation') = 'verified' then return; end if;
  if private.step_status(p_company, 'representative') <> 'verified' then return; end if;
  select * into a from company_verifications where company_id = p_company and kind = 'cui_anaf' and status = 'verified' order by created_at desc limit 1;
  if not found then return; end if;
  form := upper(coalesce(a.raw->'found'->0->'date_generale'->>'forma_organizare', ''));
  official := upper(coalesce(a.summary->>'official_name', ''));
  if form !~ '(PERSOANA FIZICA|PERSOANĂ FIZICĂ|INTREPRINDERE|ÎNTREPRINDERE)' then return; end if;
  for pr in select * from profiles where company_id = p_company and first_name is not null and last_name is not null loop
    if position(upper(pr.last_name) in official) > 0 and position(upper(pr.first_name) in official) > 0 then ok := true; end if;
  end loop;
  if ok then
    insert into company_verifications(company_id, kind, status, method, source, checked_at, summary)
      values (p_company, 'representation_right', 'verified', 'automatic', 'ANAF (titular PFA/II/IF) + identitate reprezentant verificată', clock_timestamp(),
              jsonb_build_object('legal_form', form, 'official_name', official));
  end if;
end $$;

create or replace function private.try_auto_approve(p_company uuid) returns boolean language plpgsql security definer set search_path = public, private as $$
declare c companies; s text; maxrisk int := coalesce((private.setting('auto_approve_max_risk'))::text::int, 60);
begin
  select * into c from companies where id = p_company for update;
  if not found or c.commercial_status <> 'pending' or c.blocked then return false; end if;
  foreach s in array private.required_steps(p_company) loop
    if private.step_status(p_company, s) <> 'verified' then return false; end if;
  end loop;
  if c.risk_score > maxrisk then return false; end if;
  if exists (select 1 from fraud_signals where company_id = p_company and status = 'open' and severity >= 2) then return false; end if;
  update companies set commercial_status = 'approved', commercial_decided_at = clock_timestamp(), commercial_decided_by = null,
         commercial_note = 'Aprobat automat: toate verificările obligatorii sunt confirmate' where id = p_company;
  perform private.notify_company(p_company, 'approved', 'Contul firmei a fost activat', 'Poți publica mărfuri, licita, rezerva și trimite mesaje.', '#/activare');
  return true;
end $$;

-- scor de risc: păstrăm calculul existent și adăugăm semnalele deschise
create or replace function private.recompute_company_ext() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.try_auto_representation(new.company_id);
  perform private.try_auto_approve(new.company_id);
  return null;
end $$;
drop trigger if exists verif_onboarding on company_verifications;
create trigger verif_onboarding after insert or update on company_verifications for each row execute function private.recompute_company_ext();

create or replace function private.apply_signal_risk() returns trigger language plpgsql security definer set search_path = public, private as $$
declare cid uuid := coalesce(new.company_id, old.company_id); add int;
begin
  if cid is null then return null; end if;
  select coalesce(sum(case severity when 3 then 30 when 2 then 15 else 5 end), 0) into add from fraud_signals where company_id = cid and status = 'open';
  perform private.recompute_company(cid);
  update companies set risk_score = least(100, risk_score + add),
         risk_factors = case when add > 0 then risk_factors || jsonb_build_array('Semnale de risc deschise (+' || add || ')') else risk_factors end
   where id = cid;
  return null;
end $$;
drop trigger if exists fraud_risk on fraud_signals;
create trigger fraud_risk after insert or update on fraud_signals for each row execute function private.apply_signal_risk();

-- ---------- blocarea acțiunilor comerciale până la aprobare (server) ----------
create or replace function private.assert_commercial() returns uuid language plpgsql stable security definer set search_path = public, private as $$
declare me uuid; st text;
begin
  if auth.uid() is null then return null; end if;           -- service role / cron (ex. reîmprospătarea datelor demo)
  me := private.assert_active_company();
  select commercial_status into st from companies where id = me;
  if st is distinct from 'approved' then
    raise exception 'Contul firmei nu este încă activat comercial. Finalizează verificarea din „Activare cont”.' using errcode = 'P0403';
  end if;
  return me;
end $$;
create or replace function private.gate_commercial() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and tg_table_name = 'bids' then
    if new.price_eur is not distinct from old.price_eur or new.carrier_company_id <> private.my_company_id() then return new; end if;
  end if;
  perform private.assert_commercial();
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['loads','trucks','bids','proxy_bids','messages','conversations','conversation_messages'] loop
    execute format('drop trigger if exists gate_commercial on %I', t);
    execute format('create trigger gate_commercial before insert on %I for each row execute function private.gate_commercial()', t);
  end loop;
end $$;
drop trigger if exists gate_commercial_upd on bids;
create trigger gate_commercial_upd before update on bids for each row execute function private.gate_commercial();
drop trigger if exists gate_commercial_upd on proxy_bids;
create trigger gate_commercial_upd before update on proxy_bids for each row when (new.active and new.min_price_eur is distinct from old.min_price_eur) execute function private.gate_commercial();

-- contactul anunțurilor „doar contact” (inclusiv preluate din Facebook): doar firmelor activate comercial sau părților
create or replace function public.load_contact(p_load_id uuid) returns table(contact_name text, phone text)
language sql stable security definer set search_path = public, private as $$
  select l.contact_name, l.phone from loads l
  where l.id = p_load_id
    and (private.my_company_id() in (l.shipper_company_id, l.carrier_company_id)
         or (l.bid_mode = 'contact' and exists (select 1 from companies c where c.id = private.my_company_id() and c.commercial_status = 'approved' and not c.blocked)))
$$;

-- mesagerie: Casa de expediții poate scrie expeditorului ca transportator
create or replace function public.start_conversation(p_load_id uuid, p_counterpart uuid, p_body text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := private.assert_active_company();
  my_type company_type := (select type from companies where id = me);
  l loads; other companies; conv uuid; lo uuid; hi uuid; v_bid uuid; allowed boolean := false;
begin
  if p_counterpart is null or p_counterpart = me then raise exception 'Alege firma cu care vrei să vorbești.'; end if;
  select * into other from companies where id = p_counterpart;
  if not found then raise exception 'Firma nu există.'; end if;
  if other.blocked then raise exception 'Firma este blocată temporar; nu îi poți trimite mesaje.' using errcode = '42501'; end if;
  select * into l from loads where id = p_load_id;
  if not found then raise exception 'Încărcarea nu există.'; end if;
  if l.source <> 'platforma' or l.shipper_company_id is null then raise exception 'Anunțurile preluate din Facebook nu au mesagerie internă.'; end if;

  -- după atribuire: doar părțile cursei
  if exists (select 1 from bookings b where b.load_id = l.id
              and ((b.shipper_company_id = me and b.carrier_company_id = p_counterpart) or (b.carrier_company_id = me and b.shipper_company_id = p_counterpart))) then
    allowed := true;
    select bid_id into v_bid from bookings where load_id = l.id;
  -- transportator → expeditorul unei încărcări deschise
  elsif p_counterpart = l.shipper_company_id and l.status = 'activ' and my_type in ('carrier','both','forwarder') then
    allowed := true;
    select id into v_bid from bids where load_id = l.id and carrier_company_id = me order by created_at desc limit 1;
  -- expeditor → un transportator care a ofertat la încărcarea lui
  elsif me = l.shipper_company_id and exists (select 1 from bids where load_id = l.id and carrier_company_id = p_counterpart) then
    allowed := true;
    select id into v_bid from bids where load_id = l.id and carrier_company_id = p_counterpart order by created_at desc limit 1;
  end if;
  if not allowed then
    raise exception 'Nu poți porni o conversație cu această firmă pentru această încărcare.' using errcode = '42501';
  end if;

  lo := least(me, p_counterpart); hi := greatest(me, p_counterpart);
  select id into conv from conversations where coalesce(load_id, '00000000-0000-0000-0000-000000000000'::uuid) = l.id and company_low = lo and company_high = hi;
  if conv is null then
    perform private.rate_limit('dm_start', 30, interval '1 hour');
    insert into conversations(load_id, bid_id, company_low, company_high, created_by_company) values (l.id, v_bid, lo, hi, me)
      on conflict do nothing returning id into conv;
    if conv is null then
      select id into conv from conversations where coalesce(load_id, '00000000-0000-0000-0000-000000000000'::uuid) = l.id and company_low = lo and company_high = hi;
    else
      insert into conversation_participants(conversation_id, company_id) values (conv, me), (conv, p_counterpart) on conflict do nothing;
    end if;
  elsif v_bid is not null then
    update conversations set bid_id = v_bid where id = conv and bid_id is distinct from v_bid;
  end if;
  if nullif(btrim(coalesce(p_body, '')), '') is not null then perform private._post_message(conv, me, p_body); end if;
  return conv;
end $$;


-- ---------- etapa 1: înregistrare rapidă ----------
create or replace function public.register_company_quick(
  p_type company_type, p_country text, p_cui text, p_name text, p_first text, p_last text, p_phone text,
  p_terms_version text, p_legal jsonb default '{}', p_fingerprint text default null, p_user_agent text default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  uid uuid := auth.uid(); cc text := upper(btrim(coalesce(p_country, ''))); code text; digits text; c companies; existing companies;
  ph text := btrim(coalesce(p_phone, '')); ph9 text; em text; dom text; legal jsonb := '{}'; k text; n int; tv text := private.setting('terms_version') #>> '{}';
begin
  if uid is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  perform private.rate_limit('register_company', 3, interval '1 day');
  if private.my_company_id() is not null then raise exception 'Contul are deja o firmă'; end if;
  if cc !~ '^[A-Z]{2}$' then raise exception 'Alege țara firmei.'; end if;
  if coalesce(p_terms_version, '') <> tv then raise exception 'Acceptă termenii și condițiile (versiunea curentă).'; end if;
  perform private.assert_clean(p_first, 'prenume', 60); perform private.assert_clean(p_last, 'nume', 60);
  perform private.assert_clean(p_name, 'denumire', 200); perform private.assert_clean(p_user_agent, 'browser', 300);
  if char_length(btrim(coalesce(p_first,''))) < 2 or char_length(btrim(coalesce(p_last,''))) < 2 then raise exception 'Completează numele și prenumele.'; end if;
  if char_length(btrim(coalesce(p_name,''))) < 2 then raise exception 'Completează denumirea firmei.'; end if;
  if ph !~ '^\+?[0-9][0-9 ().-]{7,19}$' then raise exception 'Numărul de telefon nu pare valid.'; end if;
  digits := upper(regexp_replace(coalesce(p_cui, ''), '[^0-9A-Za-z]', '', 'g'));
  if cc = 'RO' then
    digits := regexp_replace(digits, '^RO', '');
    if not private.ro_cui_valid(digits) then raise exception 'CUI-ul nu este valid (verifică cifrele).'; end if;
    code := digits;
  else
    digits := regexp_replace(digits, '^' || case when cc = 'GR' then 'EL' else cc end, '');
    if digits !~ '^[0-9A-Z]{2,14}$' then raise exception 'Codul de TVA nu este valid.'; end if;
    code := case when cc = 'GR' then 'EL' else cc end || digits;
  end if;
  -- doar câmpurile juridice cunoscute, ca text scurt (datele rămân „declarate” până la verificarea făcută pe server)
  for k in select unnest(array['official_name','address','reg_com','vat_payer','fiscal_status','legal_form','caen','registration','city','county','source','checked_at']) loop
    if p_legal ? k then perform private.assert_clean(p_legal->>k, k, 300); legal := legal || jsonb_build_object(k, left(p_legal->>k, 300)); end if;
  end loop;

  insert into consents(user_id, kind, version, accepted, user_agent) values
    (uid, 'terms', tv, true, left(p_user_agent, 300)), (uid, 'privacy', private.setting('privacy_version') #>> '{}', true, left(p_user_agent, 300));
  update profiles set first_name = btrim(p_first), last_name = btrim(p_last), full_name = btrim(p_first) || ' ' || btrim(p_last), phone = ph,
         terms_version = tv, terms_accepted_at = clock_timestamp(), privacy_version = private.setting('privacy_version') #>> '{}'
   where id = uid;
  if p_fingerprint ~ '^[0-9a-f]{64}$' then
    insert into device_fingerprints(user_id, fp_hash) values (uid, p_fingerprint) on conflict (user_id, fp_hash) do update set last_seen = clock_timestamp();
  end if;

  -- firma există deja (același CUI) → revendicare în revizuire (posibilă folosire a identității altei firme)
  select * into existing from companies where regexp_replace(upper(coalesce(cui, '')), '^RO', '') = code or upper(coalesce(cui,'')) = code limit 1;
  if found then
    insert into company_claims(company_id, user_id, submitted) values (existing.id, uid,
      jsonb_build_object('type', p_type, 'country', cc, 'cui', code, 'name', p_name, 'first', p_first, 'last', p_last, 'phone', ph));
    perform private.signal(existing.id, uid, 'cui_claimed_by_other_user', 2, jsonb_build_object('cui', code));
    return jsonb_build_object('status', 'claim_review', 'company_name', existing.name);
  end if;

  insert into companies(name, type, cui, city, country, vat_country, phone, contact_name, legal_data, reg_com, registered_address)
    values (btrim(p_name), p_type, code, nullif(left(legal->>'city', 80), ''), cc, cc, ph, btrim(p_first) || ' ' || btrim(p_last), legal,
            nullif(legal->>'reg_com', ''), nullif(legal->>'address', ''))
    returning * into c;
  update profiles set company_id = c.id where id = uid;

  -- semnale de duplicat: telefon, amprentă dispozitiv, domeniu de email (non-public) comun cu alte firme
  ph9 := right(regexp_replace(ph, '\D', '', 'g'), 9);
  select count(*) into n from companies o where o.id <> c.id and length(ph9) = 9 and right(regexp_replace(coalesce(o.phone,''), '\D', '', 'g'), 9) = ph9;
  if n > 0 then perform private.signal(c.id, uid, 'duplicate_phone', 2, jsonb_build_object('matches', n)); end if;
  if p_fingerprint ~ '^[0-9a-f]{64}$' then
    select count(distinct p.company_id) into n from device_fingerprints f join profiles p on p.id = f.user_id
     where f.fp_hash = p_fingerprint and f.user_id <> uid and p.company_id is not null and p.company_id <> c.id;
    if n > 0 then perform private.signal(c.id, uid, 'shared_device', 2, jsonb_build_object('other_companies', n)); end if;
  end if;
  select lower(email) into em from auth.users where id = uid;
  dom := split_part(coalesce(em, ''), '@', 2);
  if dom <> '' and dom !~ '^(gmail|yahoo|outlook|hotmail|icloud|live|proton|protonmail|gmx|mail|yandex|aol)\.' and dom not in ('example.com') then
    select count(distinct p.company_id) into n from auth.users u join profiles p on p.id = u.id
     where lower(split_part(u.email, '@', 2)) = dom and u.id <> uid and p.company_id is not null and p.company_id <> c.id;
    if n > 0 then perform private.signal(c.id, uid, 'shared_email_domain', 1, jsonb_build_object('domain', dom, 'other_companies', n)); end if;
  end if;
  perform private.recompute_company(c.id);
  return jsonb_build_object('status', 'created', 'company_id', c.id);
end $$;

-- confirmarea emailului: DOAR dintr-o sesiune deschisă prin link / cod trimis pe email (metoda e în tokenul semnat de Supabase)
create or replace function public.mark_email_verified() returns boolean language plpgsql security definer set search_path = public, private as $$
declare ok boolean; cid uuid := private.my_company_id();
begin
  if auth.uid() is null then return false; end if;
  select exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) e
                  where e->>'method' in ('otp','magiclink','recovery','email/signup','email_change','invite')) into ok;
  if not ok then return false; end if;
  update profiles set email_verified_at = coalesce(email_verified_at, clock_timestamp()) where id = auth.uid();
  if cid is not null then perform private.try_auto_approve(cid); end if;
  return true;
end $$;

-- telefonul: verificat DOAR dacă Supabase Auth a confirmat numărul prin SMS (necesită furnizor SMS configurat)
create or replace function public.mark_phone_verified() returns boolean language plpgsql security definer set search_path = public, private as $$
declare u record; pr profiles; cid uuid := private.my_company_id();
begin
  if auth.uid() is null then return false; end if;
  select phone, phone_confirmed_at into u from auth.users where id = auth.uid();
  select * into pr from profiles where id = auth.uid();
  if u.phone_confirmed_at is null or right(regexp_replace(coalesce(u.phone,''), '\D', '', 'g'), 9) <> right(regexp_replace(coalesce(pr.phone,''), '\D', '', 'g'), 9) then return false; end if;
  update profiles set phone_verified_at = coalesce(phone_verified_at, clock_timestamp()) where id = auth.uid();
  if cid is not null then perform private.try_auto_approve(cid); end if;
  return true;
end $$;

create or replace function public.set_has_password(p_value boolean) returns void language sql security definer set search_path = public, private as $$
  update profiles set has_password = p_value where id = auth.uid() $$;

-- ---------- ciornă (salvare automată) ----------
create or replace function public.save_onboarding_draft(p_step text, p_data jsonb) returns timestamptz language plpgsql security definer set search_path = public, private as $$
declare k text; t timestamptz := clock_timestamp();
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  perform private.rate_limit('draft_save', 120, interval '1 hour');
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 20000 then raise exception 'Date invalide'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if jsonb_typeof(p_data->k) = 'string' then perform private.assert_clean(p_data->>k, k, 500); end if;
  end loop;
  perform private.assert_clean(p_step, 'pas', 40);
  insert into onboarding_drafts(user_id, step, data, updated_at) values (auth.uid(), p_step, p_data, t)
    on conflict (user_id) do update set step = excluded.step, data = excluded.data, updated_at = t;
  return t;
end $$;

-- ---------- etapa 2: cererea de activare comercială ----------
create or replace function public.request_commercial_activation() returns text language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); c companies;
begin
  select * into c from companies where id = me;
  if not exists (select 1 from profiles where id = auth.uid() and terms_accepted_at is not null) then
    insert into consents(user_id, kind, version, accepted) values (auth.uid(), 'terms', private.setting('terms_version') #>> '{}', true);
    update profiles set terms_version = private.setting('terms_version') #>> '{}', terms_accepted_at = clock_timestamp() where id = auth.uid();
  end if;
  if c.commercial_status in ('none','rejected') then
    update companies set commercial_status = 'pending', commercial_requested_at = clock_timestamp(), commercial_note = null where id = me;
  end if;
  perform private.try_auto_approve(me);
  return (select commercial_status from companies where id = me);
end $$;

-- starea completă a înregistrării pentru utilizatorul curent (un singur apel din interfață)
create or replace function public.my_onboarding() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare pr profiles; c companies; steps jsonb := '[]'; s text; req text[]; all_steps text[] := array['terms','email','phone','registry','representative','representation','licence','cmr'];
        acct company_bank_accounts; cl company_claims;
begin
  if auth.uid() is null then return null; end if;
  select * into pr from profiles where id = auth.uid();
  select * into c from companies where id = pr.company_id;
  select * into cl from company_claims where user_id = auth.uid() order by created_at desc limit 1;
  if c.id is not null then
    req := private.required_steps(c.id);
    foreach s in array all_steps loop
      if s = any(req) or s = 'phone' then
        steps := steps || jsonb_build_object('key', s, 'required', s = any(req), 'status', private.step_status(c.id, s));
      end if;
    end loop;
    select * into acct from company_bank_accounts where company_id = c.id and status <> 'inlocuit' order by created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'profile', jsonb_build_object('first_name', pr.first_name, 'last_name', pr.last_name, 'phone', pr.phone,
                                  'email_verified', pr.email_verified_at is not null, 'phone_verified', pr.phone_verified_at is not null,
                                  'has_password', pr.has_password, 'terms_version', pr.terms_version, 'terms_accepted_at', pr.terms_accepted_at),
    'company', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'country', c.vat_country, 'cui', c.cui,
                                  'reg_com', c.reg_com, 'registered_address', c.registered_address, 'legal_data', c.legal_data,
                                  'commercial_status', c.commercial_status, 'commercial_note', c.commercial_note,
                                  'financial_status', c.financial_status, 'blocked', c.blocked) end,
    'steps', steps,
    'claim', case when cl.id is null then null else jsonb_build_object('status', cl.status, 'company_name', (select name from companies where id = cl.company_id), 'note', cl.note) end,
    'bank', case when acct.id is null then null else jsonb_build_object('iban_masked', left(acct.iban, 4) || ' •••• ' || right(acct.iban, 4), 'holder', acct.holder_name, 'status', acct.status, 'created_at', acct.created_at) end,
    'sms_enabled', coalesce(private.setting('sms_enabled'), 'false'::jsonb) = 'true'::jsonb,
    'terms_version', private.setting('terms_version') #>> '{}',
    'unread_notifications', (select count(*) from notifications where user_id = auth.uid() and read_at is null),
    'draft', (select jsonb_build_object('step', step, 'data', data, 'updated_at', updated_at) from onboarding_drafts where user_id = auth.uid())
  );
end $$;

-- ---------- etapa 3: IBAN (format + control; titularul doar printr-un serviciu autorizat) ----------
create or replace function public.set_company_iban(p_iban text, p_holder text) returns jsonb language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); s text := upper(regexp_replace(coalesce(p_iban,''), '\s', '', 'g')); prev company_bank_accounts; a company_bank_accounts;
begin
  perform private.assert_recent_auth(10);
  perform private.rate_limit('iban_change', 5, interval '1 day');
  if not private.iban_valid(s) then raise exception 'IBAN invalid (verifică formatul și cifrele de control).' using errcode = '22023'; end if;
  perform private.assert_clean(p_holder, 'titular', 140);
  if char_length(btrim(coalesce(p_holder,''))) < 2 then raise exception 'Completează titularul contului.'; end if;
  select * into prev from company_bank_accounts where company_id = me and status <> 'inlocuit' for update;
  if found and prev.iban = s and prev.holder_name = btrim(p_holder) then
    return jsonb_build_object('status', prev.status, 'iban_masked', left(prev.iban, 4) || ' •••• ' || right(prev.iban, 4));
  end if;
  if found then
    update company_bank_accounts set status = 'inlocuit', replaced_at = clock_timestamp() where id = prev.id;
    update company_verifications set status = 'superseded' where company_id = me and kind = 'iban_holder' and status in ('verified','manual_review','pending');
    perform private.signal(me, auth.uid(), 'iban_changed', 1, jsonb_build_object('old', left(prev.iban, 4) || '…' || right(prev.iban, 4), 'new', left(s, 4) || '…' || right(s, 4)));
    perform private.notify_company(me, 'iban_changed', 'IBAN-ul firmei a fost schimbat',
      'Plățile către noul cont sunt blocate până la verificarea titularului. Dacă nu ai făcut tu schimbarea, contactează imediat administratorul.', '#/activare');
  end if;
  insert into company_bank_accounts(company_id, iban, holder_name, created_by) values (me, s, btrim(p_holder), auth.uid()) returning * into a;
  update companies set financial_status = 'iban_unverified', iban_verified = false where id = me;
  return jsonb_build_object('status', a.status, 'iban_masked', left(a.iban, 4) || ' •••• ' || right(a.iban, 4));
end $$;

-- plățile se pot crea doar către un cont cu titular verificat de un serviciu autorizat (nicio cale din interfață nu marchează „verificat”)
create or replace function private.guard_payout() returns trigger language plpgsql security definer set search_path = public, private as $$
declare a company_bank_accounts;
begin
  select * into a from company_bank_accounts where id = new.bank_account_id;
  if not found or a.company_id <> new.company_id or a.status <> 'verificat' or a.provider is null then
    raise exception 'Plată blocată: contul bancar nu are titularul verificat de un serviciu autorizat.' using errcode = '42501';
  end if;
  if exists (select 1 from companies where id = new.company_id and (blocked or commercial_status <> 'approved')) then
    raise exception 'Plată blocată: firma nu este activă.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_payout on payouts;
create trigger guard_payout before insert or update on payouts for each row execute function private.guard_payout();

-- modificarea datelor firmei (denumire, telefon, țară, contact) cere autentificare recentă; schimbarea telefonului e semnalată
create or replace function private.guard_company_write() returns trigger language plpgsql set search_path = public, private as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.name is distinct from old.name and (old.cui_verified or old.vies_verified) then
    raise exception 'Denumirea nu se poate schimba după verificarea oficială. Contactează administratorul.' using errcode = '42501';
  end if;
  if (new.name, new.phone, new.country, new.contact_name) is distinct from (old.name, old.phone, old.country, old.contact_name) then
    perform private.assert_recent_auth(15);
  end if;
  return new;
end $$;
-- semnalul pentru schimbarea telefonului se scrie DUPĂ actualizare (scorul de risc modifică același rând)
create or replace function private.company_phone_signal() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is not null then
    perform private.signal(new.id, auth.uid(), 'company_phone_changed', 1, jsonb_build_object('at', now()));
  end if;
  return null;
end $$;
drop trigger if exists company_phone_signal on companies;
create trigger company_phone_signal after update of phone on companies for each row when (old.phone is distinct from new.phone) execute function private.company_phone_signal();

-- titularul IBAN nu se mai verifică manual (cere serviciu autorizat); celelalte cereri manuale rămân
create or replace function public.request_verification(p_kind verification_kind, p_data jsonb) returns company_verifications
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); v company_verifications; k text;
begin
  perform private.rate_limit('verification_request', 20, interval '1 day');
  if p_kind in ('cui_anaf','vies') then raise exception 'CUI și VIES se verifică automat (butonul „Verifică la ANAF / VIES”)'; end if;
  if p_kind = 'iban_holder' then raise exception 'Titularul contului bancar se verifică doar printr-un serviciu autorizat (încă neconfigurat).'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Date lipsă'; end if;
  for k in select jsonb_object_keys(p_data) loop perform private.assert_clean(p_data->>k, k, 300); end loop;
  insert into company_verifications(company_id, kind, status, method, source, submitted, requested_by, valid_until, limit_eur)
    values (me, p_kind, 'manual_review', 'manual', 'declarație firmă + document, în așteptarea revizuirii admin', p_data, auth.uid(),
            nullif(p_data->>'valid_until','')::date, nullif(p_data->>'limit_eur','')::numeric)
    returning * into v;
  return v;
end $$;

-- ---------- documente expirate: marcate zilnic + notificare + semnal ----------
create or replace function private.expire_verifications() returns int language plpgsql security definer set search_path = public, private as $$
declare r record; n int := 0;
begin
  for r in update company_verifications set status = 'expired'
            where status = 'verified' and valid_until is not null and valid_until < current_date
            returning company_id, kind, valid_until loop
    n := n + 1;
    perform private.signal(r.company_id, null, 'document_expired', 1, jsonb_build_object('kind', r.kind, 'valid_until', r.valid_until));
    perform private.notify_company(r.company_id, 'document_expired', 'Un document a expirat',
      'Documentul „' || r.kind || '” a expirat la ' || to_char(r.valid_until, 'DD.MM.YYYY') || '. Încarcă unul valabil din „Activare cont”.', '#/activare');
    perform private.recompute_company(r.company_id);
  end loop;
  return n;
end $$;
do $$ begin
  perform cron.unschedule('bursa-expire-docs') where exists (select 1 from cron.job where jobname = 'bursa-expire-docs');
  perform cron.schedule('bursa-expire-docs', '10 1 * * *', 'select private.expire_verifications()');
exception when others then raise notice 'pg_cron indisponibil: %', sqlerrm; end $$;

-- ---------- notificări ----------
create or replace function public.mark_notifications_read() returns void language sql security definer set search_path = public, private as $$
  update notifications set read_at = clock_timestamp() where user_id = auth.uid() and read_at is null $$;

-- ---------- GDPR ----------
create or replace function public.my_data_export() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare uid uuid := auth.uid(); cid uuid := private.my_company_id();
begin
  if uid is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  return jsonb_build_object(
    'generat_la', now(),
    'cont', (select jsonb_build_object('email', email, 'creat', created_at) from auth.users where id = uid),
    'profil', (select to_jsonb(p) - 'is_admin' from profiles p where id = uid),
    'consimtaminte', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from consents x where user_id = uid),
    'firma', (select to_jsonb(c) - 'risk_factors' - 'risk_score' from companies c where id = cid),
    'verificari', (select coalesce(jsonb_agg(jsonb_build_object('tip', kind, 'stare', status, 'sursa', source, 'data', created_at, 'declarat', submitted)), '[]') from company_verifications where company_id = cid),
    'cont_bancar', (select coalesce(jsonb_agg(jsonb_build_object('iban', iban, 'titular', holder_name, 'stare', status, 'data', created_at)), '[]') from company_bank_accounts where company_id = cid),
    'mesaje_private_trimise', (select count(*) from conversation_messages where sender_user_id = uid),
    'notificari', (select coalesce(jsonb_agg(jsonb_build_object('titlu', title, 'data', created_at)), '[]') from notifications where user_id = uid),
    'cereri_gdpr', (select coalesce(jsonb_agg(jsonb_build_object('tip', kind, 'stare', status, 'data', created_at)), '[]') from gdpr_requests where user_id = uid)
  );
end $$;
create or replace function public.request_gdpr(p_kind text, p_note text default null) returns uuid language plpgsql security definer set search_path = public, private as $$
declare id uuid;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  perform private.rate_limit('gdpr_request', 3, interval '1 day');
  if p_kind not in ('export','delete','rectify') then raise exception 'Tip de cerere invalid'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  insert into gdpr_requests(user_id, kind, note) values (auth.uid(), p_kind, p_note) returning gdpr_requests.id into id;
  return id;
end $$;

-- ---------- administrare ----------
create or replace function public.admin_set_commercial_status(p_company uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
declare old text;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_status not in ('approved','rejected','suspended','pending') then raise exception 'Stare invalidă'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  select commercial_status into old from companies where id = p_company for update;
  if not found then raise exception 'Firma nu există'; end if;
  update companies set commercial_status = p_status, commercial_note = p_note, commercial_decided_at = clock_timestamp(), commercial_decided_by = auth.uid() where id = p_company;
  if p_status in ('suspended','rejected') then
    update bids set status = 'retrasa' where carrier_company_id = p_company and status in ('activa','contraoferta');
    update proxy_bids set active = false where carrier_company_id = p_company;
  end if;
  perform private.notify_company(p_company, 'commercial_' || p_status,
    case p_status when 'approved' then 'Contul firmei a fost activat' when 'rejected' then 'Cererea de activare a fost respinsă'
                  when 'suspended' then 'Contul firmei a fost suspendat' else 'Contul firmei necesită verificări suplimentare' end,
    coalesce(p_note, case p_status when 'approved' then 'Poți publica mărfuri, licita, rezerva și trimite mesaje.' else 'Vezi detaliile în „Activare cont”.' end), '#/activare');
end $$;

create or replace function public.admin_resolve_claim(p_claim uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
declare cl company_claims;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  update company_claims set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = clock_timestamp(), note = p_note
   where id = p_claim and status = 'review' returning * into cl;
  if not found then raise exception 'Revendicarea nu e în revizuire'; end if;
  if p_approve then
    update profiles set company_id = cl.company_id where id = cl.user_id and company_id is null;
    insert into notifications(user_id, company_id, kind, title, body, link) values (cl.user_id, cl.company_id, 'claim_approved', 'Ai fost asociat firmei', 'Contul tău a fost legat de firmă.', '#/activare');
  else
    insert into notifications(user_id, kind, title, body) values (cl.user_id, 'claim_rejected', 'Asocierea cu firma a fost respinsă', p_note);
  end if;
end $$;

create or replace function public.admin_resolve_signal(p_id bigint, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_status not in ('dismissed','confirmed') then raise exception 'Stare invalidă'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  update fraud_signals set status = p_status, note = p_note, resolved_by = auth.uid(), resolved_at = clock_timestamp() where id = p_id;
end $$;

create or replace function public.admin_onboarding_queue() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(x order by x->>'requested_at'), '[]') from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'country', c.vat_country, 'cui', c.cui, 'risk', c.risk_score,
               'status', c.commercial_status, 'note', c.commercial_note, 'requested_at', c.commercial_requested_at,
               'steps', (select jsonb_object_agg(s, private.step_status(c.id, s)) from unnest(private.required_steps(c.id)) s),
               'open_signals', (select count(*) from fraud_signals f where f.company_id = c.id and f.status = 'open')) x
        from companies c where c.commercial_status in ('pending','suspended') and not c.is_demo) q),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', cl.id, 'company', co.name, 'company_id', co.id, 'email', u.email, 'submitted', cl.submitted, 'created_at', cl.created_at) order by cl.created_at), '[]')
               from company_claims cl join companies co on co.id = cl.company_id join auth.users u on u.id = cl.user_id where cl.status = 'review'),
    'signals', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'company', co.name, 'company_id', f.company_id, 'kind', f.kind, 'severity', f.severity, 'details', f.details, 'created_at', f.created_at) order by f.created_at desc), '[]')
               from fraud_signals f left join companies co on co.id = f.company_id where f.status = 'open'),
    'gdpr', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'email', u.email, 'kind', g.kind, 'note', g.note, 'created_at', g.created_at) order by g.created_at), '[]')
               from gdpr_requests g join auth.users u on u.id = g.user_id where g.status = 'open'),
    'outbox_pending', (select count(*) from email_outbox where status in ('queued','neconfigurat'))
  );
end $$;

-- ---------- permisiuni ----------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_company_id(), private.my_company_type(), private.is_admin(), private.is_conv_participant(uuid) to authenticated;
-- folosite de trigger-ul (non-definer) guard_company_write, care rulează cu rolul utilizatorului; schema private nu e expusă prin API
grant execute on function private.assert_recent_auth(int), private.recent_auth(int) to authenticated;
revoke execute on function public.register_company_quick(company_type, text, text, text, text, text, text, text, jsonb, text, text),
  public.mark_email_verified(), public.mark_phone_verified(), public.set_has_password(boolean), public.save_onboarding_draft(text, jsonb),
  public.request_commercial_activation(), public.my_onboarding(), public.set_company_iban(text, text), public.mark_notifications_read(),
  public.my_data_export(), public.request_gdpr(text, text), public.admin_set_commercial_status(uuid, text, text),
  public.admin_resolve_claim(uuid, boolean, text), public.admin_resolve_signal(bigint, text, text), public.admin_onboarding_queue(),
  public.request_verification(verification_kind, jsonb), public.load_contact(uuid) from public, anon;
grant execute on function public.register_company_quick(company_type, text, text, text, text, text, text, text, jsonb, text, text),
  public.mark_email_verified(), public.mark_phone_verified(), public.set_has_password(boolean), public.save_onboarding_draft(text, jsonb),
  public.request_commercial_activation(), public.my_onboarding(), public.set_company_iban(text, text), public.mark_notifications_read(),
  public.my_data_export(), public.request_gdpr(text, text), public.admin_set_commercial_status(uuid, text, text),
  public.admin_resolve_claim(uuid, boolean, text), public.admin_resolve_signal(bigint, text, text), public.admin_onboarding_queue(),
  public.request_verification(verification_kind, jsonb) to authenticated;
grant execute on function public.load_contact(uuid) to anon, authenticated;   -- pentru anonimi întoarce 0 rânduri
