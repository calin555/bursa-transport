-- =====================================================================================================
-- Centrul de incidente: incidente de plată și de transport asociate comenzilor (curse atribuite = bookings).
--
-- Principii (vezi docs/INCIDENTE.md):
--  • raportează DOAR firmele implicate în comandă, cu dovezi (cel puțin un document; la plată, factura);
--  • incidentele sunt confidențiale: le văd doar cele două firme și administratorii; firma reclamată le vede
--    abia după trimitere (ciorna raportorului rămâne privată);
--  • nimic nu se confirmă automat: analiza automată doar semnalează și propune; decizia e a unui administrator;
--  • drept la răspuns (termen implicit 72 h), contestare cu dovezi, contestarea deciziei, cerere de corectare;
--  • scorul public se calculează DOAR din incidente confirmate + istoricul real de curse, cu formulă publică,
--    fără sume exacte, documente, descrieri sau nume ale altor firme;
--  • sancțiuni proporționale: avertisment automat la confirmare; restricțiile și suspendarea sunt doar PROPUSE
--    de sistem și se aplică numai după aprobarea unui administrator;
--  • istoric complet (incident_events, imuabil) + audit_log.
-- Toate scrierile trec prin funcțiile RPC de mai jos (SECURITY DEFINER, search_path explicit, auth.uid()).
-- =====================================================================================================

insert into private.app_settings(key, value) values
  ('incident_response_hours', '72'),
  ('incident_appeal_days', '7')
on conflict (key) do nothing;

create sequence if not exists public.incident_ref_seq;
revoke all on sequence public.incident_ref_seq from public, anon, authenticated;

-- ---------- tabele ----------
create table if not exists public.incidents (
  id                     uuid primary key default gen_random_uuid(),
  ref                    text not null unique default ('INC-' || to_char(clock_timestamp(), 'YYYY') || '-' || lpad(nextval('public.incident_ref_seq')::text, 6, '0')),
  load_id                uuid not null references public.loads(id) on delete restrict,
  booking_id             uuid references public.bookings(id) on delete set null,
  reporter_company_id    uuid not null references public.companies(id) on delete restrict,
  respondent_company_id  uuid not null references public.companies(id) on delete restrict,
  reporter_cui           text,
  respondent_cui         text,
  reported_by            uuid,
  kind                   text not null check (kind in ('neplata','plata_partiala','intarziere_plata','marfa_deteriorata','marfa_lipsa',
                                                         'neprezentare','intarziere_transport','anulare_nejustificata','documente_lipsa','alt')),
  category               text not null check (category in ('plata','transport')),
  description            text not null check (char_length(description) between 20 and 4000),
  invoice_number         text check (char_length(invoice_number) <= 60),
  invoice_date           date,
  due_date               date,
  amount_eur             numeric(12,2) check (amount_eur is null or (amount_eur > 0 and amount_eur <= 10000000)),
  amount_paid_eur        numeric(12,2) not null default 0 check (amount_paid_eur >= 0),
  status                 text not null default 'raportat'
                         check (status in ('raportat','in_verificare','asteapta_raspuns','contestat','in_mediere','confirmat','rezolvat','respins','in_recuperare')),
  submitted_at           timestamptz,
  response_hours         int not null default 72 check (response_hours between 24 and 720),
  response_due_at        timestamptz,
  responded_at           timestamptz,
  response_kind          text check (response_kind in ('contest','recunoaste','platit')),
  decision               text check (decision in ('confirmat','respins','retras')),
  decision_note          text,
  decided_at             timestamptz,
  decided_by             uuid,
  confirmed_at           timestamptz,
  appeal_until           timestamptz,
  appealed_at            timestamptz,
  appealed_by_company    uuid references public.companies(id),
  appeal_reason          text,
  resolved_at            timestamptz,
  resolution             text,
  created_at             timestamptz not null default clock_timestamp(),
  updated_at             timestamptz not null default clock_timestamp(),
  check (reporter_company_id <> respondent_company_id)
);
create index if not exists incidents_load_idx on public.incidents(load_id);
create index if not exists incidents_reporter_idx on public.incidents(reporter_company_id);
create index if not exists incidents_respondent_idx on public.incidents(respondent_company_id, status);
create index if not exists incidents_status_idx on public.incidents(status, response_due_at);

create table if not exists public.incident_documents (
  id           uuid primary key default gen_random_uuid(),
  incident_id  uuid not null references public.incidents(id) on delete cascade,
  company_id   uuid references public.companies(id),          -- null = încărcat de un administrator
  uploaded_by  uuid,
  kind         text not null check (kind in ('factura','comanda','contract','cmr','foto','dovada_plata','corespondenta','alt')),
  storage_path text not null unique,
  file_name    text not null,
  mime         text not null,
  size_bytes   int not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default clock_timestamp()
);
create index if not exists incident_docs_incident_idx on public.incident_documents(incident_id);
create index if not exists incident_docs_sha_idx on public.incident_documents(sha256);

create table if not exists public.incident_messages (
  id                 bigint generated always as identity primary key,
  incident_id        uuid not null references public.incidents(id) on delete cascade,
  author_company_id  uuid references public.companies(id),     -- null = administrator
  author_user        uuid,
  from_admin         boolean not null default false,
  audience           text not null default 'toti' check (audience in ('toti','admin','raportor','reclamat')),
  body               text not null check (char_length(body) between 1 and 4000),
  created_at         timestamptz not null default clock_timestamp()
);
create index if not exists incident_messages_incident_idx on public.incident_messages(incident_id, created_at);

create table if not exists public.incident_events (
  id            bigint generated always as identity primary key,
  incident_id   uuid not null references public.incidents(id) on delete cascade,
  at            timestamptz not null default clock_timestamp(),
  actor_user    uuid,
  actor_company uuid,
  actor_role    text not null check (actor_role in ('raportor','reclamat','admin','sistem')),
  event         text not null,
  from_status   text,
  to_status     text,
  details       jsonb not null default '{}',
  visible_to_parties boolean not null default true
);
create index if not exists incident_events_incident_idx on public.incident_events(incident_id, at);

create table if not exists public.incident_analysis (
  incident_id  uuid primary key references public.incidents(id) on delete cascade,
  analysis     jsonb not null,
  analyzed_at  timestamptz not null default clock_timestamp()
);

create table if not exists public.company_sanctions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  incident_id   uuid references public.incidents(id) on delete set null,
  level         text not null check (level in ('avertisment','restrictie_publicare','restrictie_licitare','suspendare')),
  status        text not null check (status in ('propusa','activa','ridicata','respinsa')),
  reason        text not null check (char_length(reason) between 5 and 1000),
  proposed_by   text not null check (proposed_by in ('sistem','admin')),
  created_at    timestamptz not null default clock_timestamp(),
  decided_by    uuid,
  decided_at    timestamptz,
  lifted_at     timestamptz,
  lift_reason   text
);
create index if not exists company_sanctions_company_idx on public.company_sanctions(company_id, status);

-- istoricul e imuabil
drop trigger if exists incident_events_immutable on public.incident_events;
create trigger incident_events_immutable before update or delete on public.incident_events for each row execute function private.forbid_change();
drop trigger if exists incident_messages_immutable on public.incident_messages;
create trigger incident_messages_immutable before update on public.incident_messages for each row execute function private.forbid_change();
drop trigger if exists incident_documents_immutable on public.incident_documents;
create trigger incident_documents_immutable before update on public.incident_documents for each row execute function private.forbid_change();
-- jurnalul general de audit
drop trigger if exists audit_incidents on public.incidents;
create trigger audit_incidents after insert or update or delete on public.incidents for each row execute function private.audit();
drop trigger if exists audit_company_sanctions on public.company_sanctions;
create trigger audit_company_sanctions after insert or update or delete on public.company_sanctions for each row execute function private.audit();

create or replace function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;
drop trigger if exists incidents_touch on public.incidents;
create trigger incidents_touch before update on public.incidents for each row execute function private.touch_updated_at();

-- ---------- ajutoare ----------
-- rolul firmei mele în incident: 'raportor' | 'reclamat' | null (reclamatul nu vede ciorna nesubmisă)
create or replace function private.incident_role(p_incident uuid) returns text
language sql stable security definer set search_path = public, private as $$
  select case when i.reporter_company_id = private.my_company_id() then 'raportor'
              when i.respondent_company_id = private.my_company_id() and i.submitted_at is not null then 'reclamat' end
  from incidents i where i.id = p_incident
$$;
revoke all on function private.incident_role(uuid) from public, anon;
grant execute on function private.incident_role(uuid) to authenticated;

create or replace function private.incident_status_label(p text) returns text language sql immutable set search_path = '' as $$
  select case p when 'raportat' then 'Raportat' when 'in_verificare' then 'În verificare' when 'asteapta_raspuns' then 'Așteaptă răspuns'
    when 'contestat' then 'Contestat' when 'in_mediere' then 'În mediere' when 'confirmat' then 'Confirmat' when 'rezolvat' then 'Rezolvat'
    when 'respins' then 'Respins' when 'in_recuperare' then 'În recuperare' else p end
$$;
create or replace function private.incident_kind_label(p text) returns text language sql immutable set search_path = '' as $$
  select case p when 'neplata' then 'Neplată' when 'plata_partiala' then 'Plată parțială' when 'intarziere_plata' then 'Întârziere la plată'
    when 'marfa_deteriorata' then 'Marfă deteriorată' when 'marfa_lipsa' then 'Marfă lipsă' when 'neprezentare' then 'Neprezentare la încărcare'
    when 'intarziere_transport' then 'Întârziere transport' when 'anulare_nejustificata' then 'Anulare nejustificată'
    when 'documente_lipsa' then 'Documente lipsă' else 'Alt incident' end
$$;

create or replace function private.incident_log(p_incident uuid, p_role text, p_event text, p_from text, p_to text,
                                                 p_details jsonb default '{}', p_public boolean default true) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  insert into incident_events(incident_id, actor_user, actor_company, actor_role, event, from_status, to_status, details, visible_to_parties)
  values (p_incident, auth.uid(), case when p_role in ('raportor','reclamat') then private.my_company_id() end, p_role, p_event, p_from, p_to,
          coalesce(p_details, '{}'), p_public);
end $$;
revoke all on function private.incident_log(uuid, text, text, text, text, jsonb, boolean) from public, anon, authenticated;

-- notificare către administratori (clopoțel + email, dacă nu l-au oprit)
create or replace function private.incident_notify_admins(p_incident uuid, p_title text, p_body text, p_dedupe text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare u record; prov jsonb := private.setting('email_provider');
begin
  for u in select p.id, au.email, coalesce(p.email_notifications, true) as want_email
             from profiles p join auth.users au on au.id = p.id where p.is_admin loop
    begin
      insert into notifications(user_id, kind, title, body, link, dedupe_key)
        values (u.id, 'incident_admin', p_title, p_body, '#/incidente/' || p_incident,
                case when p_dedupe is null then null else p_dedupe || ':' || u.id end);
    exception when unique_violation then continue;
    end;
    if u.want_email and u.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (u.id, u.email, 'CargoBursa: ' || p_title, coalesce(p_body, ''),
                case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
  end loop;
end $$;
revoke all on function private.incident_notify_admins(uuid, text, text, text) from public, anon, authenticated;

create or replace function private.incident_notify(p_incident uuid, p_target text, p_title text, p_body text, p_dedupe text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare i incidents;
begin
  select * into i from incidents where id = p_incident;
  if not found then return; end if;
  if p_target in ('raportor','ambele') then
    perform private.notify_company(i.reporter_company_id, 'incident', p_title, p_body, '#/incidente/' || i.id,
                                   case when p_dedupe is null then null else p_dedupe || ':r' end);
  end if;
  if p_target in ('reclamat','ambele') and i.submitted_at is not null then
    perform private.notify_company(i.respondent_company_id, 'incident', p_title, p_body, '#/incidente/' || i.id,
                                   case when p_dedupe is null then null else p_dedupe || ':c' end);
  end if;
end $$;
revoke all on function private.incident_notify(uuid, text, text, text, text) from public, anon, authenticated;

revoke all on function private.incident_status_label(text), private.incident_kind_label(text) from public, anon, authenticated;

-- ---------- analiza automată (asistent): semnalează, NU decide ----------
create or replace function private.incident_analyze(p_incident uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  i incidents; l loads; b bookings; findings jsonb := '[]'; dups jsonb := '[]'; sugg jsonb := '[]';
  outstanding numeric; overdue int; delivered timestamptz; agreed_due date; n_docs int; n_resp_docs int;
  has_invoice boolean; has_cmr boolean; has_pay_proof boolean; prior int; res jsonb;
begin
  select * into i from incidents where id = p_incident;
  if not found then return null; end if;
  select * into l from loads where id = i.load_id;
  select * into b from bookings where load_id = i.load_id;
  delivered := coalesce(b.delivered_at, (select max(e.at) from load_status_events e where e.load_id = i.load_id and e.status = 'livrat'));
  outstanding := case when i.amount_eur is null then null else greatest(i.amount_eur - i.amount_paid_eur, 0) end;
  overdue := case when i.due_date is null or coalesce(outstanding, 0) <= 0 then 0
                  else greatest((coalesce(i.resolved_at::date, current_date) - i.due_date), 0) end;
  if l.payment_terms_days is not null and coalesce(i.invoice_date, delivered::date) is not null then
    agreed_due := coalesce(i.invoice_date, delivered::date) + l.payment_terms_days;
  end if;
  select count(*), count(*) filter (where company_id = i.respondent_company_id),
         bool_or(kind = 'factura' and company_id = i.reporter_company_id), bool_or(kind = 'cmr'),
         bool_or(kind = 'dovada_plata')
    into n_docs, n_resp_docs, has_invoice, has_cmr, has_pay_proof
    from incident_documents where incident_id = i.id;

  -- documente
  if n_docs = 0 then
    findings := findings || jsonb_build_object('nivel','problema','cod','fara_dovezi','text','Nu există niciun document atașat. Incidentul nu poate fi evaluat fără dovezi.');
  end if;
  if i.category = 'plata' and not coalesce(has_invoice, false) then
    findings := findings || jsonb_build_object('nivel','problema','cod','fara_factura','text','Lipsește factura emisă de raportor.');
  end if;
  if i.category = 'plata' and not coalesce(has_cmr, false) then
    findings := findings || jsonb_build_object('nivel','atentie','cod','fara_cmr','text','Lipsește CMR-ul semnat (dovada livrării).');
  end if;
  if i.amount_paid_eur > 0 and not coalesce(has_pay_proof, false) then
    findings := findings || jsonb_build_object('nivel','info','cod','plata_partiala_fara_dovada','text','Se declară o plată parțială, dar nu există dovadă de plată atașată.');
  end if;
  -- concordanța cu comanda
  if i.category = 'plata' and b.price_eur is not null and i.amount_eur is not null
     and abs(i.amount_eur - b.price_eur) > greatest(b.price_eur * 0.10, 50) then
    findings := findings || jsonb_build_object('nivel','atentie','cod','suma_diferita',
      'text', format('Suma facturată (%s €) diferă cu peste 10%% de prețul atribuit în platformă (%s €). Poate include TVA, taxe sau servicii suplimentare – de verificat.', i.amount_eur, b.price_eur));
  end if;
  if i.category = 'plata' and l.status <> 'livrat' then
    findings := findings || jsonb_build_object('nivel','atentie','cod','nelivrat','text','Cursa nu este marcată „Livrat” în platformă.');
  end if;
  if i.invoice_date is not null and delivered is not null and i.invoice_date < delivered::date then
    findings := findings || jsonb_build_object('nivel','info','cod','factura_inainte_livrare','text','Factura are data anterioară livrării marcate în platformă.');
  end if;
  if i.invoice_date is not null and i.due_date is not null and i.due_date < i.invoice_date then
    findings := findings || jsonb_build_object('nivel','problema','cod','scadenta_invalida','text','Scadența declarată este înaintea datei facturii.');
  end if;
  if agreed_due is not null and i.due_date is not null and i.due_date < agreed_due then
    findings := findings || jsonb_build_object('nivel','atentie','cod','scadenta_devreme',
      'text', format('Scadența declarată (%s) este mai devreme decât termenul de plată din anunț (%s zile → %s).', i.due_date, l.payment_terms_days, agreed_due));
  end if;
  if i.due_date is not null and i.due_date > current_date and i.category = 'plata' and i.kind <> 'plata_partiala' then
    findings := findings || jsonb_build_object('nivel','problema','cod','nescadent','text','Factura nu este încă scadentă.');
  end if;
  -- duplicate
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'ref', d.ref, 'motiv', d.motiv)), '[]') into dups from (
    select x.id, x.ref, 'aceeași cursă' as motiv from incidents x where x.load_id = i.load_id and x.id <> i.id
    union
    select x.id, x.ref, 'aceeași factură' from incidents x
     where i.invoice_number is not null and x.id <> i.id and x.respondent_company_id = i.respondent_company_id
       and lower(btrim(x.invoice_number)) = lower(btrim(i.invoice_number))
    union
    select x.id, x.ref, 'același document atașat' from incident_documents d1
      join incident_documents d2 on d2.sha256 = d1.sha256 and d2.incident_id <> d1.incident_id
      join incidents x on x.id = d2.incident_id
     where d1.incident_id = i.id and d1.sha256 is not null
  ) d;
  if jsonb_array_length(dups) > 0 then
    findings := findings || jsonb_build_object('nivel','atentie','cod','posibil_duplicat','text','Există incidente posibil duplicate – verifică înainte de decizie.');
  end if;
  -- context (nu probă): istoricul confirmat al firmei reclamate
  select count(*) into prior from incidents x where x.respondent_company_id = i.respondent_company_id and x.id <> i.id and x.confirmed_at is not null;

  -- propuneri pentru administrator
  if i.submitted_at is not null and i.responded_at is null and i.response_due_at is not null and i.response_due_at < clock_timestamp() then
    sugg := sugg || to_jsonb('Firma reclamată nu a răspuns în termen. Lipsa răspunsului nu dovedește vreo vină: verifică dovezile și, dacă e nevoie, contactează firma.'::text);
  end if;
  if i.response_kind = 'platit' then
    sugg := sugg || to_jsonb('Firma reclamată declară că a plătit: cere raportorului confirmarea încasării; dacă o confirmă, marchează „Rezolvat”.'::text);
  end if;
  if i.response_kind = 'recunoaste' then
    sugg := sugg || to_jsonb('Datoria este recunoscută: propune un plan de plată în mediere; confirmă incidentul doar dacă nu se respectă.'::text);
  end if;
  if exists (select 1 from jsonb_array_elements(findings) f where f->>'nivel' = 'problema') then
    sugg := sugg || to_jsonb('Dosarul are probleme de fond (vezi mai sus): cere documentele lipsă înainte de orice decizie.'::text);
  elsif i.response_kind = 'contest' then
    sugg := sugg || to_jsonb('Dosar contestat: compară dovezile ambelor părți; mediere recomandată înainte de decizie.'::text);
  elsif i.category = 'plata' and coalesce(outstanding, 0) > 0 and overdue > 0 then
    sugg := sugg || to_jsonb(format('Dovezi complete, %s zile întârziere, %s € restanți: dacă răspunsul firmei nu le infirmă, poate fi confirmat după verificare umană.', overdue, outstanding));
  end if;
  if jsonb_array_length(sugg) = 0 then
    sugg := sugg || to_jsonb('Așteaptă răspunsul firmei reclamate și verifică documentele.'::text);
  end if;

  res := jsonb_build_object(
    'zile_intarziere', overdue, 'suma_restanta', outstanding, 'scadenta_contractuala', agreed_due,
    'livrat_la', delivered, 'pret_comanda', b.price_eur, 'documente', n_docs, 'documente_reclamat', n_resp_docs,
    'incidente_confirmate_anterior', prior, 'constatari', findings, 'duplicate', dups, 'propuneri', sugg,
    'avertisment', 'Analiză automată orientativă. Nu stabilește vinovăția; decizia aparține administratorului, după verificarea dovezilor și a răspunsului.');
  insert into incident_analysis(incident_id, analysis, analyzed_at) values (i.id, res, clock_timestamp())
    on conflict (incident_id) do update set analysis = excluded.analysis, analyzed_at = excluded.analyzed_at;
  return res;
end $$;
revoke all on function private.incident_analyze(uuid) from public, anon, authenticated;

-- ---------- scor de încredere (public, transparent) ----------
create or replace function public.company_trust(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare
  delivered int; open_pay int; open_tr int; res_pay int; res_tr int; severe int; score int; lvl text; avg_overdue numeric; warn boolean;
begin
  if p_company is null then return null; end if;
  select count(*) into delivered from bookings b join loads l on l.id = b.load_id
   where (b.shipper_company_id = p_company or b.carrier_company_id = p_company) and l.status = 'livrat';
  select count(*) filter (where category = 'plata' and status in ('confirmat','in_recuperare')),
         count(*) filter (where category = 'transport' and status in ('confirmat','in_recuperare')),
         count(*) filter (where category = 'plata' and status = 'rezolvat'),
         count(*) filter (where category = 'transport' and status = 'rezolvat'),
         count(*) filter (where category = 'plata' and status in ('confirmat','in_recuperare') and due_date < current_date - 60),
         avg(greatest(coalesce(resolved_at::date, current_date) - due_date, 0)) filter (where category = 'plata' and due_date is not null)
    into open_pay, open_tr, res_pay, res_tr, severe, avg_overdue
    from incidents
   where respondent_company_id = p_company and confirmed_at is not null and confirmed_at > clock_timestamp() - interval '24 months';
  if delivered < 3 and open_pay + open_tr + res_pay + res_tr = 0 then
    score := null; lvl := 'insuficient';
  else
    score := greatest(0, least(100, 100 - 20 * open_pay - 12 * open_tr - 6 * res_pay - 3 * res_tr - 10 * severe));
    lvl := case when score >= 80 then 'bun' when score >= 60 then 'atentie' else 'risc' end;
  end if;
  select exists (select 1 from company_sanctions s where s.company_id = p_company and s.status = 'activa' and s.level <> 'avertisment') into warn;
  return jsonb_build_object(
    'scor', score, 'nivel', lvl, 'curse_livrate', delivered,
    'incidente_plata_confirmate_nerezolvate', open_pay, 'incidente_transport_confirmate_nerezolvate', open_tr,
    'incidente_rezolvate_dupa_confirmare', res_pay + res_tr,
    'intarziere_medie_plata', case when avg_overdue is null then null when avg_overdue <= 15 then 'sub 15 zile'
                                   when avg_overdue <= 30 then '15–30 de zile' when avg_overdue <= 60 then '30–60 de zile' else 'peste 60 de zile' end,
    'restrictii_active', warn,
    'formula', '100 − 20 × incidente de plată confirmate nerezolvate − 12 × incidente de transport confirmate nerezolvate − 6 × incidente de plată rezolvate după confirmare − 3 × incidente de transport rezolvate după confirmare − 10 × plăți confirmate restante de peste 60 de zile. Se iau în calcul doar incidentele confirmate de administrator în ultimele 24 de luni. Sub 3 curse livrate și fără incidente: istoric insuficient.',
    'calculat_la', clock_timestamp());
end $$;
revoke all on function public.company_trust(uuid) from public;
grant execute on function public.company_trust(uuid) to anon, authenticated;

-- ---------- sancțiuni ----------
create or replace function private.incident_open_confirmed(p_company uuid) returns table(n int, amount numeric)
language sql stable security definer set search_path = public, private as $$
  select count(*)::int, coalesce(sum(greatest(coalesce(amount_eur, 0) - amount_paid_eur, 0)), 0)
  from incidents where respondent_company_id = p_company and status in ('confirmat','in_recuperare')
   and confirmed_at > clock_timestamp() - interval '12 months'
$$;
revoke all on function private.incident_open_confirmed(uuid) from public, anon, authenticated;

create or replace function private.incident_propose_sanctions(p_incident uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare i incidents; n int; amt numeric; restr text;
begin
  select * into i from incidents where id = p_incident;
  select o.n, o.amount into n, amt from private.incident_open_confirmed(i.respondent_company_id) o;
  -- 1) avertisment: automat, doar informativ (nu restricționează nimic)
  if exists (select 1 from company_sanctions s where s.incident_id = i.id and s.level = 'avertisment') then return; end if;  -- reconfirmare după contestație
  insert into company_sanctions(company_id, incident_id, level, status, reason, proposed_by, decided_at)
    values (i.respondent_company_id, i.id, 'avertisment', 'activa', 'Incident confirmat ' || i.ref || ' (' || private.incident_kind_label(i.kind) || ').', 'sistem', clock_timestamp());
  perform private.notify_company(i.respondent_company_id, 'incident_sanction', 'Avertisment: incident confirmat',
    'Incidentul ' || i.ref || ' a fost confirmat de administrator. Poți contesta decizia în ' || (select (value #>> '{}') from private.app_settings where key = 'incident_appeal_days') ||
    ' zile din Centrul de incidente. Rezolvarea lui îți îmbunătățește scorul de încredere.', '#/incidente/' || i.id);
  -- 2) restricție proporțională: propusă (necesită aprobarea unui administrator)
  restr := case when i.category = 'plata' then 'restrictie_publicare' else 'restrictie_licitare' end;
  if (n >= 2 or amt >= 5000) and not exists (select 1 from company_sanctions s where s.company_id = i.respondent_company_id and s.level = restr and s.status in ('propusa','activa')) then
    insert into company_sanctions(company_id, incident_id, level, status, reason, proposed_by)
      values (i.respondent_company_id, i.id, restr, 'propusa',
              format('%s incident(e) confirmate nerezolvate în 12 luni, %s € restanți.', n, round(amt)), 'sistem');
  end if;
  -- 3) suspendare: doar propusă, aprobare umană obligatorie
  if (n >= 3 or amt >= 20000) and not exists (select 1 from company_sanctions s where s.company_id = i.respondent_company_id and s.level = 'suspendare' and s.status in ('propusa','activa')) then
    insert into company_sanctions(company_id, incident_id, level, status, reason, proposed_by)
      values (i.respondent_company_id, i.id, 'suspendare', 'propusa',
              format('Caz grav: %s incidente confirmate nerezolvate în 12 luni, %s € restanți. Necesită aprobarea unui administrator.', n, round(amt)), 'sistem');
  end if;
  if exists (select 1 from company_sanctions s where s.company_id = i.respondent_company_id and s.status = 'propusa') then
    perform private.incident_notify_admins(i.id, 'Sancțiune propusă – necesită aprobare',
      'Sistemul a propus o restricție sau o suspendare pentru firma reclamată în ' || i.ref || '. Verifică în Administrare → Incidente → Sancțiuni.');
  end if;
end $$;
revoke all on function private.incident_propose_sanctions(uuid) from public, anon, authenticated;

-- restricțiile se ridică automat când nu mai există incidente confirmate nerezolvate (suspendarea doar manual)
create or replace function private.incident_autolift(p_company uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  select o.n into n from private.incident_open_confirmed(p_company) o;
  if n = 0 then
    update company_sanctions set status = 'ridicata', lifted_at = clock_timestamp(), lift_reason = 'Incidentele confirmate au fost rezolvate.'
     where company_id = p_company and status = 'activa' and level in ('restrictie_publicare','restrictie_licitare');
    update company_sanctions set status = 'respinsa', decided_at = clock_timestamp(), lift_reason = 'Nu mai există incidente confirmate nerezolvate.'
     where company_id = p_company and status = 'propusa' and level in ('restrictie_publicare','restrictie_licitare','suspendare');
  end if;
end $$;
revoke all on function private.incident_autolift(uuid) from public, anon, authenticated;

-- aplicarea restricțiilor active (proporționale, pe tipul incidentului)
create or replace function private.enforce_sanction_loads() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.shipper_company_id is not null and not private.is_admin()
     and exists (select 1 from company_sanctions s where s.company_id = new.shipper_company_id and s.status = 'activa' and s.level = 'restrictie_publicare') then
    raise exception 'Publicarea de încărcări este restricționată temporar din cauza unor incidente de plată confirmate și nerezolvate. Detalii și contestare în Centrul de incidente.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.enforce_sanction_loads() from public, anon, authenticated;
drop trigger if exists enforce_sanction_loads on public.loads;
create trigger enforce_sanction_loads before insert on public.loads for each row execute function private.enforce_sanction_loads();

create or replace function private.enforce_sanction_bids() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if exists (select 1 from company_sanctions s where s.company_id = new.carrier_company_id and s.status = 'activa' and s.level = 'restrictie_licitare') then
    raise exception 'Licitarea este restricționată temporar din cauza unor incidente de transport confirmate și nerezolvate. Detalii și contestare în Centrul de incidente.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.enforce_sanction_bids() from public, anon, authenticated;
drop trigger if exists enforce_sanction_bids on public.bids;
create trigger enforce_sanction_bids before insert on public.bids for each row execute function private.enforce_sanction_bids();

-- =====================================================================================================
-- RPC pentru firme
-- =====================================================================================================
-- comenzile pentru care pot raporta (firma mea e parte în booking)
create or replace function public.incident_reportable_loads() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'load_id', l.id, 'from_city', l.from_city, 'from_country', l.from_country, 'to_city', l.to_city, 'to_country', l.to_country,
           'load_date', l.load_date, 'status', l.status, 'price_eur', b.price_eur, 'payment_terms_days', l.payment_terms_days,
           'booked_at', b.booked_at, 'delivered_at', b.delivered_at,
           'my_role', case when b.carrier_company_id = private.my_company_id() then 'carrier' else 'shipper' end,
           'counterparty_id', case when b.carrier_company_id = private.my_company_id() then b.shipper_company_id else b.carrier_company_id end,
           'counterparty_name', c.name, 'counterparty_cui', c.cui) order by b.booked_at desc), '[]')
  from bookings b join loads l on l.id = b.load_id
  join companies c on c.id = case when b.carrier_company_id = private.my_company_id() then b.shipper_company_id else b.carrier_company_id end
  where private.my_company_id() in (b.shipper_company_id, b.carrier_company_id)
$$;

create or replace function public.report_incident(p_load_id uuid, p_kind text, p_description text, p_invoice_number text default null,
  p_invoice_date date default null, p_due_date date default null, p_amount_eur numeric default null, p_amount_paid_eur numeric default 0)
returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.my_company_id(); b bookings; other uuid; cat text; inc incidents; dup text;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  if me is null then raise exception 'Înregistrează-ți firma mai întâi' using errcode = '42501'; end if;
  select * into b from bookings where load_id = p_load_id;
  -- același mesaj dacă nu există comanda sau firma nu e parte (fără oracol)
  if not found or me not in (b.shipper_company_id, b.carrier_company_id) then
    raise exception 'Poți raporta incidente doar pentru comenzile atribuite la care firma ta este parte.' using errcode = '42501';
  end if;
  other := case when me = b.shipper_company_id then b.carrier_company_id else b.shipper_company_id end;
  if p_kind is null or p_kind not in ('neplata','plata_partiala','intarziere_plata','marfa_deteriorata','marfa_lipsa','neprezentare','intarziere_transport','anulare_nejustificata','documente_lipsa','alt') then
    raise exception 'Tip de incident necunoscut.';
  end if;
  cat := case when p_kind in ('neplata','plata_partiala','intarziere_plata') then 'plata' else 'transport' end;
  if cat = 'plata' and me <> b.carrier_company_id then
    raise exception 'Incidentele de plată le raportează transportatorul care nu a încasat contravaloarea transportului.' using errcode = '42501';
  end if;
  perform private.assert_clean(p_description, 'descriere', 4000);
  perform private.assert_clean(p_invoice_number, 'număr factură', 60);
  if char_length(btrim(coalesce(p_description, ''))) < 20 then raise exception 'Descrie incidentul în cel puțin 20 de caractere.'; end if;
  if cat = 'plata' then
    if nullif(btrim(coalesce(p_invoice_number, '')), '') is null then raise exception 'Completează numărul facturii.'; end if;
    if p_amount_eur is null or p_amount_eur <= 0 then raise exception 'Completează valoarea facturii.'; end if;
    if p_due_date is null then raise exception 'Completează data scadenței.'; end if;
    if coalesce(p_amount_paid_eur, 0) < 0 or coalesce(p_amount_paid_eur, 0) >= p_amount_eur then raise exception 'Suma încasată trebuie să fie mai mică decât valoarea facturii.'; end if;
  end if;
  select ref into dup from incidents where load_id = p_load_id and reporter_company_id = me and kind = p_kind and status not in ('rezolvat','respins') limit 1;
  if dup is not null then raise exception 'Există deja un incident deschis de acest tip pentru această comandă (%).', dup; end if;
  perform private.rate_limit('incident_report', 10, interval '1 day');
  insert into incidents(load_id, booking_id, reporter_company_id, respondent_company_id, reporter_cui, respondent_cui, reported_by, kind, category,
                        description, invoice_number, invoice_date, due_date, amount_eur, amount_paid_eur, response_hours)
  values (p_load_id, b.id, me, other, (select cui from companies where id = me), (select cui from companies where id = other), auth.uid(), p_kind, cat,
          btrim(p_description), nullif(btrim(coalesce(p_invoice_number, '')), ''), p_invoice_date, p_due_date, p_amount_eur, coalesce(p_amount_paid_eur, 0),
          coalesce((private.setting('incident_response_hours') #>> '{}')::int, 72))
  returning * into inc;
  perform private.incident_log(inc.id, 'raportor', 'creat', null, 'raportat', jsonb_build_object('tip', p_kind));
  perform private.incident_analyze(inc.id);
  return inc;
end $$;

create or replace function public.add_incident_document(p_incident uuid, p_kind text, p_path text, p_name text, p_mime text, p_size int, p_sha256 text default null)
returns public.incident_documents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; role text := private.incident_role(p_incident); adm boolean := private.is_admin(); me uuid := private.my_company_id(); d incident_documents; prefix text;
begin
  select * into i from incidents where id = p_incident;
  if not found or (role is null and not adm) then raise exception 'Incidentul nu există sau nu ai acces la el.' using errcode = '42501'; end if;
  if i.status in ('rezolvat','respins') and not adm then raise exception 'Incidentul este închis; nu se mai pot adăuga documente.'; end if;
  if p_kind not in ('factura','comanda','contract','cmr','foto','dovada_plata','corespondenta','alt') then raise exception 'Tip de document necunoscut.'; end if;
  if p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'Sunt acceptate doar PDF, JPG, PNG sau WebP.'; end if;
  prefix := p_incident::text || '/' || coalesce(case when role is not null then me::text end, 'admin') || '/';
  if p_path is null or left(p_path, char_length(prefix)) <> prefix or p_path ~ '\.\.' then raise exception 'Cale de document invalidă.'; end if;
  perform private.assert_clean(p_name, 'nume fișier', 200);
  if (select count(*) from incident_documents where incident_id = p_incident and company_id is not distinct from (case when role is not null then me end)) >= 30 then
    raise exception 'Ai atins limita de 30 de documente pentru acest incident.';
  end if;
  insert into incident_documents(incident_id, company_id, uploaded_by, kind, storage_path, file_name, mime, size_bytes, sha256)
    values (p_incident, case when role is not null then me end, auth.uid(), p_kind, p_path, p_name, p_mime, p_size, lower(p_sha256))
    returning * into d;
  perform private.incident_log(p_incident, coalesce(role, 'admin'), 'document_adaugat', i.status, i.status, jsonb_build_object('tip', p_kind, 'fisier', p_name));
  perform private.incident_analyze(p_incident);
  return d;
end $$;

create or replace function public.submit_incident(p_incident uuid) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; me uuid := private.my_company_id(); hrs int;
begin
  select * into i from incidents where id = p_incident for update;
  if not found or i.reporter_company_id is distinct from me then raise exception 'Doar firma care a raportat poate trimite incidentul.' using errcode = '42501'; end if;
  if i.submitted_at is not null then raise exception 'Incidentul a fost deja trimis.'; end if;
  if not exists (select 1 from incident_documents where incident_id = i.id and company_id = me) then
    raise exception 'Atașează cel puțin un document doveditor înainte de trimitere.';
  end if;
  if i.category = 'plata' and not exists (select 1 from incident_documents where incident_id = i.id and company_id = me and kind = 'factura') then
    raise exception 'La incidentele de plată, atașează factura.';
  end if;
  hrs := i.response_hours;
  update incidents set submitted_at = clock_timestamp(), status = 'asteapta_raspuns', response_due_at = clock_timestamp() + make_interval(hours => hrs)
   where id = i.id returning * into i;
  perform private.incident_log(i.id, 'raportor', 'trimis', 'raportat', 'asteapta_raspuns', jsonb_build_object('termen_raspuns', i.response_due_at));
  perform private.incident_notify(i.id, 'reclamat', 'Incident raportat: ' || private.incident_kind_label(i.kind),
    'O firmă parteneră a raportat incidentul ' || i.ref || ' pentru o comandă comună. Ai ' || hrs || ' de ore să răspunzi și să prezinți dovezi în Centrul de incidente. '
    || 'Incidentul este confidențial și nu afectează scorul public decât dacă e confirmat de un administrator, după analiza răspunsului tău.');
  perform private.incident_notify_admins(i.id, 'Incident nou: ' || i.ref, private.incident_kind_label(i.kind) || '. Termen de răspuns: ' || to_char(i.response_due_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI') || '.');
  perform private.incident_analyze(i.id);
  return i;
end $$;

create or replace function public.respond_incident(p_incident uuid, p_action text, p_body text) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; me uuid := private.my_company_id(); old text; nxt text;
begin
  select * into i from incidents where id = p_incident for update;
  if not found or i.respondent_company_id is distinct from me or i.submitted_at is null then raise exception 'Doar firma reclamată poate răspunde.' using errcode = '42501'; end if;
  if i.status not in ('asteapta_raspuns','in_verificare','in_mediere','contestat') then raise exception 'Incidentul nu mai așteaptă răspuns (stare: %).', private.incident_status_label(i.status); end if;
  if p_action not in ('contest','recunoaste','platit') then raise exception 'Răspuns necunoscut.'; end if;
  perform private.assert_clean(p_body, 'răspuns', 4000);
  if char_length(btrim(coalesce(p_body, ''))) < 10 then raise exception 'Scrie răspunsul (cel puțin 10 caractere).'; end if;
  if p_action = 'platit' and not exists (select 1 from incident_documents where incident_id = i.id and company_id = me and kind = 'dovada_plata') then
    raise exception 'Încarcă întâi dovada plății (ordin de plată / extras).';
  end if;
  old := i.status;
  nxt := case p_action when 'contest' then 'contestat' when 'recunoaste' then 'in_mediere' else 'in_verificare' end;
  update incidents set status = nxt, responded_at = coalesce(responded_at, clock_timestamp()), response_kind = p_action where id = i.id returning * into i;
  insert into incident_messages(incident_id, author_company_id, author_user, audience, body) values (i.id, me, auth.uid(), 'toti', btrim(p_body));
  perform private.incident_log(i.id, 'reclamat', 'raspuns_' || p_action, old, nxt);
  perform private.incident_notify(i.id, 'raportor', 'Răspuns la incidentul ' || i.ref,
    case p_action when 'contest' then 'Firma reclamată contestă incidentul și a prezentat argumente.'
                  when 'recunoaste' then 'Firma reclamată recunoaște situația; incidentul trece în mediere.'
                  else 'Firma reclamată declară că a plătit și a atașat dovada. Confirmă încasarea, dacă e cazul.' end);
  perform private.incident_notify_admins(i.id, 'Răspuns primit: ' || i.ref, private.incident_status_label(nxt));
  perform private.incident_analyze(i.id);
  return i;
end $$;

-- raportorul închide: „rezolvat” (am încasat / s-a remediat) sau „retras”
create or replace function public.reporter_close_incident(p_incident uuid, p_action text, p_note text default null) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; me uuid := private.my_company_id(); old text;
begin
  select * into i from incidents where id = p_incident for update;
  if not found or i.reporter_company_id is distinct from me then raise exception 'Doar firma care a raportat poate închide incidentul.' using errcode = '42501'; end if;
  if i.status in ('rezolvat','respins') then raise exception 'Incidentul este deja închis.'; end if;
  if p_action not in ('rezolvat','retras') then raise exception 'Acțiune necunoscută.'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  old := i.status;
  if p_action = 'rezolvat' then
    update incidents set status = 'rezolvat', resolved_at = clock_timestamp(), resolution = coalesce(nullif(btrim(p_note), ''), 'Confirmat de raportor ca rezolvat.'),
           amount_paid_eur = case when category = 'plata' then coalesce(amount_eur, amount_paid_eur) else amount_paid_eur end
     where id = i.id returning * into i;
  else
    update incidents set status = 'respins', decision = 'retras', decided_at = clock_timestamp(), confirmed_at = null,
           resolution = coalesce(nullif(btrim(p_note), ''), 'Retras de raportor.') where id = i.id returning * into i;
  end if;
  perform private.incident_log(i.id, 'raportor', case when p_action = 'rezolvat' then 'rezolvat_de_raportor' else 'retras' end, old, i.status, jsonb_build_object('nota', p_note));
  perform private.incident_notify(i.id, 'reclamat', 'Incidentul ' || i.ref || ' a fost închis', case when p_action = 'rezolvat' then 'Raportorul a confirmat rezolvarea.' else 'Raportorul a retras incidentul.' end);
  perform private.incident_notify_admins(i.id, 'Incident închis de raportor: ' || i.ref, private.incident_status_label(i.status));
  perform private.incident_autolift(i.respondent_company_id);
  return i;
end $$;

create or replace function public.post_incident_message(p_incident uuid, p_body text, p_audience text default 'toti') returns public.incident_messages
language plpgsql security definer set search_path = public, private as $$
declare i incidents; role text := private.incident_role(p_incident); adm boolean := private.is_admin(); m incident_messages; aud text := coalesce(p_audience, 'toti');
begin
  select * into i from incidents where id = p_incident;
  if not found or (role is null and not adm) then raise exception 'Incidentul nu există sau nu ai acces la el.' using errcode = '42501'; end if;
  if role is not null and aud not in ('toti','admin') then raise exception 'Destinatar invalid.'; end if;
  if role is null and aud not in ('toti','raportor','reclamat') then raise exception 'Destinatar invalid.'; end if;
  perform private.assert_clean(p_body, 'mesaj', 4000);
  if char_length(btrim(coalesce(p_body, ''))) = 0 then raise exception 'Mesajul este gol.'; end if;
  perform private.rate_limit('incident_message', 40, interval '1 hour');
  insert into incident_messages(incident_id, author_company_id, author_user, from_admin, audience, body)
    values (i.id, case when role is not null then private.my_company_id() end, auth.uid(), role is null, aud, btrim(p_body))
    returning * into m;
  if role is null then
    perform private.incident_notify(i.id, case aud when 'toti' then 'ambele' else aud end, 'Mesaj de la administrator: ' || i.ref, left(btrim(p_body), 300), 'inc_msg:' || i.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24'));
  elsif aud = 'toti' then
    perform private.incident_notify(i.id, case role when 'raportor' then 'reclamat' else 'raportor' end, 'Mesaj nou la incidentul ' || i.ref, left(btrim(p_body), 300), 'inc_msg:' || i.id || ':' || role || to_char(clock_timestamp(), 'YYYYMMDDHH24'));
  else
    perform private.incident_notify_admins(i.id, 'Mesaj pentru administrator: ' || i.ref, left(btrim(p_body), 300), 'inc_msg_adm:' || i.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24'));
  end if;
  return m;
end $$;

-- contestarea deciziei administratorului (o singură dată, în termen)
create or replace function public.appeal_incident_decision(p_incident uuid, p_reason text) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; role text := private.incident_role(p_incident); old text;
begin
  select * into i from incidents where id = p_incident for update;
  if not found or role is null then raise exception 'Doar părțile pot contesta decizia.' using errcode = '42501'; end if;
  if i.decision not in ('confirmat','respins') or i.status not in ('confirmat','respins','in_recuperare') then raise exception 'Nu există o decizie a administratorului care să poată fi contestată.'; end if;
  if i.appealed_at is not null then raise exception 'Decizia a fost deja contestată o dată.'; end if;
  if i.appeal_until is null or clock_timestamp() > i.appeal_until then raise exception 'Termenul de contestare a expirat.'; end if;
  perform private.assert_clean(p_reason, 'motiv', 4000);
  if char_length(btrim(coalesce(p_reason, ''))) < 20 then raise exception 'Explică motivul contestației (cel puțin 20 de caractere).'; end if;
  old := i.status;
  update incidents set status = 'contestat', appealed_at = clock_timestamp(), appealed_by_company = private.my_company_id(), appeal_reason = btrim(p_reason)
   where id = i.id returning * into i;
  insert into incident_messages(incident_id, author_company_id, author_user, audience, body) values (i.id, private.my_company_id(), auth.uid(), 'toti', 'Contestație: ' || btrim(p_reason));
  perform private.incident_log(i.id, role, 'decizie_contestata', old, 'contestat', jsonb_build_object('motiv', btrim(p_reason)));
  perform private.incident_notify(i.id, case role when 'raportor' then 'reclamat' else 'raportor' end, 'Decizia pentru ' || i.ref || ' a fost contestată', 'Un administrator va reanaliza dosarul.');
  perform private.incident_notify_admins(i.id, 'Contestație la decizie: ' || i.ref, left(btrim(p_reason), 300));
  return i;
end $$;

-- dreptul la corectarea informațiilor (oricând, pentru părți)
create or replace function public.request_incident_correction(p_incident uuid, p_text text) returns void
language plpgsql security definer set search_path = public, private as $$
declare i incidents; role text := private.incident_role(p_incident);
begin
  select * into i from incidents where id = p_incident;
  if not found or role is null then raise exception 'Doar părțile pot cere corectarea informațiilor.' using errcode = '42501'; end if;
  perform private.assert_clean(p_text, 'cerere', 2000);
  if char_length(btrim(coalesce(p_text, ''))) < 10 then raise exception 'Descrie ce trebuie corectat.'; end if;
  perform private.rate_limit('incident_correction', 10, interval '1 day');
  insert into incident_messages(incident_id, author_company_id, author_user, audience, body) values (i.id, private.my_company_id(), auth.uid(), 'admin', 'Cerere de corectare: ' || btrim(p_text));
  perform private.incident_log(i.id, role, 'cerere_corectare', i.status, i.status, '{}');  -- textul rămâne doar în mesajul către administrator
  perform private.incident_notify_admins(i.id, 'Cerere de corectare: ' || i.ref, left(btrim(p_text), 300));
end $$;

-- jurnalizarea acțiunilor din browser (PDF, export dosar) în istoricul incidentului
create or replace function public.log_incident_action(p_incident uuid, p_action text) returns void
language plpgsql security definer set search_path = public, private as $$
declare i incidents; role text := private.incident_role(p_incident);
begin
  select * into i from incidents where id = p_incident;
  if not found or (role is null and not private.is_admin()) then raise exception 'Nu ai acces la acest incident.' using errcode = '42501'; end if;
  if p_action not in ('notificare_plata_pdf','export_dosar') then raise exception 'Acțiune necunoscută.'; end if;
  if p_action = 'notificare_plata_pdf' and (role is distinct from 'raportor' or i.category <> 'plata') then
    raise exception 'Notificarea de plată o generează doar firma creditoare, pentru incidentele de plată.' using errcode = '42501';
  end if;
  perform private.incident_log(i.id, coalesce(role, 'admin'), p_action, i.status, i.status, '{}', true);
end $$;

-- =====================================================================================================
-- RPC pentru administratori
-- =====================================================================================================
create or replace function public.admin_incident_set_status(p_incident uuid, p_status text, p_note text default null) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents; old text; appeal_days int := coalesce((private.setting('incident_appeal_days') #>> '{}')::int, 7);
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  select * into i from incidents where id = p_incident for update;
  if not found then raise exception 'Incidentul nu există.'; end if;
  if p_status not in ('in_verificare','asteapta_raspuns','contestat','in_mediere','confirmat','rezolvat','respins','in_recuperare') then
    raise exception 'Stare invalidă.';
  end if;
  if i.submitted_at is null then raise exception 'Incidentul nu a fost trimis de raportor (ciornă).'; end if;
  if p_status = i.status then raise exception 'Incidentul are deja această stare.'; end if;
  perform private.assert_clean(p_note, 'notă', 2000);
  if p_status in ('confirmat','respins') and char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Motivează decizia (cel puțin 10 caractere); motivarea este comunicată ambelor părți.';
  end if;
  if p_status = 'in_recuperare' and i.confirmed_at is null then raise exception 'Doar incidentele confirmate pot trece în recuperare.'; end if;
  if p_status = 'confirmat' and i.responded_at is null and (i.response_due_at is null or i.response_due_at > clock_timestamp()) then
    raise exception 'Firma reclamată are încă termen de răspuns (până la %).', to_char(i.response_due_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI');
  end if;
  old := i.status;
  update incidents set
    status = p_status,
    decision = case p_status when 'confirmat' then 'confirmat' when 'respins' then 'respins' else decision end,
    decision_note = case when p_status in ('confirmat','respins') then btrim(p_note) else decision_note end,
    decided_at = case when p_status in ('confirmat','respins') then clock_timestamp() else decided_at end,
    decided_by = case when p_status in ('confirmat','respins') then auth.uid() else decided_by end,
    confirmed_at = case p_status when 'confirmat' then coalesce(confirmed_at, clock_timestamp()) when 'respins' then null else confirmed_at end,
    appeal_until = case when p_status in ('confirmat','respins') and appealed_at is null then clock_timestamp() + make_interval(days => appeal_days) else appeal_until end,
    resolved_at = case when p_status = 'rezolvat' then clock_timestamp() else resolved_at end,
    resolution = case when p_status = 'rezolvat' then coalesce(nullif(btrim(p_note), ''), 'Marcat rezolvat de administrator.') else resolution end,
    response_due_at = case when p_status = 'asteapta_raspuns' then clock_timestamp() + make_interval(hours => response_hours) else response_due_at end
  where id = i.id returning * into i;
  perform private.incident_log(i.id, 'admin', 'status_admin', old, p_status, jsonb_build_object('nota', p_note));
  perform private.incident_notify(i.id, 'ambele', 'Incidentul ' || i.ref || ': ' || private.incident_status_label(p_status),
    coalesce(nullif(btrim(p_note), ''), 'Starea incidentului a fost actualizată de administrator.')
    || case when p_status in ('confirmat','respins') and i.appealed_at is null then ' Decizia poate fi contestată în ' || appeal_days || ' zile din Centrul de incidente.' else '' end);
  if p_status = 'confirmat' then perform private.incident_propose_sanctions(i.id); end if;
  if p_status in ('rezolvat','respins') then perform private.incident_autolift(i.respondent_company_id); end if;
  perform private.incident_analyze(i.id);
  return i;
end $$;

create or replace function public.admin_set_incident_deadline(p_incident uuid, p_hours int) returns public.incidents
language plpgsql security definer set search_path = public, private as $$
declare i incidents;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_hours is null or p_hours < 24 or p_hours > 720 then raise exception 'Termenul trebuie să fie între 24 și 720 de ore.'; end if;
  update incidents set response_hours = p_hours,
         response_due_at = case when submitted_at is not null and status = 'asteapta_raspuns' then submitted_at + make_interval(hours => p_hours) else response_due_at end
   where id = p_incident returning * into i;
  if not found then raise exception 'Incidentul nu există.'; end if;
  perform private.incident_log(i.id, 'admin', 'termen_modificat', i.status, i.status, jsonb_build_object('ore', p_hours));
  if i.status = 'asteapta_raspuns' then
    perform private.incident_notify(i.id, 'reclamat', 'Termen de răspuns actualizat: ' || i.ref, 'Noul termen: ' || to_char(i.response_due_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI') || '.');
  end if;
  return i;
end $$;

create or replace function public.admin_incident_settings(p_response_hours int, p_appeal_days int) returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_response_hours is not null then
    if p_response_hours < 24 or p_response_hours > 720 then raise exception 'Termenul de răspuns: între 24 și 720 de ore.'; end if;
    update private.app_settings set value = to_jsonb(p_response_hours), updated_at = now() where key = 'incident_response_hours';
  end if;
  if p_appeal_days is not null then
    if p_appeal_days < 3 or p_appeal_days > 60 then raise exception 'Termenul de contestare: între 3 și 60 de zile.'; end if;
    update private.app_settings set value = to_jsonb(p_appeal_days), updated_at = now() where key = 'incident_appeal_days';
  end if;
  return jsonb_build_object('response_hours', (private.setting('incident_response_hours') #>> '{}')::int, 'appeal_days', (private.setting('incident_appeal_days') #>> '{}')::int);
end $$;

create or replace function public.admin_incident_analysis(p_incident uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return private.incident_analyze(p_incident);
end $$;

create or replace function public.admin_decide_sanction(p_sanction uuid, p_approve boolean, p_note text) returns public.company_sanctions
language plpgsql security definer set search_path = public, private as $$
declare s company_sanctions;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  if char_length(btrim(coalesce(p_note, ''))) < 10 then raise exception 'Motivează decizia (cel puțin 10 caractere).'; end if;
  select * into s from company_sanctions where id = p_sanction for update;
  if not found or s.status <> 'propusa' then raise exception 'Propunerea nu mai este în așteptare.'; end if;
  update company_sanctions set status = case when p_approve then 'activa' else 'respinsa' end, decided_by = auth.uid(), decided_at = clock_timestamp(),
         lift_reason = case when p_approve then null else btrim(p_note) end, reason = case when p_approve then reason || ' Decizie: ' || btrim(p_note) else reason end
   where id = s.id returning * into s;
  if p_approve then
    if s.level = 'suspendare' then
      perform public.admin_set_commercial_status(s.company_id, 'suspended', 'Suspendare aprobată de administrator în urma incidentelor confirmate: ' || btrim(p_note));
    else
      perform private.notify_company(s.company_id, 'incident_sanction',
        case s.level when 'restrictie_publicare' then 'Restricție: publicarea de încărcări' else 'Restricție: licitarea' end,
        'Motiv: ' || btrim(p_note) || ' Restricția se ridică automat după rezolvarea incidentelor confirmate. Poți cere corectarea sau contesta decizia în Centrul de incidente.',
        '#/incidente');
    end if;
  end if;
  if s.incident_id is not null then
    perform private.incident_log(s.incident_id, 'admin', case when p_approve then 'sanctiune_aprobata' else 'sanctiune_respinsa' end, null, null,
                                 jsonb_build_object('nivel', s.level, 'nota', btrim(p_note)), false);
  end if;
  return s;
end $$;

create or replace function public.admin_add_sanction(p_company uuid, p_level text, p_reason text, p_incident uuid default null) returns public.company_sanctions
language plpgsql security definer set search_path = public, private as $$
declare s company_sanctions;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_level not in ('avertisment','restrictie_publicare','restrictie_licitare','suspendare') then raise exception 'Nivel invalid.'; end if;
  perform private.assert_clean(p_reason, 'motiv', 1000);
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'Motivează sancțiunea (cel puțin 10 caractere).'; end if;
  insert into company_sanctions(company_id, incident_id, level, status, reason, proposed_by, decided_by, decided_at)
    values (p_company, p_incident, p_level, 'propusa', btrim(p_reason), 'admin', null, null) returning * into s;
  return public.admin_decide_sanction(s.id, true, btrim(p_reason));
end $$;

create or replace function public.admin_lift_sanction(p_sanction uuid, p_note text) returns public.company_sanctions
language plpgsql security definer set search_path = public, private as $$
declare s company_sanctions;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Scrie motivul ridicării.'; end if;
  update company_sanctions set status = 'ridicata', lifted_at = clock_timestamp(), lift_reason = btrim(p_note), decided_by = auth.uid()
   where id = p_sanction and status = 'activa' returning * into s;
  if not found then raise exception 'Sancțiunea nu este activă.'; end if;
  if s.level = 'suspendare' and exists (select 1 from companies where id = s.company_id and commercial_status = 'suspended') then
    perform public.admin_set_commercial_status(s.company_id, 'approved', 'Suspendare ridicată: ' || btrim(p_note));
  end if;
  perform private.notify_company(s.company_id, 'incident_sanction', 'Restricție ridicată', btrim(p_note), '#/incidente');
  return s;
end $$;

create or replace function public.admin_incident_stats() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pe_stare', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from incidents where submitted_at is not null group by 1) x),
    'pe_tip', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from incidents where submitted_at is not null group by 1) x),
    'restant_total', (select coalesce(sum(greatest(coalesce(amount_eur, 0) - amount_paid_eur, 0)), 0) from incidents where category = 'plata' and status not in ('rezolvat','respins') and submitted_at is not null),
    'restant_confirmat', (select coalesce(sum(greatest(coalesce(amount_eur, 0) - amount_paid_eur, 0)), 0) from incidents where status in ('confirmat','in_recuperare')),
    'intarziere_medie_zile', (select round(avg(greatest(coalesce(resolved_at::date, current_date) - due_date, 0))) from incidents where category = 'plata' and due_date is not null and submitted_at is not null),
    'termen_depasit', (select count(*) from incidents where status = 'asteapta_raspuns' and response_due_at < clock_timestamp()),
    'sanctiuni_propuse', (select count(*) from company_sanctions where status = 'propusa'),
    'top_firme', (select coalesce(jsonb_agg(t order by t.confirmate desc, t.restant desc), '[]') from (
        select c.id, c.name, c.cui, count(*) filter (where i.confirmed_at is not null) as confirmate,
               count(*) as total, coalesce(sum(greatest(coalesce(i.amount_eur, 0) - i.amount_paid_eur, 0)) filter (where i.status in ('confirmat','in_recuperare')), 0) as restant
          from incidents i join companies c on c.id = i.respondent_company_id where i.submitted_at is not null
         group by c.id, c.name, c.cui order by 4 desc, 6 desc limit 10) t),
    'lunar', (select coalesce(jsonb_agg(x order by x.luna), '[]') from (
        select to_char(date_trunc('month', submitted_at), 'YYYY-MM') luna, count(*) n, count(*) filter (where confirmed_at is not null) confirmate
          from incidents where submitted_at > clock_timestamp() - interval '12 months' group by 1) x),
    'setari', jsonb_build_object('response_hours', (private.setting('incident_response_hours') #>> '{}')::int, 'appeal_days', (private.setting('incident_appeal_days') #>> '{}')::int));
end $$;

-- ---------- termene (job programat) ----------
create or replace function private.incident_deadlines() returns int
language plpgsql security definer set search_path = public, private as $$
declare r incidents; n int := 0;
begin
  for r in select * from incidents where status = 'asteapta_raspuns' and response_due_at < clock_timestamp() for update skip locked loop
    update incidents set status = 'in_verificare' where id = r.id;
    perform private.incident_log(r.id, 'sistem', 'termen_expirat', 'asteapta_raspuns', 'in_verificare');
    perform private.incident_notify(r.id, 'ambele', 'Termen de răspuns expirat: ' || r.ref,
      'Incidentul trece la verificarea administratorului. Expirarea termenului nu înseamnă confirmarea incidentului; firma reclamată poate răspunde în continuare până la decizie.');
    perform private.incident_notify_admins(r.id, 'De verificat (termen expirat): ' || r.ref, private.incident_kind_label(r.kind));
    perform private.incident_analyze(r.id);
    n := n + 1;
  end loop;
  for r in select * from incidents where status = 'asteapta_raspuns' and responded_at is null
             and response_due_at between clock_timestamp() and clock_timestamp() + interval '24 hours' loop
    perform private.incident_notify(r.id, 'reclamat', 'Mai ai mai puțin de 24 de ore să răspunzi: ' || r.ref,
      'Termen: ' || to_char(r.response_due_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI') || '. Răspunde și atașează dovezile în Centrul de incidente.', 'inc_reminder:' || r.id);
  end loop;
  return n;
end $$;
revoke all on function private.incident_deadlines() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'bursa-incident-deadlines') then perform cron.unschedule('bursa-incident-deadlines'); end if;
    perform cron.schedule('bursa-incident-deadlines', '*/10 * * * *', 'select private.incident_deadlines()');
  end if;
end $$;

-- =====================================================================================================
-- RLS + drepturi
-- =====================================================================================================
alter table public.incidents enable row level security;
alter table public.incident_documents enable row level security;
alter table public.incident_messages enable row level security;
alter table public.incident_events enable row level security;
alter table public.incident_analysis enable row level security;
alter table public.company_sanctions enable row level security;

revoke all on public.incidents, public.incident_documents, public.incident_messages, public.incident_events, public.incident_analysis, public.company_sanctions from public, anon, authenticated;
grant select on public.incident_analysis, public.company_sanctions to authenticated;
-- coloanele cu ID-uri de utilizatori (reported_by, decided_by, uploaded_by, author_user, actor_user) nu se expun: rămân în audit_log
grant select (id, ref, load_id, booking_id, reporter_company_id, respondent_company_id, reporter_cui, respondent_cui, kind, category, description,
  invoice_number, invoice_date, due_date, amount_eur, amount_paid_eur, status, submitted_at, response_hours, response_due_at, responded_at, response_kind,
  decision, decision_note, decided_at, confirmed_at, appeal_until, appealed_at, appealed_by_company, appeal_reason, resolved_at, resolution, created_at, updated_at)
  on public.incidents to authenticated;
grant select (id, incident_id, company_id, kind, storage_path, file_name, mime, size_bytes, sha256, created_at) on public.incident_documents to authenticated;
grant select (id, incident_id, author_company_id, from_admin, audience, body, created_at) on public.incident_messages to authenticated;
grant select (id, incident_id, at, actor_company, actor_role, event, from_status, to_status, details, visible_to_parties) on public.incident_events to authenticated;

drop policy if exists incidents_read on public.incidents;
create policy incidents_read on public.incidents for select to authenticated using (
  (select private.is_admin()) or reporter_company_id = (select private.my_company_id())
  or (respondent_company_id = (select private.my_company_id()) and submitted_at is not null));

drop policy if exists incident_docs_read on public.incident_documents;
create policy incident_docs_read on public.incident_documents for select to authenticated using (
  (select private.is_admin()) or private.incident_role(incident_id) is not null);

drop policy if exists incident_messages_read on public.incident_messages;
create policy incident_messages_read on public.incident_messages for select to authenticated using (
  (select private.is_admin())
  or (private.incident_role(incident_id) is not null
      and (private.incident_role(incident_id) = 'raportor'
           or created_at >= (select i.submitted_at from public.incidents i where i.id = incident_id))   -- reclamatul nu vede ce s-a scris pe ciornă
      and (
        audience = 'toti'
     or (audience = 'admin' and author_company_id = (select private.my_company_id()))
     or audience = private.incident_role(incident_id))));

drop policy if exists incident_events_read on public.incident_events;
create policy incident_events_read on public.incident_events for select to authenticated using (
  (select private.is_admin()) or (visible_to_parties and private.incident_role(incident_id) is not null));

drop policy if exists incident_analysis_read on public.incident_analysis;
create policy incident_analysis_read on public.incident_analysis for select to authenticated using ((select private.is_admin()));

drop policy if exists company_sanctions_read on public.company_sanctions;
create policy company_sanctions_read on public.company_sanctions for select to authenticated using (
  (select private.is_admin()) or company_id = (select private.my_company_id()));

revoke all on function public.incident_reportable_loads(), public.report_incident(uuid, text, text, text, date, date, numeric, numeric),
  public.add_incident_document(uuid, text, text, text, text, int, text), public.submit_incident(uuid), public.respond_incident(uuid, text, text),
  public.reporter_close_incident(uuid, text, text), public.post_incident_message(uuid, text, text), public.appeal_incident_decision(uuid, text),
  public.request_incident_correction(uuid, text), public.log_incident_action(uuid, text),
  public.admin_incident_set_status(uuid, text, text), public.admin_set_incident_deadline(uuid, int), public.admin_incident_settings(int, int),
  public.admin_incident_analysis(uuid), public.admin_decide_sanction(uuid, boolean, text), public.admin_add_sanction(uuid, text, text, uuid),
  public.admin_lift_sanction(uuid, text), public.admin_incident_stats() from public, anon;
grant execute on function public.incident_reportable_loads(), public.report_incident(uuid, text, text, text, date, date, numeric, numeric),
  public.add_incident_document(uuid, text, text, text, text, int, text), public.submit_incident(uuid), public.respond_incident(uuid, text, text),
  public.reporter_close_incident(uuid, text, text), public.post_incident_message(uuid, text, text), public.appeal_incident_decision(uuid, text),
  public.request_incident_correction(uuid, text), public.log_incident_action(uuid, text),
  public.admin_incident_set_status(uuid, text, text), public.admin_set_incident_deadline(uuid, int), public.admin_incident_settings(int, int),
  public.admin_incident_analysis(uuid), public.admin_decide_sanction(uuid, boolean, text), public.admin_add_sanction(uuid, text, text, uuid),
  public.admin_lift_sanction(uuid, text), public.admin_incident_stats() to authenticated;

-- ---------- Storage: dovezi (privat). Cale: <incident>/<firmă sau „admin”>/<fișier> ----------
-- extragere sigură a ID-ului incidentului din cale (fără cast care poate eșua pe obiectele altor bucket-uri)
create or replace function private.incident_from_path(p_name text) returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end
$$;
revoke all on function private.incident_from_path(text) from public, anon;
grant execute on function private.incident_from_path(text) to authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
      values ('incident-docs', 'incident-docs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
      on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists incident_docs_insert on storage.objects';
    execute $p$create policy incident_docs_insert on storage.objects for insert to authenticated with check (
      case when bucket_id = 'incident-docs' then
        (split_part(name, '/', 2) = (select private.my_company_id())::text and private.incident_role(private.incident_from_path(name)) is not null)
        or (split_part(name, '/', 2) = 'admin' and (select private.is_admin()))
      else false end)$p$;
    -- citire: administratorii; încărcătorul propriului fișier; părțile – doar fișierele înregistrate în incident_documents
    execute 'drop policy if exists incident_docs_read on storage.objects';
    execute $p$create policy incident_docs_read on storage.objects for select to authenticated using (
      case when bucket_id = 'incident-docs' then
        (select private.is_admin())
        or (split_part(name, '/', 2) = (select private.my_company_id())::text and private.incident_role(private.incident_from_path(name)) is not null)
        or exists (select 1 from public.incident_documents d where d.storage_path = name)
      else false end)$p$;
  end if;
end $$;
