-- =====================================================================================================
-- CargoExtra (colete pe traseu) – MVP. Contract: docs/CARGOEXTRA.md (§2, §3, §4, §6, §7).
--
-- Principii:
--  • identitate pe utilizator (auth.uid()), nu pe firmă; company_id opțional;
--  • tabelele au RLS activat; scrierile se fac DOAR prin RPC SECURITY DEFINER (fără politici insert/update/delete);
--  • datele personale (adrese, destinatar) sunt vizibile șoferului abia după confirmarea comenzii de ambele părți;
--  • șoferul nu vede niciodată PIN-urile (extra_order_secrets: doar expeditorul + admin);
--  • acceptarea ofertei e atomică (FOR UPDATE pe ofertă, colet, traseu) și verifică server-side proiecția pe traseu
--    și capacitatea pe segmente; unique pe extra_orders.parcel_id = plasă de siguranță contra rezervării duble;
--  • nu se folosește pgcrypto: valorile aleatoare vin din gen_random_uuid() (CSPRNG în nucleul Postgres).
--  • model contractual PROVIZORIU – nevalidat juridic (vezi docs/CARGOEXTRA.md §9).
-- =====================================================================================================

insert into private.app_settings(key, value) values
  ('cargoextra_enabled', 'false'),
  ('cargoextra_require_verified_driver', 'true'),
  ('cargoextra_commission_pct', '10'),
  ('cargoextra_commission_pct_firma', '10'),
  ('cargoextra_commission_min_eur', '1'),
  ('cargoextra_promo_zero_until', 'null'),
  ('cargoextra_tariffs', '{"documente":{"min":5,"max":10},"pana_la_5kg":{"min":10,"max":20},"5_15kg":{"min":20,"max":35},"15_30kg":{"min":35,"max":60},"biciclete":{"min":40,"max":70},"bagaje_mari":{"min":30,"max":50},"peste_30kg":{"baza":60,"eur_per_kg_peste_30":1.5,"max":250}}'),
  ('cargoextra_cancel_free_hours', '24')
on conflict (key) do nothing;

create sequence if not exists public.extra_order_ref_seq;
revoke all on sequence public.extra_order_ref_seq from public, anon, authenticated;

-- ---------- tabele ----------
create table if not exists public.extra_profiles (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  role                text not null check (role in ('persoana_expeditor','firma_expeditor','sofer_independent','sofer_angajat','firma_transport','destinatar')),
  company_id          uuid references public.companies(id) on delete set null,
  display_name        text not null check (char_length(display_name) between 2 and 40),
  verification        text not null default 'neverificat' check (verification in ('neverificat','in_verificare','verificat','respins')),
  verification_note   text check (char_length(verification_note) <= 500),
  employer_authorized boolean not null default false,
  driver_share_pct    numeric(5,2) check (driver_share_pct is null or driver_share_pct between 0 and 100),
  created_at          timestamptz not null default clock_timestamp(),
  updated_at          timestamptz not null default clock_timestamp()
);

create table if not exists public.extra_routes (
  id                   uuid primary key default gen_random_uuid(),
  driver_user          uuid not null references auth.users(id),
  company_id           uuid references public.companies(id) on delete set null,
  from_city            text not null check (char_length(from_city) between 1 and 80),
  from_country         text not null check (char_length(from_country) between 2 and 60),
  to_city              text not null check (char_length(to_city) between 1 and 80),
  to_country           text not null check (char_length(to_country) between 2 and 60),
  waypoints            jsonb not null check (case when jsonb_typeof(waypoints) = 'array' then jsonb_array_length(waypoints) between 2 and 12 else false end),
  path                 jsonb not null check (case when jsonb_typeof(path) = 'array' then jsonb_array_length(path) between 2 and 600 else false end),
  route_km             numeric(8,1) not null check (route_km >= 0),
  route_source         text not null default 'estimat' check (route_source in ('estimat','osrm')),
  depart_at            timestamptz not null,
  arrive_at            timestamptz not null,
  vehicle_type         text not null check (vehicle_type in ('autoturism','duba','camion_mic','camion','tir')),
  space_note           text check (char_length(space_note) <= 300),
  max_weight_kg        numeric(8,1) not null check (max_weight_kg between 1 and 5000),
  max_volume_l         numeric(9,1) not null check (max_volume_l between 1 and 50000),
  max_length_cm        int check (max_length_cm between 1 and 1500),
  max_width_cm         int check (max_width_cm between 1 and 1500),
  max_height_cm        int check (max_height_cm between 1 and 1500),
  accepted_categories  text[] not null check (cardinality(accepted_categories) >= 1 and accepted_categories <@ array['documente','haine','bagaje','colete_personale','cadouri','piese_auto','biciclete','electronice','scule','obiecte_mici','altele_permise']::text[]),
  max_detour_km        int not null check (max_detour_km in (0,5,10,20,50)),
  pickup_at_address    boolean not null default false,
  delivery_at_address  boolean not null default false,
  meet_at_parking      boolean not null default true,
  min_price_eur        numeric(8,2) not null default 0 check (min_price_eur >= 0 and min_price_eur <= 5000),
  recurrence           text not null default 'none' check (recurrence in ('none','weekly')),
  recurrence_until     date,
  favorite             boolean not null default false,
  status               text not null default 'activ' check (status in ('activ','plin','finalizat','anulat','ascuns')),
  hidden_reason        text check (char_length(hidden_reason) <= 500),
  created_at           timestamptz not null default clock_timestamp(),
  updated_at           timestamptz not null default clock_timestamp(),
  check (arrive_at > depart_at and arrive_at <= depart_at + interval '10 days')
);
create index if not exists extra_routes_driver_idx on public.extra_routes(driver_user, status);
create index if not exists extra_routes_active_idx on public.extra_routes(status, depart_at);

create table if not exists public.extra_parcels (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique,
  sender_user        uuid not null references auth.users(id),
  company_id         uuid references public.companies(id) on delete set null,
  from_city          text not null check (char_length(from_city) between 1 and 80),
  from_country       text not null check (char_length(from_country) between 2 and 60),
  to_city            text not null check (char_length(to_city) between 1 and 80),
  to_country         text not null check (char_length(to_country) between 2 and 60),
  from_lat           double precision not null check (from_lat between -90 and 90),
  from_lon           double precision not null check (from_lon between -180 and 180),
  to_lat             double precision not null check (to_lat between -90 and 90),
  to_lon             double precision not null check (to_lon between -180 and 180),
  available_from     date not null,
  deliver_by         date not null,
  category           text not null check (category in ('documente','haine','bagaje','colete_personale','cadouri','piese_auto','biciclete','electronice','scule','obiecte_mici','altele_permise')),
  description        text not null check (char_length(description) between 20 and 1000),
  weight_kg          numeric(7,2) not null check (weight_kg between 0.05 and 1000),
  length_cm          int not null check (length_cm between 1 and 400),
  width_cm           int not null check (width_cm between 1 and 400),
  height_cm          int not null check (height_cm between 1 and 400),
  declared_value_eur numeric(10,2) not null default 0 check (declared_value_eur between 0 and 20000),
  fragile            boolean not null default false,
  budget_eur         numeric(8,2) not null check (budget_eur between 1 and 5000),
  pickup_mode        text not null check (pickup_mode in ('adresa','parcare')),
  delivery_mode      text not null check (delivery_mode in ('adresa','parcare')),
  meeting_flexible   boolean not null default false,
  content_declared   boolean not null check (content_declared),
  status             text not null default 'publicat' check (status in ('publicat','oferta_primita','rezervat','livrat','anulat','ascuns')),
  hidden_reason      text check (char_length(hidden_reason) <= 500),
  created_at         timestamptz not null default clock_timestamp(),
  updated_at         timestamptz not null default clock_timestamp(),
  check (deliver_by >= available_from)
);
create index if not exists extra_parcels_sender_idx on public.extra_parcels(sender_user, status);
create index if not exists extra_parcels_status_idx on public.extra_parcels(status, created_at desc);

create table if not exists public.extra_parcel_private (
  parcel_id        uuid primary key references public.extra_parcels(id) on delete cascade,
  pickup_address   text check (char_length(pickup_address) <= 300),
  delivery_address text check (char_length(delivery_address) <= 300),
  recipient_name   text check (char_length(recipient_name) <= 80),
  recipient_phone  text check (char_length(recipient_phone) <= 30),
  photos           text[] not null default '{}'
);

create table if not exists public.extra_offers (
  id                uuid primary key default gen_random_uuid(),
  parcel_id         uuid not null references public.extra_parcels(id) on delete cascade,
  route_id          uuid references public.extra_routes(id) on delete set null,
  driver_user       uuid not null references auth.users(id),
  sender_user       uuid not null references auth.users(id),
  direction         text not null check (direction in ('sofer_oferta','client_cerere')),
  price_eur         numeric(8,2) not null check (price_eur between 1 and 5000),
  counter_price_eur numeric(8,2) check (counter_price_eur between 1 and 5000),
  countered_by      text check (countered_by in ('sofer','client')),
  message           text check (char_length(message) <= 500),
  status            text not null default 'activa' check (status in ('activa','contraoferta','acceptata','refuzata','retrasa','expirata')),
  created_at        timestamptz not null default clock_timestamp(),
  updated_at        timestamptz not null default clock_timestamp(),
  check (driver_user <> sender_user)
);
create unique index if not exists extra_offers_open_uq on public.extra_offers(parcel_id, driver_user) where status in ('activa','contraoferta');
create index if not exists extra_offers_driver_idx on public.extra_offers(driver_user);
create index if not exists extra_offers_sender_idx on public.extra_offers(sender_user);

create table if not exists public.extra_orders (
  id                    uuid primary key default gen_random_uuid(),
  ref                   text not null unique default ('CXO-' || to_char(clock_timestamp(), 'YYYY') || '-' || lpad(nextval('public.extra_order_ref_seq')::text, 6, '0')),
  parcel_id             uuid not null references public.extra_parcels(id) on delete restrict,   -- unicitate parțială mai jos (previne rezervarea dublă)
  offer_id              uuid not null unique references public.extra_offers(id) on delete restrict,
  route_id              uuid references public.extra_routes(id) on delete set null,
  driver_user           uuid not null references auth.users(id),
  sender_user           uuid not null references auth.users(id),
  company_id            uuid references public.companies(id) on delete set null,
  price_eur             numeric(8,2) not null check (price_eur >= 1),
  commission_pct        numeric(5,2) not null check (commission_pct between 0 and 100),
  commission_eur        numeric(8,2) not null check (commission_eur >= 0),
  net_eur               numeric(8,2) not null check (net_eur >= 0),
  pickup_km             numeric(8,2) not null,
  drop_km               numeric(8,2) not null,
  weight_kg             numeric(7,2) not null,
  volume_l              numeric(9,2) not null,
  status                text not null default 'rezervat' check (status in ('rezervat','confirmat','asteapta_preluarea','preluat','in_tranzit','aproape_destinatie','asteapta_predarea','livrat','anulat','incident')),
  confirmed_by_sender   boolean not null default false,
  confirmed_by_driver   boolean not null default false,
  terms_version         text not null,
  terms_snapshot        jsonb not null,
  pickup_confirmed_at   timestamptz,
  pickup_weight_kg      numeric(7,2),
  pickup_content_ok     boolean,
  delivered_at          timestamptz,
  cancelled_at          timestamptz,
  cancelled_by          text check (cancelled_by in ('sofer','client','admin')),
  cancel_reason         text check (char_length(cancel_reason) <= 500),
  pin_error             text,           -- mesaj după un PIN greșit (excepția ar anula contorul de încercări; vezi extra_confirm_pickup)
  payment_status        text not null default 'neintegrat',
  created_at            timestamptz not null default clock_timestamp(),
  updated_at            timestamptz not null default clock_timestamp(),
  check (pickup_km < drop_km and driver_user <> sender_user)
);
-- plasă de siguranță contra rezervării duble; comenzile anulate nu blochează re-rezervarea coletului (abatere față de „unique” simplu din contract)
create unique index if not exists extra_orders_parcel_active_uq on public.extra_orders(parcel_id) where status <> 'anulat';
create index if not exists extra_orders_route_idx on public.extra_orders(route_id, status);
create index if not exists extra_orders_driver_idx on public.extra_orders(driver_user);
create index if not exists extra_orders_sender_idx on public.extra_orders(sender_user);

create table if not exists public.extra_order_secrets (
  order_id       uuid primary key references public.extra_orders(id) on delete cascade,
  pickup_pin     text not null check (pickup_pin ~ '^[0-9]{6}$'),
  delivery_pin   text not null check (delivery_pin ~ '^[0-9]{6}$'),
  tracking_token text not null unique check (tracking_token ~ '^[0-9a-f]{32}$'),
  pin_attempts   int not null default 0 check (pin_attempts >= 0)
);

create table if not exists public.extra_order_events (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.extra_orders(id) on delete cascade,
  at          timestamptz not null default clock_timestamp(),
  actor_user  uuid,
  actor_role  text not null check (actor_role in ('sofer','client','admin','sistem','destinatar')),
  event       text not null,
  from_status text,
  to_status   text,
  details     jsonb not null default '{}'
);
create index if not exists extra_order_events_order_idx on public.extra_order_events(order_id, at);

create table if not exists public.extra_messages (
  id          bigint generated always as identity primary key,
  parcel_id   uuid not null references public.extra_parcels(id) on delete cascade,
  driver_user uuid not null references auth.users(id),
  author_user uuid not null references auth.users(id),
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default clock_timestamp(),
  read_at     timestamptz
);
create index if not exists extra_messages_thread_idx on public.extra_messages(parcel_id, driver_user, created_at);

create table if not exists public.extra_ratings (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.extra_orders(id) on delete cascade,
  rater_user     uuid not null references auth.users(id),
  ratee_user     uuid not null references auth.users(id),
  ratee_role     text not null check (ratee_role in ('sofer','client')),
  stars          int not null check (stars between 1 and 5),
  criteria       jsonb not null default '{}',
  comment        text check (char_length(comment) <= 1000),
  disputed       boolean not null default false,
  dispute_reason text check (char_length(dispute_reason) <= 1000),
  dispute_status text check (dispute_status in ('deschisa','mentinuta','ascunsa')),
  hidden         boolean not null default false,
  flagged_abuse  boolean not null default false,
  admin_note     text check (char_length(admin_note) <= 1000),
  created_at     timestamptz not null default clock_timestamp(),
  unique (order_id, rater_user)
);
create index if not exists extra_ratings_ratee_idx on public.extra_ratings(ratee_user);

create table if not exists public.extra_incidents (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.extra_orders(id) on delete cascade,
  reporter_user uuid not null references auth.users(id),
  kind          text not null check (kind in ('colet_deteriorat','colet_pierdut','colet_nelivrat','intarziere','neprezentare_client','neprezentare_sofer','continut_diferit','greutate_dimensiuni_incorecte','neplata','bani_suplimentari','suspiciune_frauda')),
  description   text not null check (char_length(description) between 20 and 4000),
  status        text not null default 'deschis' check (status in ('deschis','raspuns_primit','in_analiza','rezolvat','respins')),
  response      text check (char_length(response) <= 4000),
  responded_at  timestamptz,
  decision_note text check (char_length(decision_note) <= 2000),
  decided_by    uuid,
  decided_at    timestamptz,
  created_at    timestamptz not null default clock_timestamp()
);
create index if not exists extra_incidents_order_idx on public.extra_incidents(order_id);
create index if not exists extra_incidents_status_idx on public.extra_incidents(status);

-- ---------- triggere: imuabilitate, audit, updated_at ----------
drop trigger if exists extra_order_events_immutable on public.extra_order_events;
create trigger extra_order_events_immutable before update or delete on public.extra_order_events for each row execute function private.forbid_change();

create or replace function private.extra_messages_guard() returns trigger language plpgsql set search_path = public, private as $$
begin
  if new.id is distinct from old.id or new.parcel_id is distinct from old.parcel_id or new.driver_user is distinct from old.driver_user
     or new.author_user is distinct from old.author_user or new.body is distinct from old.body or new.created_at is distinct from old.created_at then
    raise exception 'Mesajele sunt imuabile (se poate marca doar citirea)' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists extra_messages_immutable on public.extra_messages;
create trigger extra_messages_immutable before update on public.extra_messages for each row execute function private.extra_messages_guard();

do $$ declare t text; begin
  foreach t in array array['extra_profiles','extra_routes','extra_parcels','extra_offers','extra_orders','extra_ratings','extra_incidents'] loop
    execute format('drop trigger if exists audit on public.%I', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
  foreach t in array array['extra_profiles','extra_routes','extra_parcels','extra_offers','extra_orders'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- ---------- ajutoare mici ----------
create or replace function private.extra_req(p_ok boolean, p_msg text) returns void language plpgsql immutable set search_path = '' as $$
begin if p_ok is not true then raise exception '%', p_msg using errcode = '22023'; end if; end $$;

create or replace function private.extra_num(p_key text, p_def numeric) returns numeric language sql stable security definer set search_path = public, private as $$
  select coalesce((select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end from private.app_settings where key = p_key), p_def) $$;
create or replace function private.extra_flag(p_key text, p_def boolean) returns boolean language sql stable security definer set search_path = public, private as $$
  select coalesce((select case when jsonb_typeof(value) = 'boolean' then (value #>> '{}')::boolean end from private.app_settings where key = p_key), p_def) $$;

-- gardă comună: autentificat; modul activ sau admin; profil existent
create or replace function private.extra_guard(p_need_profile boolean default true) returns public.extra_profiles
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '42501'; end if;
  if not private.extra_flag('cargoextra_enabled', false) and not private.is_admin() then
    raise exception 'CargoExtra nu este activ încă' using errcode = '42501';
  end if;
  select * into pr from extra_profiles where user_id = auth.uid();
  if p_need_profile and not found then raise exception 'Creează mai întâi profilul CargoExtra' using errcode = '42501'; end if;
  return pr;
end $$;

create or replace function private.extra_admin_only() returns void language plpgsql security definer set search_path = public, private as $$
begin if auth.uid() is null or not private.is_admin() then raise exception 'Doar administratorii au acces' using errcode = '42501'; end if; end $$;

create or replace function private.extra_is_driver_role(p_role text) returns boolean language sql immutable set search_path = '' as $$
  select p_role in ('sofer_independent','sofer_angajat','firma_transport') $$;

-- notificare per utilizator, cu dedupe (index unic parțial pe notifications.dedupe_key)
create or replace function private.extra_notify(p_user uuid, p_title text, p_body text, p_link text, p_dedupe text default null) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if p_user is null then return; end if;
  insert into notifications(user_id, kind, title, body, link, dedupe_key) values (p_user, 'extra', p_title, p_body, p_link, p_dedupe)
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
exception when unique_violation then null;
end $$;

create or replace function private.extra_notify_admins(p_title text, p_body text, p_link text, p_dedupe text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare u record;
begin
  for u in select id from profiles where is_admin loop
    perform private.extra_notify(u.id, p_title, p_body, p_link, case when p_dedupe is null then null else p_dedupe || ':' || u.id end);
  end loop;
end $$;

create or replace function private.extra_event(p_order uuid, p_role text, p_event text, p_from text, p_to text, p_details jsonb default '{}') returns void
language plpgsql security definer set search_path = public, private as $$
begin
  insert into extra_order_events(order_id, actor_user, actor_role, event, from_status, to_status, details)
  values (p_order, auth.uid(), p_role, p_event, p_from, p_to, coalesce(p_details, '{}'));
end $$;

create or replace function private.extra_refresh_parcel(p_parcel uuid) returns void language plpgsql security definer set search_path = public, private as $$
begin
  update extra_parcels set status = case when exists (select 1 from extra_offers where parcel_id = p_parcel and status in ('activa','contraoferta')) then 'oferta_primita' else 'publicat' end
   where id = p_parcel and status in ('publicat','oferta_primita');
end $$;

-- coduri / secrete (fără pgcrypto)
create or replace function private.extra_pin() returns text language sql volatile set search_path = '' as $$
  select lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0') $$;
create or replace function private.extra_token() returns text language sql volatile set search_path = '' as $$
  select md5(gen_random_uuid()::text || gen_random_uuid()::text) $$;
create or replace function private.extra_parcel_code() returns text language plpgsql volatile set search_path = public, private as $$
declare alpha constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; h text; c text; i int; tries int := 0;
begin
  loop
    h := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    c := '';
    for i in 0 .. 7 loop
      c := c || substr(alpha, (('x' || substr(h, i * 2 + 1, 2))::bit(8)::int % 32) + 1, 1);
    end loop;
    c := 'CX-' || substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists (select 1 from extra_parcels where code = c);
    tries := tries + 1;
    if tries > 20 then raise exception 'Nu s-a putut genera codul coletului' using errcode = '55000'; end if;
  end loop;
  return c;
end $$;

-- conținut interzis: potrivire pe cuvinte, fără diacritice, case-insensitive
create or replace function private.extra_forbidden(p_text text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(translate(lower(p_text), 'ăâîșşțţéèëöüäß', 'aaisstteeeouas'), '') ~
    '\y(drog|droguri|cannabis|canabis|marijuana|marihuana|cocaina|heroina|amfetamina|metamfetamina|arma|arme|pistol|pistoale|revolver|munitie|munitii|exploziv|explozivi|explozibil|artificii|petarde|benzina|motorina|butelie|butelii|acid|acizi|numerar|contrabanda|bani\s+cash|bani\s+gheata|gaz\s+butelie|continut\s+necunoscut|tigari\s+fara\s+timbru|tigari\s+de\s+contrabanda|medicamente\s+cu\s+reteta|medicamente\s+pe\s+reteta)\y' $$;

-- ---------- geometrie: proiecție echirectangulară locală pe fiecare segment (km cumulați × 1,22 = factor rutier) ----------
create or replace function private.extra_path_len(p_path jsonb) returns numeric language plpgsql immutable set search_path = public, private as $$
declare n int := jsonb_array_length(p_path); i int; cum double precision := 0; alat double precision; alon double precision; blat double precision; blon double precision;
begin
  for i in 0 .. n - 2 loop
    alat := (p_path -> i ->> 0)::float8; alon := (p_path -> i ->> 1)::float8; blat := (p_path -> (i + 1) ->> 0)::float8; blon := (p_path -> (i + 1) ->> 1)::float8;
    cum := cum + sqrt(power((blon - alon) * cos(radians((alat + blat) / 2)) * 111.195, 2) + power((blat - alat) * 111.195, 2));
  end loop;
  return round((cum * 1.22)::numeric, 1);
end $$;

create or replace function private.extra_project(p_path jsonb, p_lat double precision, p_lon double precision, out km_along numeric, out dist_km numeric)
language plpgsql immutable set search_path = public, private as $$
declare n int := jsonb_array_length(p_path); i int; cum double precision := 0; best double precision := null; best_km double precision := 0;
  alat double precision; alon double precision; blat double precision; blon double precision; cx double precision;
  bx double precision; by_ double precision; px double precision; py double precision; seg double precision; t double precision; d double precision;
begin
  for i in 0 .. n - 2 loop
    alat := (p_path -> i ->> 0)::float8; alon := (p_path -> i ->> 1)::float8; blat := (p_path -> (i + 1) ->> 0)::float8; blon := (p_path -> (i + 1) ->> 1)::float8;
    cx := cos(radians((alat + blat) / 2));
    bx := (blon - alon) * cx * 111.195; by_ := (blat - alat) * 111.195;
    px := (p_lon - alon) * cx * 111.195; py := (p_lat - alat) * 111.195;
    seg := sqrt(bx * bx + by_ * by_);
    if seg = 0 then t := 0; else t := greatest(0, least(1, (px * bx + py * by_) / (seg * seg))); end if;
    d := sqrt(power(px - t * bx, 2) + power(py - t * by_, 2));
    if best is null or d < best then best := d; best_km := (cum + t * seg) * 1.22; end if;
    cum := cum + seg;
  end loop;
  km_along := round(best_km::numeric, 2); dist_km := round(best::numeric, 2);
end $$;

-- validare path/waypoints (2–600 / 2–12 puncte; lat ∈ [-90,90], lon ∈ [-180,180])
create or replace function private.extra_check_geometry(p_path jsonb, p_waypoints jsonb) returns void language plpgsql immutable set search_path = public, private as $$
declare e jsonb;
begin
  if p_path is null or jsonb_typeof(p_path) <> 'array' or jsonb_array_length(p_path) not between 2 and 600 then
    raise exception 'Traseul trebuie să aibă între 2 și 600 de puncte' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_path) loop
    if jsonb_typeof(e) <> 'array' or jsonb_array_length(e) <> 2 or jsonb_typeof(e -> 0) <> 'number' or jsonb_typeof(e -> 1) <> 'number'
       or (e ->> 0)::float8 not between -90 and 90 or (e ->> 1)::float8 not between -180 and 180 then
      raise exception 'Puncte de traseu invalide (lat între -90 și 90, lon între -180 și 180)' using errcode = '22023'; end if;
  end loop;
  if p_waypoints is null or jsonb_typeof(p_waypoints) <> 'array' or jsonb_array_length(p_waypoints) not between 2 and 12 then
    raise exception 'Localitățile intermediare trebuie să fie între 2 și 12' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_waypoints) loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'name') <> 'string' or char_length(e ->> 'name') not between 1 and 80
       or jsonb_typeof(e -> 'lat') <> 'number' or jsonb_typeof(e -> 'lon') <> 'number'
       or (e ->> 'lat')::float8 not between -90 and 90 or (e ->> 'lon')::float8 not between -180 and 180 then
      raise exception 'Localitate intermediară invalidă' using errcode = '22023'; end if;
    perform private.assert_clean(e ->> 'name', 'localitate', 80);
    perform private.assert_clean(e ->> 'country', 'țară', 60);
  end loop;
end $$;

-- încărcarea maximă (greutate, volum) a comenzilor active pe intervalul [a, b) al traseului; intervale semi-deschise:
-- două colete care se ating într-un punct (drop = pickup) NU se suprapun. Încărcarea e constantă pe porțiuni,
-- deci e suficient să evaluăm în a și în fiecare pickup_km din (a, b).
create or replace function private.extra_range_peak(p_route uuid, p_a numeric, p_b numeric, out w numeric, out v numeric)
language plpgsql stable security definer set search_path = public, private as $$
begin
  select coalesce(max(s.sw), 0), coalesce(max(s.sv), 0) into w, v from (
    select x.x, coalesce(sum(o.weight_kg), 0) as sw, coalesce(sum(o.volume_l), 0) as sv
      from (select p_a as x
            union select o2.pickup_km from extra_orders o2
              where o2.route_id = p_route and o2.status not in ('anulat','livrat') and o2.pickup_km > p_a and o2.pickup_km < p_b) x
      left join extra_orders o on o.route_id = p_route and o.status not in ('anulat','livrat') and o.pickup_km <= x.x and x.x < o.drop_km
     group by x.x) s;
end $$;

-- potrivire orientativă traseu–colet (pentru notificări); verificarea autoritară se face în extra_accept_offer
create or replace function private.extra_match(r public.extra_routes, p public.extra_parcels) returns boolean
language plpgsql stable security definer set search_path = public, private as $$
declare a record; b record;
begin
  if r.status <> 'activ' or p.status not in ('publicat','oferta_primita') or r.driver_user = p.sender_user then return false; end if;
  if not (p.category = any (r.accepted_categories)) or p.weight_kg > r.max_weight_kg then return false; end if;
  if (p.length_cm::numeric * p.width_cm * p.height_cm / 1000) > r.max_volume_l then return false; end if;
  if r.arrive_at::date < p.available_from or r.depart_at::date > p.deliver_by then return false; end if;
  select * into a from private.extra_project(r.path, p.from_lat, p.from_lon);
  select * into b from private.extra_project(r.path, p.to_lat, p.to_lon);
  if a.km_along >= b.km_along then return false; end if;
  if greatest(a.dist_km, b.dist_km) > r.max_detour_km + 2 then return false; end if;
  return true;
end $$;

create or replace function private.extra_route_candidates(p_route uuid) returns table(parcel_id uuid)
language plpgsql stable security definer set search_path = public, private as $$
declare r extra_routes; p extra_parcels;
begin
  select * into r from extra_routes where id = p_route;
  if not found then return; end if;
  for p in select * from extra_parcels where status in ('publicat','oferta_primita') and sender_user <> r.driver_user order by created_at desc limit 200 loop
    if private.extra_match(r, p) then parcel_id := p.id; return next; end if;
  end loop;
end $$;

-- ---------- helperi pentru politici RLS ----------
create or replace function private.extra_is_sender(p_parcel uuid) returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from extra_parcels where id = p_parcel and sender_user = auth.uid()) $$;
create or replace function private.extra_order_party(p_order uuid) returns text language sql stable security definer set search_path = public, private as $$
  select case when sender_user = auth.uid() then 'client' when driver_user = auth.uid() then 'sofer' end from extra_orders where id = p_order $$;
-- șoferul vede datele private doar după ce comanda e confirmată de ambele părți și încă activă
create or replace function private.extra_driver_sees_private(p_parcel uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from extra_orders o where o.parcel_id = p_parcel and o.driver_user = p_user and o.confirmed_by_sender and o.confirmed_by_driver
                  and o.status in ('confirmat','asteapta_preluarea','preluat','in_tranzit','aproape_destinatie','asteapta_predarea','incident')) $$;

-- ---------- RLS ----------
alter table public.extra_profiles       enable row level security;
alter table public.extra_routes         enable row level security;
alter table public.extra_parcels        enable row level security;
alter table public.extra_parcel_private enable row level security;
alter table public.extra_offers         enable row level security;
alter table public.extra_orders         enable row level security;
alter table public.extra_order_secrets  enable row level security;
alter table public.extra_order_events   enable row level security;
alter table public.extra_messages       enable row level security;
alter table public.extra_ratings        enable row level security;
alter table public.extra_incidents      enable row level security;

revoke all on public.extra_profiles, public.extra_routes, public.extra_parcels, public.extra_parcel_private, public.extra_offers, public.extra_orders,
  public.extra_order_secrets, public.extra_order_events, public.extra_messages, public.extra_ratings, public.extra_incidents from anon, authenticated;
grant select on public.extra_profiles, public.extra_routes, public.extra_parcels, public.extra_parcel_private, public.extra_offers, public.extra_orders,
  public.extra_order_secrets, public.extra_order_events, public.extra_messages, public.extra_ratings, public.extra_incidents to authenticated;
-- (fără politici/granturi insert/update/delete: toate scrierile trec prin RPC)

drop policy if exists extra_profiles_sel on public.extra_profiles;
create policy extra_profiles_sel on public.extra_profiles for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists extra_routes_sel on public.extra_routes;
create policy extra_routes_sel on public.extra_routes for select to authenticated using (driver_user = (select auth.uid()) or (select private.is_admin()));

drop policy if exists extra_parcels_sel on public.extra_parcels;
create policy extra_parcels_sel on public.extra_parcels for select to authenticated using (
  sender_user = (select auth.uid()) or (select private.is_admin())
  or exists (select 1 from public.extra_orders o where o.parcel_id = extra_parcels.id and o.driver_user = (select auth.uid()) and o.status <> 'anulat'));

drop policy if exists extra_parcel_private_sel on public.extra_parcel_private;
create policy extra_parcel_private_sel on public.extra_parcel_private for select to authenticated using (
  (select private.extra_is_sender(parcel_id)) or (select private.is_admin()) or (select private.extra_driver_sees_private(parcel_id, (select auth.uid()))));

drop policy if exists extra_offers_sel on public.extra_offers;
create policy extra_offers_sel on public.extra_offers for select to authenticated using (
  driver_user = (select auth.uid()) or sender_user = (select auth.uid()) or (select private.is_admin()));

drop policy if exists extra_orders_sel on public.extra_orders;
create policy extra_orders_sel on public.extra_orders for select to authenticated using (
  driver_user = (select auth.uid()) or sender_user = (select auth.uid()) or (select private.is_admin()));

drop policy if exists extra_order_secrets_sel on public.extra_order_secrets;
create policy extra_order_secrets_sel on public.extra_order_secrets for select to authenticated using (
  (select private.extra_order_party(order_id)) = 'client' or (select private.is_admin()));

drop policy if exists extra_order_events_sel on public.extra_order_events;
create policy extra_order_events_sel on public.extra_order_events for select to authenticated using (
  (select private.extra_order_party(order_id)) is not null or (select private.is_admin()));

drop policy if exists extra_messages_sel on public.extra_messages;
create policy extra_messages_sel on public.extra_messages for select to authenticated using (
  driver_user = (select auth.uid()) or (select private.extra_is_sender(parcel_id)) or (select private.is_admin()));

drop policy if exists extra_ratings_sel on public.extra_ratings;
create policy extra_ratings_sel on public.extra_ratings for select to authenticated using (
  rater_user = (select auth.uid()) or ratee_user = (select auth.uid()) or (select private.is_admin()));

drop policy if exists extra_incidents_sel on public.extra_incidents;
create policy extra_incidents_sel on public.extra_incidents for select to authenticated using (
  (select private.extra_order_party(order_id)) is not null or (select private.is_admin()));

-- ---------- view-uri publice ----------
-- Alegere: view-urile rulează cu drepturile proprietarului (NU security_invoker), ca loads_public: anonimii nu au drept pe
-- tabele, iar view-ul expune doar coloane sigure (fără adrese, destinatar, telefoane). description și declared_value_eur
-- apar doar pentru utilizatori autentificați (auth.uid() is not null).
create or replace view public.extra_routes_public as
select r.id, r.from_city, r.from_country, r.to_city, r.to_country, r.waypoints, r.path, r.route_km, r.route_source, r.depart_at, r.arrive_at,
       r.vehicle_type, r.space_note,
       greatest(r.max_weight_kg - pk.w, 0) as free_weight_kg, greatest(r.max_volume_l - pk.v, 0) as free_volume_l,
       r.max_weight_kg, r.max_volume_l, r.max_length_cm, r.max_width_cm, r.max_height_cm,
       r.accepted_categories, r.max_detour_km, r.pickup_at_address, r.delivery_at_address, r.meet_at_parking, r.min_price_eur, r.recurrence,
       r.driver_user, pr.display_name as driver_name, (pr.verification = 'verificat') as driver_verified
from public.extra_routes r
join public.extra_profiles pr on pr.user_id = r.driver_user
cross join lateral private.extra_range_peak(r.id, -1, 1000000) pk
where r.status = 'activ' and r.depart_at > now() - interval '1 day';

create or replace view public.extra_parcels_public as
select p.id, p.code, p.from_city, p.from_country, p.to_city, p.to_country, p.from_lat, p.from_lon, p.to_lat, p.to_lon,
       p.available_from, p.deliver_by, p.category,
       case when auth.uid() is not null then p.description end as description,
       p.weight_kg, p.length_cm, p.width_cm, p.height_cm, round(p.length_cm::numeric * p.width_cm * p.height_cm / 1000, 1) as volume_l,
       p.fragile, p.budget_eur, p.pickup_mode, p.delivery_mode, p.meeting_flexible,
       case when auth.uid() is not null then p.declared_value_eur end as declared_value_eur,
       p.sender_user, p.status, p.created_at,
       (select count(*)::int from public.extra_offers o where o.parcel_id = p.id and o.status in ('activa','contraoferta')) as open_offers
from public.extra_parcels p
where p.status in ('publicat','oferta_primita');

revoke all on public.extra_routes_public, public.extra_parcels_public from public, anon, authenticated;
grant select on public.extra_routes_public, public.extra_parcels_public to anon, authenticated;

-- =====================================================================================================
-- RPC
-- =====================================================================================================

create or replace function public.extra_config() returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'enabled', private.extra_flag('cargoextra_enabled', false),
    'commission_pct', private.extra_num('cargoextra_commission_pct', 10),
    'commission_pct_firma', private.extra_num('cargoextra_commission_pct_firma', 10),
    'commission_min_eur', private.extra_num('cargoextra_commission_min_eur', 1),
    'promo_zero_until', private.setting('cargoextra_promo_zero_until'),
    'tariffs', private.setting('cargoextra_tariffs'),
    'require_verified_driver', private.extra_flag('cargoextra_require_verified_driver', true),
    'cancel_free_hours', private.extra_num('cargoextra_cancel_free_hours', 24)) $$;

create or replace function public.extra_upsert_profile(p_role text, p_display_name text) returns public.extra_profiles
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; comp uuid; nm text := btrim(coalesce(p_display_name, ''));
begin
  perform private.extra_guard(false);
  perform private.rate_limit('extra_profile', 30, interval '1 day');
  perform private.extra_req(p_role in ('persoana_expeditor','firma_expeditor','sofer_independent','sofer_angajat','firma_transport','destinatar'), 'Rol invalid');
  perform private.extra_req(char_length(nm) between 2 and 40, 'Numele afișat are între 2 și 40 de caractere');
  perform private.assert_clean(nm, 'nume afișat', 40);
  if p_role in ('firma_expeditor','firma_transport') then
    comp := private.my_company_id();
    if comp is null then raise exception 'Rolul de firmă necesită o firmă înregistrată în cont' using errcode = '22023'; end if;
  end if;
  insert into extra_profiles(user_id, role, company_id, display_name) values (auth.uid(), p_role, comp, nm)
  on conflict (user_id) do update set
    verification = case when extra_profiles.role <> excluded.role then 'neverificat' else extra_profiles.verification end,
    employer_authorized = case when extra_profiles.role <> excluded.role then false else extra_profiles.employer_authorized end,
    role = excluded.role, company_id = excluded.company_id, display_name = excluded.display_name
  returning * into pr;
  return pr;
end $$;

create or replace function public.extra_request_verification(p_note text) returns public.extra_profiles
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles;
begin
  pr := private.extra_guard();
  perform private.assert_clean(p_note, 'notă', 500);
  if pr.verification = 'verificat' then raise exception 'Profilul este deja verificat' using errcode = '22023'; end if;
  perform private.rate_limit('extra_verif', 5, interval '1 day');
  update extra_profiles set verification = 'in_verificare', verification_note = nullif(btrim(p_note), '') where user_id = auth.uid() returning * into pr;
  perform private.extra_notify_admins('CargoExtra: profil de verificat', pr.display_name || ' a cerut verificarea profilului.', '#/extra/admin', 'extra-verif:' || auth.uid() || ':' || to_char(now(), 'YYYYMMDDHH24'));
  return pr;
end $$;

create or replace function public.extra_publish_route(p jsonb) returns public.extra_routes
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; r extra_routes; n int;
  v_fc text; v_fco text; v_tc text; v_tco text; v_depart timestamptz; v_arrive timestamptz; v_veh text; v_note text;
  v_w numeric; v_vol numeric; v_l int; v_wd int; v_h int; v_cats text[]; v_det int; v_pa boolean; v_da boolean; v_mp boolean;
  v_min numeric; v_rec text; v_until date; v_fav boolean; v_src text;
begin
  pr := private.extra_guard();
  if not private.extra_is_driver_role(pr.role) then raise exception 'Doar profilurile de transportator pot publica trasee' using errcode = '42501'; end if;
  if pr.role = 'sofer_angajat' and not pr.employer_authorized then
    raise exception 'Șoferii angajați au nevoie de autorizarea angajatorului, confirmată de un administrator' using errcode = '42501'; end if;
  perform private.rate_limit('extra_route', 20, interval '1 day');
  perform private.extra_req(p is not null and jsonb_typeof(p) = 'object', 'Cerere invalidă');
  begin
    v_fc := nullif(btrim(p ->> 'from_city'), ''); v_fco := nullif(btrim(p ->> 'from_country'), '');
    v_tc := nullif(btrim(p ->> 'to_city'), ''); v_tco := nullif(btrim(p ->> 'to_country'), '');
    v_depart := (p ->> 'depart_at')::timestamptz; v_arrive := (p ->> 'arrive_at')::timestamptz;
    v_veh := p ->> 'vehicle_type'; v_note := nullif(btrim(p ->> 'space_note'), '');
    v_w := (p ->> 'max_weight_kg')::numeric; v_vol := (p ->> 'max_volume_l')::numeric;
    v_l := (p ->> 'max_length_cm')::int; v_wd := (p ->> 'max_width_cm')::int; v_h := (p ->> 'max_height_cm')::int;
    v_det := (p ->> 'max_detour_km')::int;
    v_pa := coalesce((p ->> 'pickup_at_address')::boolean, false); v_da := coalesce((p ->> 'delivery_at_address')::boolean, false);
    v_mp := coalesce((p ->> 'meet_at_parking')::boolean, true);
    v_min := coalesce((p ->> 'min_price_eur')::numeric, 0);
    v_rec := coalesce(p ->> 'recurrence', 'none'); v_until := (p ->> 'recurrence_until')::date;
    v_fav := coalesce((p ->> 'favorite')::boolean, false); v_src := coalesce(p ->> 'route_source', 'estimat');
    if jsonb_typeof(p -> 'accepted_categories') <> 'array' then raise exception 'Categorii invalide' using errcode = '22023'; end if;
    v_cats := array(select jsonb_array_elements_text(p -> 'accepted_categories'));
  exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format or invalid_parameter_value or null_value_not_allowed then
    raise exception 'Date invalide în cerere' using errcode = '22023';
  end;
  perform private.extra_req(v_fc is not null and v_tc is not null and v_fco is not null and v_tco is not null, 'Localitatea și țara de plecare și de sosire sunt obligatorii');
  perform private.assert_clean(v_fc, 'localitate plecare', 80); perform private.assert_clean(v_tc, 'localitate sosire', 80);
  perform private.assert_clean(v_fco, 'țară plecare', 60); perform private.assert_clean(v_tco, 'țară sosire', 60);
  perform private.assert_clean(v_note, 'compartiment', 300);
  perform private.extra_check_geometry(p -> 'path', p -> 'waypoints');
  perform private.extra_req(v_depart is not null and v_arrive is not null and v_depart > now() - interval '1 hour', 'Data plecării nu poate fi în trecut');
  perform private.extra_req(v_arrive > v_depart and v_arrive <= v_depart + interval '10 days', 'Sosirea trebuie să fie după plecare, cel mult 10 zile');
  perform private.extra_req(v_veh in ('autoturism','duba','camion_mic','camion','tir'), 'Tip de vehicul invalid');
  perform private.extra_req(v_w between 1 and 5000, 'Greutatea maximă trebuie să fie între 1 și 5000 kg');
  perform private.extra_req(v_vol between 1 and 50000, 'Volumul maxim trebuie să fie între 1 și 50000 l');
  perform private.extra_req((v_l is null or v_l between 1 and 1500) and (v_wd is null or v_wd between 1 and 1500) and (v_h is null or v_h between 1 and 1500), 'Dimensiuni maxime invalide');
  perform private.extra_req(cardinality(v_cats) >= 1 and v_cats <@ array['documente','haine','bagaje','colete_personale','cadouri','piese_auto','biciclete','electronice','scule','obiecte_mici','altele_permise']::text[], 'Categorii acceptate invalide');
  perform private.extra_req(v_det in (0,5,10,20,50), 'Abaterea maximă trebuie să fie 0, 5, 10, 20 sau 50 km');
  perform private.extra_req(v_min between 0 and 5000, 'Prețul minim trebuie să fie între 0 și 5000 €');
  perform private.extra_req(v_rec in ('none','weekly'), 'Recurență invalidă');
  perform private.extra_req(v_rec = 'none' or (v_until is not null and v_until > v_depart::date), 'Recurența săptămânală cere o dată de sfârșit ulterioară plecării');
  perform private.extra_req(v_src in ('estimat','osrm'), 'Sursă de traseu invalidă');
  insert into extra_routes(driver_user, company_id, from_city, from_country, to_city, to_country, waypoints, path, route_km, route_source, depart_at, arrive_at,
      vehicle_type, space_note, max_weight_kg, max_volume_l, max_length_cm, max_width_cm, max_height_cm, accepted_categories, max_detour_km,
      pickup_at_address, delivery_at_address, meet_at_parking, min_price_eur, recurrence, recurrence_until, favorite)
  values (auth.uid(), pr.company_id, v_fc, v_fco, v_tc, v_tco, p -> 'waypoints', p -> 'path', private.extra_path_len(p -> 'path'), v_src, v_depart, v_arrive,
      v_veh, v_note, v_w, v_vol, v_l, v_wd, v_h, v_cats, v_det, v_pa, v_da, v_mp, v_min, v_rec, case when v_rec = 'weekly' then v_until end, v_fav)
  returning * into r;
  select count(*) into n from private.extra_route_candidates(r.id);
  if n > 0 then
    perform private.extra_notify(auth.uid(), 'Colete compatibile cu traseul tău', n || ' colete publicate sunt pe traseul ' || r.from_city || ' → ' || r.to_city || '.', '#/extra/traseu/' || r.id, 'extra-route:' || r.id);
  end if;
  return r;
end $$;

create or replace function public.extra_update_route_status(p_route uuid, p_status text) returns void
language plpgsql security definer set search_path = public, private as $$
declare r extra_routes; o record;
begin
  perform private.extra_guard();
  select * into r from extra_routes where id = p_route for update;
  if not found or r.driver_user <> auth.uid() then raise exception 'Traseul nu există sau nu îți aparține' using errcode = '42501'; end if;
  perform private.extra_req(p_status in ('activ','plin','finalizat','anulat'), 'Status invalid');
  if r.status in ('finalizat','anulat','ascuns') then raise exception 'Traseul nu mai poate fi modificat (%).', r.status using errcode = '22023'; end if;
  if p_status in ('finalizat','anulat') and exists (select 1 from extra_orders where route_id = p_route and status not in ('anulat','livrat')) then
    raise exception 'Traseul are comenzi active; anulează-le întâi' using errcode = '22023'; end if;
  update extra_routes set status = p_status where id = p_route;
  if p_status in ('finalizat','anulat') then
    for o in with u as (update extra_offers set status = 'expirata' where route_id = p_route and status in ('activa','contraoferta') returning parcel_id) select parcel_id from u loop
      perform private.extra_refresh_parcel(o.parcel_id);
    end loop;
  end if;
end $$;

create or replace function public.extra_set_route_favorite(p_route uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.extra_guard();
  update extra_routes set favorite = coalesce(p_on, false) where id = p_route and driver_user = auth.uid();
  if not found then raise exception 'Traseul nu există sau nu îți aparține' using errcode = '42501'; end if;
end $$;

create or replace function public.extra_republish_route(p_route uuid, p_depart timestamptz, p_arrive timestamptz) returns public.extra_routes
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; src extra_routes; r extra_routes; n int;
begin
  pr := private.extra_guard();
  select * into src from extra_routes where id = p_route;
  if not found or src.driver_user <> auth.uid() then raise exception 'Traseul nu există sau nu îți aparține' using errcode = '42501'; end if;
  if pr.role = 'sofer_angajat' and not pr.employer_authorized then raise exception 'Autorizarea angajatorului lipsește' using errcode = '42501'; end if;
  perform private.rate_limit('extra_route', 20, interval '1 day');
  perform private.extra_req(p_depart is not null and p_arrive is not null and p_depart > now() - interval '1 hour', 'Data plecării nu poate fi în trecut');
  perform private.extra_req(p_arrive > p_depart and p_arrive <= p_depart + interval '10 days', 'Sosirea trebuie să fie după plecare, cel mult 10 zile');
  insert into extra_routes(driver_user, company_id, from_city, from_country, to_city, to_country, waypoints, path, route_km, route_source, depart_at, arrive_at,
      vehicle_type, space_note, max_weight_kg, max_volume_l, max_length_cm, max_width_cm, max_height_cm, accepted_categories, max_detour_km,
      pickup_at_address, delivery_at_address, meet_at_parking, min_price_eur, recurrence, recurrence_until, favorite)
  select driver_user, pr.company_id, from_city, from_country, to_city, to_country, waypoints, path, route_km, route_source, p_depart, p_arrive,
      vehicle_type, space_note, max_weight_kg, max_volume_l, max_length_cm, max_width_cm, max_height_cm, accepted_categories, max_detour_km,
      pickup_at_address, delivery_at_address, meet_at_parking, min_price_eur, recurrence,
      case when recurrence = 'weekly' and recurrence_until > p_depart::date then recurrence_until end, false
    from extra_routes where id = p_route
  returning * into r;
  if r.recurrence = 'weekly' and r.recurrence_until is null then update extra_routes set recurrence = 'none' where id = r.id returning * into r; end if;
  select count(*) into n from private.extra_route_candidates(r.id);
  if n > 0 then
    perform private.extra_notify(auth.uid(), 'Colete compatibile cu traseul tău', n || ' colete publicate sunt pe traseul ' || r.from_city || ' → ' || r.to_city || '.', '#/extra/traseu/' || r.id, 'extra-route:' || r.id);
  end if;
  return r;
end $$;

create or replace function public.extra_publish_parcel(p jsonb) returns public.extra_parcels
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; pc extra_parcels; rt extra_routes; n int := 0;
  v_fc text; v_fco text; v_tc text; v_tco text; v_flat float8; v_flon float8; v_tlat float8; v_tlon float8; v_from date; v_by date; v_cat text; v_desc text;
  v_w numeric; v_l int; v_wd int; v_h int; v_val numeric; v_frag boolean; v_bud numeric; v_pm text; v_dm text; v_flex boolean; v_decl boolean;
  v_pa text; v_da text; v_rn text; v_rp text;
begin
  pr := private.extra_guard();
  perform private.rate_limit('extra_parcel', 20, interval '1 day');
  perform private.extra_req(p is not null and jsonb_typeof(p) = 'object', 'Cerere invalidă');
  begin
    v_fc := nullif(btrim(p ->> 'from_city'), ''); v_fco := nullif(btrim(p ->> 'from_country'), '');
    v_tc := nullif(btrim(p ->> 'to_city'), ''); v_tco := nullif(btrim(p ->> 'to_country'), '');
    v_flat := (p ->> 'from_lat')::float8; v_flon := (p ->> 'from_lon')::float8; v_tlat := (p ->> 'to_lat')::float8; v_tlon := (p ->> 'to_lon')::float8;
    v_from := (p ->> 'available_from')::date; v_by := (p ->> 'deliver_by')::date; v_cat := p ->> 'category'; v_desc := btrim(p ->> 'description');
    v_w := (p ->> 'weight_kg')::numeric; v_l := (p ->> 'length_cm')::int; v_wd := (p ->> 'width_cm')::int; v_h := (p ->> 'height_cm')::int;
    v_val := coalesce((p ->> 'declared_value_eur')::numeric, 0); v_frag := coalesce((p ->> 'fragile')::boolean, false); v_bud := (p ->> 'budget_eur')::numeric;
    v_pm := p ->> 'pickup_mode'; v_dm := p ->> 'delivery_mode'; v_flex := coalesce((p ->> 'meeting_flexible')::boolean, false);
    v_decl := coalesce((p ->> 'content_declared')::boolean, false);
    v_pa := nullif(btrim(p ->> 'pickup_address'), ''); v_da := nullif(btrim(p ->> 'delivery_address'), '');
    v_rn := nullif(btrim(p ->> 'recipient_name'), ''); v_rp := nullif(btrim(p ->> 'recipient_phone'), '');
  exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format or invalid_parameter_value then
    raise exception 'Date invalide în cerere' using errcode = '22023';
  end;
  perform private.extra_req(v_decl, 'Trebuie să declari că coletul nu conține obiecte interzise sau necunoscute');
  perform private.extra_req(v_fc is not null and v_tc is not null and v_fco is not null and v_tco is not null, 'Localitatea și țara de plecare și de sosire sunt obligatorii');
  perform private.extra_req(v_flat between -90 and 90 and v_tlat between -90 and 90 and v_flon between -180 and 180 and v_tlon between -180 and 180, 'Coordonate invalide');
  perform private.extra_req(v_from is not null and v_by is not null and v_by >= v_from and v_by >= current_date, 'Intervalul de livrare este invalid');
  perform private.extra_req(v_cat in ('documente','haine','bagaje','colete_personale','cadouri','piese_auto','biciclete','electronice','scule','obiecte_mici','altele_permise'), 'Categorie invalidă');
  perform private.extra_req(char_length(v_desc) between 20 and 1000, 'Descrierea conținutului are între 20 și 1000 de caractere');
  perform private.extra_req(v_w between 0.05 and 1000, 'Greutatea trebuie să fie între 0,05 și 1000 kg');
  perform private.extra_req(v_l between 1 and 400 and v_wd between 1 and 400 and v_h between 1 and 400, 'Dimensiunile trebuie să fie între 1 și 400 cm');
  perform private.extra_req(v_val between 0 and 20000, 'Valoarea declarată trebuie să fie între 0 și 20000 €');
  perform private.extra_req(v_bud between 1 and 5000, 'Bugetul trebuie să fie între 1 și 5000 €');
  perform private.extra_req(v_pm in ('adresa','parcare') and v_dm in ('adresa','parcare'), 'Mod de predare invalid');
  perform private.extra_req(v_pm = 'parcare' or v_pa is not null, 'Adresa de preluare este obligatorie');
  perform private.extra_req(v_dm = 'parcare' or v_da is not null, 'Adresa de livrare este obligatorie');
  perform private.extra_req(v_rn is not null and char_length(v_rn) <= 80 and v_rp is not null and char_length(v_rp) between 6 and 30, 'Numele și telefonul destinatarului sunt obligatorii');
  perform private.assert_clean(v_fc, 'localitate plecare', 80); perform private.assert_clean(v_tc, 'localitate sosire', 80);
  perform private.assert_clean(v_fco, 'țară plecare', 60); perform private.assert_clean(v_tco, 'țară sosire', 60);
  perform private.assert_clean(v_desc, 'descriere', 1000); perform private.assert_clean(v_pa, 'adresa de preluare', 300); perform private.assert_clean(v_da, 'adresa de livrare', 300);
  perform private.assert_clean(v_rn, 'destinatar', 80); perform private.assert_clean(v_rp, 'telefon destinatar', 30);
  if private.extra_forbidden(v_desc) then
    raise exception 'Descrierea conține termeni pentru obiecte interzise sau necunoscute. CargoExtra nu transportă astfel de colete.' using errcode = '22023'; end if;
  insert into extra_parcels(code, sender_user, company_id, from_city, from_country, to_city, to_country, from_lat, from_lon, to_lat, to_lon, available_from, deliver_by,
      category, description, weight_kg, length_cm, width_cm, height_cm, declared_value_eur, fragile, budget_eur, pickup_mode, delivery_mode, meeting_flexible, content_declared)
  values (private.extra_parcel_code(), auth.uid(), pr.company_id, v_fc, v_fco, v_tc, v_tco, v_flat, v_flon, v_tlat, v_tlon, v_from, v_by,
      v_cat, v_desc, v_w, v_l, v_wd, v_h, v_val, v_frag, v_bud, v_pm, v_dm, v_flex, true)
  returning * into pc;
  insert into extra_parcel_private(parcel_id, pickup_address, delivery_address, recipient_name, recipient_phone) values (pc.id, v_pa, v_da, v_rn, v_rp);
  -- „colet nou pe traseul tău” (max. 50 de trasee)
  for rt in select * from extra_routes where status = 'activ' and driver_user <> auth.uid() and arrive_at >= now() order by depart_at limit 50 loop
    if private.extra_match(rt, pc) then
      perform private.extra_notify(rt.driver_user, 'Colet nou pe traseul tău', 'Colet ' || pc.code || ': ' || pc.from_city || ' → ' || pc.to_city || ', ' || pc.weight_kg || ' kg, buget ' || pc.budget_eur || ' €.',
                                   '#/extra/colet/' || pc.id, 'extra-match:' || rt.id || ':' || pc.id);
    end if;
  end loop;
  return pc;
end $$;

create or replace function public.extra_cancel_parcel(p_parcel uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare pc extra_parcels;
begin
  perform private.extra_guard();
  select * into pc from extra_parcels where id = p_parcel for update;
  if not found or pc.sender_user <> auth.uid() then raise exception 'Coletul nu există sau nu îți aparține' using errcode = '42501'; end if;
  if exists (select 1 from extra_orders where parcel_id = p_parcel and status <> 'anulat') then
    raise exception 'Coletul are o comandă; anulează comanda întâi' using errcode = '22023'; end if;
  if pc.status not in ('publicat','oferta_primita') then raise exception 'Coletul nu mai poate fi anulat (%).', pc.status using errcode = '22023'; end if;
  update extra_offers set status = 'expirata' where parcel_id = p_parcel and status in ('activa','contraoferta');
  update extra_parcels set status = 'anulat' where id = p_parcel;
end $$;

create or replace function public.extra_make_offer(p_parcel uuid, p_route uuid, p_price numeric, p_message text) returns public.extra_offers
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; pc extra_parcels; rt extra_routes; o extra_offers;
begin
  pr := private.extra_guard();
  if not private.extra_is_driver_role(pr.role) then raise exception 'Doar profilurile de transportator pot face oferte' using errcode = '42501'; end if;
  perform private.rate_limit('extra_offer', 60, interval '1 day');
  perform private.extra_req(p_price between 1 and 5000, 'Prețul trebuie să fie între 1 și 5000 €');
  perform private.assert_clean(p_message, 'mesaj', 500);
  select * into pc from extra_parcels where id = p_parcel for update;
  if not found then raise exception 'Coletul nu există' using errcode = '22023'; end if;
  select * into rt from extra_routes where id = p_route;
  if not found or rt.driver_user <> auth.uid() then raise exception 'Traseul nu există sau nu îți aparține' using errcode = '42501'; end if;
  if rt.status <> 'activ' then raise exception 'Traseul nu este activ' using errcode = '22023'; end if;
  if pc.sender_user = auth.uid() then raise exception 'Nu poți oferi transport pentru propriul colet' using errcode = '42501'; end if;
  if pc.status not in ('publicat','oferta_primita') then raise exception 'Coletul nu mai primește oferte' using errcode = '22023'; end if;
  begin
    insert into extra_offers(parcel_id, route_id, driver_user, sender_user, direction, price_eur, message)
    values (p_parcel, p_route, auth.uid(), pc.sender_user, 'sofer_oferta', p_price, nullif(btrim(p_message), '')) returning * into o;
  exception when unique_violation then
    raise exception 'Ai deja o ofertă deschisă pentru acest colet' using errcode = '22023';
  end;
  update extra_parcels set status = 'oferta_primita' where id = p_parcel and status = 'publicat';
  perform private.extra_notify(pc.sender_user, 'Ofertă nouă pentru coletul ' || pc.code, pr.display_name || ' oferă ' || p_price || ' €.', '#/extra/colet/' || pc.id, 'extra-offer:' || o.id);
  return o;
end $$;

create or replace function public.extra_request_transport(p_route uuid, p_parcel uuid, p_price numeric, p_message text) returns public.extra_offers
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; pc extra_parcels; rt extra_routes; o extra_offers;
begin
  pr := private.extra_guard();
  perform private.rate_limit('extra_offer', 60, interval '1 day');
  perform private.extra_req(p_price between 1 and 5000, 'Prețul trebuie să fie între 1 și 5000 €');
  perform private.assert_clean(p_message, 'mesaj', 500);
  select * into pc from extra_parcels where id = p_parcel for update;
  if not found or pc.sender_user <> auth.uid() then raise exception 'Coletul nu există sau nu îți aparține' using errcode = '42501'; end if;
  select * into rt from extra_routes where id = p_route;
  if not found then raise exception 'Traseul nu există' using errcode = '22023'; end if;
  if rt.status <> 'activ' then raise exception 'Traseul nu este activ' using errcode = '22023'; end if;
  if rt.driver_user = auth.uid() then raise exception 'Nu poți cere transport pe propriul traseu' using errcode = '42501'; end if;
  if pc.status not in ('publicat','oferta_primita') then raise exception 'Coletul nu mai poate primi oferte' using errcode = '22023'; end if;
  if p_price < rt.min_price_eur then raise exception 'Prețul este sub minimul transportatorului (% €)', rt.min_price_eur using errcode = '22023'; end if;
  if not (pc.category = any (rt.accepted_categories)) then raise exception 'Transportatorul nu acceptă această categorie' using errcode = '22023'; end if;
  begin
    insert into extra_offers(parcel_id, route_id, driver_user, sender_user, direction, price_eur, message)
    values (p_parcel, p_route, rt.driver_user, auth.uid(), 'client_cerere', p_price, nullif(btrim(p_message), '')) returning * into o;
  exception when unique_violation then
    raise exception 'Există deja o propunere deschisă pentru acest colet și acest transportator' using errcode = '22023';
  end;
  update extra_parcels set status = 'oferta_primita' where id = p_parcel and status = 'publicat';
  perform private.extra_notify(rt.driver_user, 'Cerere de transport pentru coletul ' || pc.code, pr.display_name || ' propune ' || p_price || ' €.', '#/extra/colet/' || pc.id, 'extra-offer:' || o.id);
  return o;
end $$;

-- cine a făcut ultima propunere: 'sofer' / 'client'
create or replace function private.extra_last_proposer(o public.extra_offers) returns text language sql immutable set search_path = '' as $$
  select case when o.status = 'contraoferta' then o.countered_by when o.direction = 'sofer_oferta' then 'sofer' else 'client' end $$;
create or replace function private.extra_party_of_offer(o public.extra_offers) returns text language sql stable set search_path = '' as $$
  select case when auth.uid() = o.driver_user then 'sofer' when auth.uid() = o.sender_user then 'client' end $$;

create or replace function public.extra_counter_offer(p_offer uuid, p_price numeric) returns public.extra_offers
language plpgsql security definer set search_path = public, private as $$
declare o extra_offers; me text;
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_offer', 60, interval '1 day');
  perform private.extra_req(p_price between 1 and 5000, 'Prețul trebuie să fie între 1 și 5000 €');
  select * into o from extra_offers where id = p_offer for update;
  if not found then raise exception 'Oferta nu există' using errcode = '22023'; end if;
  me := private.extra_party_of_offer(o);
  if me is null then raise exception 'Nu ești parte în această negociere' using errcode = '42501'; end if;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) = me then raise exception 'Ai făcut deja ultima propunere; așteaptă răspunsul celeilalte părți' using errcode = '42501'; end if;
  update extra_offers set status = 'contraoferta', counter_price_eur = p_price, countered_by = me where id = p_offer returning * into o;
  perform private.extra_notify(case when me = 'sofer' then o.sender_user else o.driver_user end, 'Contraofertă: ' || p_price || ' €', 'Ai primit o contraofertă.', '#/extra/colet/' || o.parcel_id, 'extra-counter:' || o.id || ':' || p_price);
  return o;
end $$;

create or replace function public.extra_decline_offer(p_offer uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare o extra_offers; me text;
begin
  perform private.extra_guard();
  select * into o from extra_offers where id = p_offer for update;
  if not found then raise exception 'Oferta nu există' using errcode = '22023'; end if;
  me := private.extra_party_of_offer(o);
  if me is null then raise exception 'Nu ești parte în această negociere' using errcode = '42501'; end if;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) = me then raise exception 'Nu poți refuza propria propunere; retrage-o' using errcode = '42501'; end if;
  update extra_offers set status = 'refuzata' where id = p_offer;
  perform private.extra_refresh_parcel(o.parcel_id);
  perform private.extra_notify(case when me = 'sofer' then o.sender_user else o.driver_user end, 'Propunere refuzată', 'Propunerea ta a fost refuzată.', '#/extra/colet/' || o.parcel_id);
end $$;

create or replace function public.extra_withdraw_offer(p_offer uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare o extra_offers; me text;
begin
  perform private.extra_guard();
  select * into o from extra_offers where id = p_offer for update;
  if not found then raise exception 'Oferta nu există' using errcode = '22023'; end if;
  me := private.extra_party_of_offer(o);
  if me is null then raise exception 'Nu ești parte în această negociere' using errcode = '42501'; end if;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) <> me then raise exception 'Poți retrage doar propria propunere' using errcode = '42501'; end if;
  update extra_offers set status = 'retrasa' where id = p_offer;
  perform private.extra_refresh_parcel(o.parcel_id);
end $$;

-- ACCEPTARE ATOMICĂ: FOR UPDATE pe ofertă, colet, traseu; proiecție + capacitate pe segmente recalculate pe server
create or replace function public.extra_accept_offer(p_offer uuid) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare o extra_offers; pc extra_parcels; rt extra_routes; dpr extra_profiles; me text; a record; b record; pk record;
  v_price numeric; v_pct numeric; v_comm numeric; v_vol numeric; promo jsonb; ord extra_orders; free_h numeric;
  d_par numeric[]; d_rt numeric[];
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_accept', 60, interval '1 day');
  select * into o from extra_offers where id = p_offer for update;
  if not found then raise exception 'Oferta nu există' using errcode = '22023'; end if;
  me := private.extra_party_of_offer(o);
  if me is null then raise exception 'Nu ești parte în această negociere' using errcode = '42501'; end if;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) = me then raise exception 'Nu poți accepta propria propunere' using errcode = '42501'; end if;
  if o.route_id is null then raise exception 'Oferta nu este legată de un traseu' using errcode = '22023'; end if;
  select * into pc from extra_parcels where id = o.parcel_id for update;
  select * into rt from extra_routes where id = o.route_id for update;
  if pc.status not in ('publicat','oferta_primita') then raise exception 'Coletul nu mai este disponibil' using errcode = '22023'; end if;
  if exists (select 1 from extra_orders where parcel_id = pc.id and status <> 'anulat') then raise exception 'Coletul este deja rezervat' using errcode = '23505'; end if;
  if rt.status <> 'activ' then raise exception 'Traseul nu mai este activ' using errcode = '22023'; end if;
  select * into dpr from extra_profiles where user_id = o.driver_user;
  if dpr.user_id is null or not private.extra_is_driver_role(dpr.role) then raise exception 'Transportatorul nu are profil de șofer' using errcode = '22023'; end if;
  if private.extra_flag('cargoextra_require_verified_driver', true) and dpr.verification <> 'verificat' then
    raise exception 'Profilul de transportator nu este verificat de un administrator' using errcode = '22023'; end if;
  if dpr.role = 'sofer_angajat' and not dpr.employer_authorized then raise exception 'Lipsește autorizarea angajatorului' using errcode = '22023'; end if;
  if not (pc.category = any (rt.accepted_categories)) then raise exception 'Categoria coletului nu este acceptată pe acest traseu' using errcode = '22023'; end if;
  v_vol := round(pc.length_cm::numeric * pc.width_cm * pc.height_cm / 1000, 2);
  if pc.weight_kg > rt.max_weight_kg then raise exception 'Coletul depășește greutatea maximă a traseului' using errcode = '22023'; end if;
  if v_vol > rt.max_volume_l then raise exception 'Coletul depășește volumul maxim al traseului' using errcode = '22023'; end if;
  if rt.max_length_cm is not null and rt.max_width_cm is not null and rt.max_height_cm is not null then
    d_par := array(select x::numeric from unnest(array[pc.length_cm, pc.width_cm, pc.height_cm]) x order by x desc);
    d_rt  := array(select x::numeric from unnest(array[rt.max_length_cm, rt.max_width_cm, rt.max_height_cm]) x order by x desc);
    if d_par[1] > d_rt[1] or d_par[2] > d_rt[2] or d_par[3] > d_rt[3] then raise exception 'Dimensiunile coletului depășesc spațiul disponibil' using errcode = '22023'; end if;
  end if;
  select * into a from private.extra_project(rt.path, pc.from_lat, pc.from_lon);
  select * into b from private.extra_project(rt.path, pc.to_lat, pc.to_lon);
  if greatest(a.dist_km, b.dist_km) > rt.max_detour_km + 2 then raise exception 'Coletul depășește abaterea maximă acceptată de transportator' using errcode = '22023'; end if;
  if a.km_along >= b.km_along then raise exception 'Coletul merge în sens opus traseului' using errcode = '22023'; end if;
  select * into pk from private.extra_range_peak(rt.id, a.km_along, b.km_along);
  if pk.w + pc.weight_kg > rt.max_weight_kg then raise exception 'Capacitatea de greutate a traseului ar fi depășită pe segmentul acestui colet' using errcode = '22023'; end if;
  if pk.v + v_vol > rt.max_volume_l then raise exception 'Capacitatea de volum a traseului ar fi depășită pe segmentul acestui colet' using errcode = '22023'; end if;

  v_price := case when o.status = 'contraoferta' then o.counter_price_eur else o.price_eur end;
  v_pct := case when rt.company_id is not null then private.extra_num('cargoextra_commission_pct_firma', 10) else private.extra_num('cargoextra_commission_pct', 10) end;
  promo := private.setting('cargoextra_promo_zero_until');
  if jsonb_typeof(promo) = 'string' and (promo #>> '{}')::date >= current_date then v_pct := 0; v_comm := 0;
  else v_comm := least(v_price, greatest(round(v_price * v_pct / 100, 2), private.extra_num('cargoextra_commission_min_eur', 1))); end if;
  free_h := private.extra_num('cargoextra_cancel_free_hours', 24);

  begin
    insert into extra_orders(parcel_id, offer_id, route_id, driver_user, sender_user, company_id, price_eur, commission_pct, commission_eur, net_eur,
        pickup_km, drop_km, weight_kg, volume_l, confirmed_by_sender, confirmed_by_driver, terms_version, terms_snapshot)
    values (pc.id, o.id, rt.id, o.driver_user, o.sender_user, rt.company_id, v_price, v_pct, v_comm, v_price - v_comm,
        a.km_along, b.km_along, pc.weight_kg, v_vol, me = 'client', me = 'sofer', '2026-12-14-provizoriu',
        jsonb_build_object('model', 'provizoriu – nevalidat juridic', 'version', '2026-12-14-provizoriu', 'price_eur', v_price, 'commission_pct', v_pct, 'commission_eur', v_comm,
          'pickup_mode', pc.pickup_mode, 'delivery_mode', pc.delivery_mode, 'available_from', pc.available_from, 'deliver_by', pc.deliver_by,
          'category', pc.category, 'description', pc.description, 'weight_kg', pc.weight_kg, 'parcel_code', pc.code,
          'route', jsonb_build_object('from', rt.from_city, 'to', rt.to_city, 'depart_at', rt.depart_at, 'arrive_at', rt.arrive_at),
          'cancel_policy', jsonb_build_object('free_hours', free_h, 'text', 'Anularea este permisă doar înainte de preluare, cu motiv; abuzurile se analizează de un administrator.')))
    returning * into ord;
  exception when unique_violation then
    raise exception 'Coletul este deja rezervat' using errcode = '23505';
  end;
  insert into extra_order_secrets(order_id, pickup_pin, delivery_pin, tracking_token) values (ord.id, private.extra_pin(), private.extra_pin(), private.extra_token());
  update extra_offers set status = 'acceptata' where id = o.id;
  update extra_offers set status = 'expirata' where parcel_id = pc.id and id <> o.id and status in ('activa','contraoferta');
  update extra_parcels set status = 'rezervat' where id = pc.id;
  perform private.extra_event(ord.id, case when me = 'sofer' then 'sofer' else 'client' end, 'comanda_creata', null, 'rezervat', jsonb_build_object('price_eur', v_price));
  perform private.extra_notify(case when me = 'sofer' then o.sender_user else o.driver_user end, 'Propunerea ta a fost acceptată', 'Comanda ' || ord.ref || ' așteaptă confirmarea ta.', '#/extra/comanda/' || ord.id, 'extra-accepted:' || ord.id);
  return ord;
end $$;

create or replace function public.extra_confirm_order(p_order uuid) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; me text;
begin
  perform private.extra_guard();
  select * into ord from extra_orders where id = p_order for update;
  if not found then raise exception 'Comanda nu există' using errcode = '22023'; end if;
  me := case when ord.sender_user = auth.uid() then 'client' when ord.driver_user = auth.uid() then 'sofer' end;
  if me is null then raise exception 'Nu ești parte în această comandă' using errcode = '42501'; end if;
  if ord.status <> 'rezervat' then raise exception 'Comanda nu mai așteaptă confirmare (%).', ord.status using errcode = '22023'; end if;
  if (me = 'client' and ord.confirmed_by_sender) or (me = 'sofer' and ord.confirmed_by_driver) then raise exception 'Ai confirmat deja comanda' using errcode = '22023'; end if;
  update extra_orders set confirmed_by_sender = confirmed_by_sender or me = 'client', confirmed_by_driver = confirmed_by_driver or me = 'sofer' where id = p_order returning * into ord;
  if ord.confirmed_by_sender and ord.confirmed_by_driver then
    update extra_orders set status = 'confirmat' where id = p_order returning * into ord;
    perform private.extra_event(p_order, me, 'confirmata', 'rezervat', 'confirmat');
    perform private.extra_notify(case when me = 'sofer' then ord.sender_user else ord.driver_user end, 'Comandă confirmată', 'Comanda ' || ord.ref || ' este confirmată de ambele părți.', '#/extra/comanda/' || ord.id, 'extra-confirmed:' || ord.id);
  else
    perform private.extra_event(p_order, me, 'confirmare_parte', 'rezervat', 'rezervat');
  end if;
  return ord;
end $$;

create or replace function public.extra_advance_order(p_order uuid, p_status text) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; ok boolean; prev text;
begin
  perform private.extra_guard();
  select * into ord from extra_orders where id = p_order for update;
  if not found or ord.driver_user <> auth.uid() then raise exception 'Comanda nu există sau nu ești șoferul ei' using errcode = '42501'; end if;
  ok := (ord.status = 'confirmat' and p_status = 'asteapta_preluarea') or (ord.status = 'preluat' and p_status = 'in_tranzit')
     or (ord.status = 'in_tranzit' and p_status in ('aproape_destinatie','asteapta_predarea')) or (ord.status = 'aproape_destinatie' and p_status = 'asteapta_predarea');
  if not ok then raise exception 'Tranziție nepermisă: % → %', ord.status, p_status using errcode = '22023'; end if;
  prev := ord.status;
  update extra_orders set status = p_status where id = p_order returning * into ord;
  perform private.extra_event(p_order, 'sofer', 'status', prev, p_status);
  perform private.extra_notify(ord.sender_user, 'Actualizare comandă ' || ord.ref, 'Stare nouă: ' || p_status, '#/extra/comanda/' || ord.id, 'extra-status:' || ord.id || ':' || p_status);
  return ord;
end $$;

-- NOTĂ PIN: o excepție ar anula (rollback) și contorul de încercări. De aceea un PIN greșit NU aruncă eroare:
-- crește pin_attempts, setează extra_orders.pin_error și întoarce comanda neschimbată. La a 5-a greșeală se anunță adminii;
-- după aceea orice încercare este refuzată cu 42501.
create or replace function public.extra_confirm_pickup(p_order uuid, p_pin text, p_weight_kg numeric, p_content_ok boolean) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; sec extra_order_secrets; left_n int;
begin
  perform private.extra_guard();
  select * into ord from extra_orders where id = p_order for update;
  if not found or ord.driver_user <> auth.uid() then raise exception 'Comanda nu există sau nu ești șoferul ei' using errcode = '42501'; end if;
  if ord.status not in ('confirmat','asteapta_preluarea') then raise exception 'Comanda nu e pregătită pentru preluare (%).', ord.status using errcode = '22023'; end if;
  perform private.extra_req(p_weight_kg between 0.01 and 2000, 'Greutatea măsurată este invalidă');
  select * into sec from extra_order_secrets where order_id = p_order for update;
  if sec.pin_attempts >= 5 then raise exception 'Prea multe încercări greșite; comanda este blocată până la intervenția unui administrator' using errcode = '42501'; end if;
  if p_pin is distinct from sec.pickup_pin then
    update extra_order_secrets set pin_attempts = pin_attempts + 1 where order_id = p_order;
    left_n := 4 - sec.pin_attempts;
    update extra_orders set pin_error = case when left_n > 0 then 'PIN incorect. Încercări rămase: ' || left_n else 'PIN incorect. Comanda a fost blocată; un administrator a fost anunțat.' end where id = p_order returning * into ord;
    perform private.extra_event(p_order, 'sofer', 'pin_preluare_gresit', ord.status, ord.status, jsonb_build_object('incercari', sec.pin_attempts + 1));
    if left_n <= 0 then
      perform private.extra_notify_admins('CargoExtra: PIN greșit repetat', 'Comanda ' || ord.ref || ' a fost blocată după 5 încercări greșite la preluare.', '#/extra/admin', 'extra-pin:' || ord.id);
    end if;
    return ord;
  end if;
  if p_content_ok is not true then
    update extra_orders set status = 'anulat', cancelled_at = now(), cancelled_by = 'sofer', cancel_reason = 'conținut neconform', pickup_weight_kg = p_weight_kg,
           pickup_content_ok = false, pin_error = null where id = p_order returning * into ord;
    update extra_parcels set status = 'anulat' where id = ord.parcel_id;
    perform private.extra_event(p_order, 'sofer', 'preluare_refuzata', 'confirmat', 'anulat', jsonb_build_object('motiv', 'conținut neconform'));
    perform private.extra_notify(ord.sender_user, 'Preluare refuzată', 'Șoferul a refuzat coletul (conținut neconform) – fără penalizare.', '#/extra/comanda/' || ord.id, 'extra-refuz:' || ord.id);
    perform private.extra_notify_admins('CargoExtra: colet refuzat la preluare', 'Comanda ' || ord.ref || ' – conținut neconform.', '#/extra/admin', 'extra-refuz-adm:' || ord.id);
    return ord;
  end if;
  update extra_orders set status = 'preluat', pickup_confirmed_at = now(), pickup_weight_kg = p_weight_kg, pickup_content_ok = true, pin_error = null where id = p_order returning * into ord;
  perform private.extra_event(p_order, 'sofer', 'preluat', 'confirmat', 'preluat', jsonb_build_object('greutate_kg', p_weight_kg));
  perform private.extra_notify(ord.sender_user, 'Colet preluat', 'Coletul din comanda ' || ord.ref || ' a fost preluat.', '#/extra/comanda/' || ord.id, 'extra-status:' || ord.id || ':preluat');
  return ord;
end $$;

create or replace function public.extra_confirm_delivery(p_order uuid, p_pin text) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; sec extra_order_secrets; left_n int; prev text;
begin
  perform private.extra_guard();
  select * into ord from extra_orders where id = p_order for update;
  if not found or ord.driver_user <> auth.uid() then raise exception 'Comanda nu există sau nu ești șoferul ei' using errcode = '42501'; end if;
  if ord.status not in ('preluat','in_tranzit','aproape_destinatie','asteapta_predarea') then raise exception 'Comanda nu e pregătită pentru predare (%).', ord.status using errcode = '22023'; end if;
  prev := ord.status;
  select * into sec from extra_order_secrets where order_id = p_order for update;
  if sec.pin_attempts >= 5 then raise exception 'Prea multe încercări greșite; comanda este blocată până la intervenția unui administrator' using errcode = '42501'; end if;
  if p_pin is distinct from sec.delivery_pin then
    update extra_order_secrets set pin_attempts = pin_attempts + 1 where order_id = p_order;
    left_n := 4 - sec.pin_attempts;
    update extra_orders set pin_error = case when left_n > 0 then 'PIN incorect. Încercări rămase: ' || left_n else 'PIN incorect. Comanda a fost blocată; un administrator a fost anunțat.' end where id = p_order returning * into ord;
    perform private.extra_event(p_order, 'sofer', 'pin_livrare_gresit', prev, prev, jsonb_build_object('incercari', sec.pin_attempts + 1));
    if left_n <= 0 then
      perform private.extra_notify_admins('CargoExtra: PIN greșit repetat', 'Comanda ' || ord.ref || ' a fost blocată după 5 încercări greșite la livrare.', '#/extra/admin', 'extra-pin:' || ord.id);
    end if;
    return ord;
  end if;
  update extra_orders set status = 'livrat', delivered_at = now(), pin_error = null where id = p_order returning * into ord;
  update extra_parcels set status = 'livrat' where id = ord.parcel_id;
  perform private.extra_event(p_order, 'sofer', 'livrat', prev, 'livrat');
  perform private.extra_notify(ord.sender_user, 'Colet livrat', 'Comanda ' || ord.ref || ' a fost livrată. Poți lăsa o evaluare.', '#/extra/comanda/' || ord.id, 'extra-status:' || ord.id || ':livrat');
  return ord;
end $$;

create or replace function public.extra_cancel_order(p_order uuid, p_reason text) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; me text; rs text := btrim(coalesce(p_reason, '')); prev text;
begin
  perform private.extra_guard();
  select * into ord from extra_orders where id = p_order for update;
  if not found then raise exception 'Comanda nu există' using errcode = '22023'; end if;
  me := case when ord.sender_user = auth.uid() then 'client' when ord.driver_user = auth.uid() then 'sofer' end;
  if me is null then raise exception 'Nu ești parte în această comandă' using errcode = '42501'; end if;
  perform private.extra_req(char_length(rs) >= 5, 'Motivul anulării este obligatoriu (minimum 5 caractere)');
  perform private.assert_clean(rs, 'motiv', 500);
  if ord.status not in ('rezervat','confirmat','asteapta_preluarea') then
    raise exception 'Comanda nu mai poate fi anulată (%); după preluare, folosește raportarea unui incident', ord.status using errcode = '22023'; end if;
  prev := ord.status;
  update extra_orders set status = 'anulat', cancelled_at = now(), cancelled_by = me, cancel_reason = rs where id = p_order returning * into ord;
  update extra_parcels set status = 'publicat' where id = ord.parcel_id and status = 'rezervat';
  perform private.extra_event(p_order, me, 'anulata', prev, 'anulat', jsonb_build_object('motiv', rs));
  perform private.extra_notify(case when me = 'sofer' then ord.sender_user else ord.driver_user end, 'Comandă anulată', 'Comanda ' || ord.ref || ' a fost anulată: ' || rs, '#/extra/comanda/' || ord.id, 'extra-cancel:' || ord.id);
  return ord;
end $$;

-- urmărire pentru destinatar: doar cu tokenul exact; fără nume, telefoane sau poziții
create or replace function public.extra_track(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare ord extra_orders; pc extra_parcels;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select o.* into ord from extra_orders o join extra_order_secrets s on s.order_id = o.id where s.tracking_token = p_token;
  if not found then return null; end if;
  select * into pc from extra_parcels where id = ord.parcel_id;
  return jsonb_build_object('code', pc.code, 'status', ord.status, 'from_city', pc.from_city, 'to_city', pc.to_city, 'deliver_by', pc.deliver_by,
    'delivery_pin', case when ord.status in ('anulat','livrat') then null else (select delivery_pin from extra_order_secrets where order_id = ord.id) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'to_status', e.to_status) order by e.id) from extra_order_events e
                         where e.order_id = ord.id and e.to_status is not null and e.event not like 'pin_%'), '[]'::jsonb));
end $$;

create or replace function public.extra_send_message(p_parcel uuid, p_driver uuid, p_body text) returns public.extra_messages
language plpgsql security definer set search_path = public, private as $$
declare pc extra_parcels; m extra_messages; body text := btrim(coalesce(p_body, '')); recipient uuid; dpr extra_profiles;
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_msg', 60, interval '1 hour');
  perform private.extra_req(char_length(body) between 1 and 2000, 'Mesajul are între 1 și 2000 de caractere');
  perform private.assert_clean(body, 'mesaj', 2000);
  select * into pc from extra_parcels where id = p_parcel;
  if not found then raise exception 'Coletul nu există' using errcode = '22023'; end if;
  if auth.uid() = pc.sender_user then
    if not exists (select 1 from extra_offers where parcel_id = p_parcel and driver_user = p_driver) and not exists (select 1 from extra_messages where parcel_id = p_parcel and driver_user = p_driver) then
      raise exception 'Nu există o discuție cu acest transportator pentru coletul tău' using errcode = '22023'; end if;
    recipient := p_driver;
  elsif auth.uid() = p_driver then
    select * into dpr from extra_profiles where user_id = auth.uid();
    if not private.extra_is_driver_role(dpr.role) then raise exception 'Doar transportatorii pot deschide discuții' using errcode = '42501'; end if;
    if pc.status not in ('publicat','oferta_primita') and not exists (select 1 from extra_offers where parcel_id = p_parcel and driver_user = p_driver) then
      raise exception 'Coletul nu mai este disponibil' using errcode = '22023'; end if;
    recipient := pc.sender_user;
  else
    raise exception 'Nu participi la această discuție' using errcode = '42501';
  end if;
  insert into extra_messages(parcel_id, driver_user, author_user, body) values (p_parcel, p_driver, auth.uid(), body) returning * into m;
  perform private.extra_notify(recipient, 'Mesaj nou – colet ' || pc.code, left(body, 80), '#/extra/colet/' || pc.id,
                               'extra-msg:' || p_parcel || ':' || p_driver || ':' || recipient || ':' || to_char(now(), 'YYYYMMDDHH24'));
  return m;
end $$;

create or replace function public.extra_mark_thread_read(p_parcel uuid, p_driver uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.extra_guard(false);
  if not (auth.uid() = p_driver or private.extra_is_sender(p_parcel)) then raise exception 'Nu participi la această discuție' using errcode = '42501'; end if;
  update extra_messages set read_at = now() where parcel_id = p_parcel and driver_user = p_driver and author_user <> auth.uid() and read_at is null;
end $$;

create or replace function public.extra_thread(p_parcel uuid, p_driver uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '42501'; end if;
  if not (auth.uid() = p_driver or private.extra_is_sender(p_parcel) or private.is_admin()) then raise exception 'Nu participi la această discuție' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author_user', m.author_user, 'mine', m.author_user = auth.uid(), 'body', m.body, 'created_at', m.created_at, 'read_at', m.read_at) order by m.id)
                     from (select * from extra_messages where parcel_id = p_parcel and driver_user = p_driver order by id desc limit 500) m), '[]'::jsonb);
end $$;

create or replace function public.extra_rate(p_order uuid, p_stars int, p_criteria jsonb, p_comment text) returns public.extra_ratings
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; r extra_ratings; me text; ratee uuid; allowed text[]; k text; v jsonb; crit jsonb := coalesce(p_criteria, '{}');
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_rate', 30, interval '1 day');
  perform private.extra_req(p_stars between 1 and 5, 'Nota trebuie să fie între 1 și 5');
  perform private.assert_clean(p_comment, 'comentariu', 1000);
  select * into ord from extra_orders where id = p_order;
  if not found then raise exception 'Comanda nu există' using errcode = '22023'; end if;
  me := case when ord.sender_user = auth.uid() then 'client' when ord.driver_user = auth.uid() then 'sofer' end;
  if me is null then raise exception 'Nu ești parte în această comandă' using errcode = '42501'; end if;
  if ord.status <> 'livrat' then raise exception 'Poți evalua doar după livrare' using errcode = '22023'; end if;
  -- evaluatul: dacă evaluez eu ca expeditor → șoferul (criterii șofer); dacă evaluez ca șofer → clientul
  ratee := case when me = 'client' then ord.driver_user else ord.sender_user end;
  allowed := case when me = 'client' then array['punctualitate','comunicare','stare_colet','respectare_pret'] else array['descriere_corecta','respectare_intalnire','comunicare','plata'] end;
  perform private.extra_req(jsonb_typeof(crit) = 'object', 'Criterii invalide');
  for k, v in select key, value from jsonb_each(crit) loop
    perform private.extra_req(k = any (allowed), 'Criteriu necunoscut: ' || k);
    perform private.extra_req(jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[1-5]$', 'Criteriile se notează cu 1–5');
  end loop;
  begin
    insert into extra_ratings(order_id, rater_user, ratee_user, ratee_role, stars, criteria, comment)
    values (p_order, auth.uid(), ratee, case when me = 'client' then 'sofer' else 'client' end, p_stars, crit, nullif(btrim(p_comment), '')) returning * into r;
  exception when unique_violation then
    raise exception 'Ai evaluat deja această comandă' using errcode = '22023';
  end;
  if p_stars = 1 and (select count(*) from extra_ratings where rater_user = auth.uid() and stars = 1 and created_at > now() - interval '24 hours') >= 3 then
    update extra_ratings set flagged_abuse = true where rater_user = auth.uid() and stars = 1 and created_at > now() - interval '24 hours';
    select * into r from extra_ratings where id = r.id;
  end if;
  perform private.extra_notify(ratee, 'Evaluare nouă', 'Ai primit o evaluare pentru comanda ' || ord.ref || '.', '#/extra/comanda/' || ord.id, 'extra-rating:' || r.id);
  return r;
end $$;

create or replace function public.extra_dispute_rating(p_rating uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, private as $$
declare r extra_ratings; rs text := btrim(coalesce(p_reason, ''));
begin
  perform private.extra_guard();
  select * into r from extra_ratings where id = p_rating for update;
  if not found or r.ratee_user <> auth.uid() then raise exception 'Evaluarea nu există sau nu te privește' using errcode = '42501'; end if;
  perform private.extra_req(char_length(rs) >= 5, 'Motivul contestării este obligatoriu (minimum 5 caractere)');
  perform private.assert_clean(rs, 'motiv', 1000);
  if r.dispute_status is not null then raise exception 'Evaluarea a fost deja contestată' using errcode = '22023'; end if;
  update extra_ratings set disputed = true, dispute_reason = rs, dispute_status = 'deschisa' where id = p_rating;
  perform private.extra_notify_admins('CargoExtra: evaluare contestată', 'O evaluare a fost contestată.', '#/extra/admin', 'extra-dispute:' || p_rating);
end $$;

create or replace function public.extra_user_rating(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'avg', (select round(avg(stars)::numeric, 2) from extra_ratings where ratee_user = p_user and not hidden),
    'count', (select count(*) from extra_ratings where ratee_user = p_user and not hidden),
    'delivered', (select count(*) from extra_orders where status = 'livrat' and (driver_user = p_user or sender_user = p_user))) $$;

create or replace function public.extra_report_incident(p_order uuid, p_kind text, p_description text) returns public.extra_incidents
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders; i extra_incidents; me text; ds text := btrim(coalesce(p_description, ''));
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_incident', 10, interval '1 day');
  select * into ord from extra_orders where id = p_order for update;
  if not found then raise exception 'Comanda nu există' using errcode = '22023'; end if;
  me := case when ord.sender_user = auth.uid() then 'client' when ord.driver_user = auth.uid() then 'sofer' end;
  if me is null then raise exception 'Nu ești parte în această comandă' using errcode = '42501'; end if;
  perform private.extra_req(p_kind in ('colet_deteriorat','colet_pierdut','colet_nelivrat','intarziere','neprezentare_client','neprezentare_sofer','continut_diferit','greutate_dimensiuni_incorecte','neplata','bani_suplimentari','suspiciune_frauda'), 'Tip de incident invalid');
  perform private.extra_req(char_length(ds) between 20 and 4000, 'Descrierea are între 20 și 4000 de caractere');
  perform private.assert_clean(ds, 'descriere', 4000);
  if ord.status in ('anulat','livrat') then raise exception 'Comanda este încheiată (%).', ord.status using errcode = '22023'; end if;
  insert into extra_incidents(order_id, reporter_user, kind, description) values (p_order, auth.uid(), p_kind, ds) returning * into i;
  if ord.status <> 'incident' then
    update extra_orders set status = 'incident' where id = p_order;
  end if;
  perform private.extra_event(p_order, me, 'incident_raportat', ord.status, 'incident', jsonb_build_object('incident', i.id, 'kind', p_kind));
  perform private.extra_notify(case when me = 'sofer' then ord.sender_user else ord.driver_user end, 'Incident raportat', 'Comanda ' || ord.ref || ': a fost raportat un incident. Poți răspunde.', '#/extra/comanda/' || ord.id, 'extra-inc:' || i.id);
  perform private.extra_notify_admins('CargoExtra: incident deschis', 'Comanda ' || ord.ref || ': ' || p_kind, '#/extra/admin', 'extra-inc-adm:' || i.id);
  return i;
end $$;

create or replace function public.extra_respond_incident(p_incident uuid, p_response text) returns void
language plpgsql security definer set search_path = public, private as $$
declare i extra_incidents; ord extra_orders; rs text := btrim(coalesce(p_response, ''));
begin
  perform private.extra_guard();
  select * into i from extra_incidents where id = p_incident for update;
  if not found then raise exception 'Incidentul nu există' using errcode = '22023'; end if;
  select * into ord from extra_orders where id = i.order_id;
  if auth.uid() not in (ord.sender_user, ord.driver_user) or auth.uid() = i.reporter_user then raise exception 'Doar cealaltă parte poate răspunde' using errcode = '42501'; end if;
  perform private.extra_req(char_length(rs) >= 5, 'Răspunsul are minimum 5 caractere');
  perform private.assert_clean(rs, 'răspuns', 4000);
  if i.status not in ('deschis','raspuns_primit') then raise exception 'Incidentul nu mai primește răspunsuri' using errcode = '22023'; end if;
  update extra_incidents set response = rs, responded_at = now(), status = 'raspuns_primit' where id = p_incident;
  perform private.extra_notify(i.reporter_user, 'Răspuns la incident', 'Cealaltă parte a răspuns.', '#/extra/comanda/' || ord.id, 'extra-inc-resp:' || i.id);
  perform private.extra_notify_admins('CargoExtra: răspuns la incident', 'Comanda ' || ord.ref, '#/extra/admin', 'extra-inc-resp-adm:' || i.id);
end $$;

-- ---------- vizualizări agregate pentru UI ----------
create or replace function private.extra_parcel_brief(p extra_parcels) returns jsonb language sql immutable set search_path = public, private as $$
  select jsonb_build_object('id', p.id, 'code', p.code, 'from_city', p.from_city, 'from_country', p.from_country, 'to_city', p.to_city, 'to_country', p.to_country,
    'available_from', p.available_from, 'deliver_by', p.deliver_by, 'category', p.category, 'weight_kg', p.weight_kg, 'budget_eur', p.budget_eur, 'status', p.status) $$;
create or replace function private.extra_route_brief(r extra_routes) returns jsonb language sql immutable set search_path = public, private as $$
  select case when r.id is null then null else jsonb_build_object('id', r.id, 'from_city', r.from_city, 'to_city', r.to_city, 'depart_at', r.depart_at, 'arrive_at', r.arrive_at, 'status', r.status) end $$;

create or replace function public.extra_my_activity() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'Trebuie să fii autentificat' using errcode = '42501'; end if;
  select jsonb_build_object(
    'profile', (select to_jsonb(x) from extra_profiles x where x.user_id = uid),
    'routes', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (select * from extra_routes where driver_user = uid order by created_at desc limit 200) r), '[]'::jsonb),
    'parcels', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('private', (select to_jsonb(pp) from extra_parcel_private pp where pp.parcel_id = p.id),
                          'open_offers', (select count(*) from extra_offers o where o.parcel_id = p.id and o.status in ('activa','contraoferta'))) order by p.created_at desc)
                          from (select * from extra_parcels where sender_user = uid order by created_at desc limit 200) p), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('my_role', case when o.driver_user = uid then 'sofer' else 'client' end,
                          'parcel', private.extra_parcel_brief(p), 'route', private.extra_route_brief(r),
                          'counterparty_name', (select display_name from extra_profiles x where x.user_id = case when o.driver_user = uid then o.sender_user else o.driver_user end)) order by o.created_at desc)
                        from (select * from extra_offers where driver_user = uid or sender_user = uid order by created_at desc limit 300) o
                        join extra_parcels p on p.id = o.parcel_id left join extra_routes r on r.id = o.route_id), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('my_role', case when o.driver_user = uid then 'sofer' else 'client' end,
                          'parcel', private.extra_parcel_brief(p), 'route', private.extra_route_brief(r),
                          'counterparty_name', (select display_name from extra_profiles x where x.user_id = case when o.driver_user = uid then o.sender_user else o.driver_user end),
                          'private', case when o.driver_user = uid and private.extra_driver_sees_private(o.parcel_id, uid)
                                          then (select to_jsonb(pp) from extra_parcel_private pp where pp.parcel_id = o.parcel_id) end) order by o.created_at desc)
                        from (select * from extra_orders where driver_user = uid or sender_user = uid order by created_at desc limit 300) o
                        join extra_parcels p on p.id = o.parcel_id left join extra_routes r on r.id = o.route_id), '[]'::jsonb),
    'secrets', coalesce((select jsonb_agg(to_jsonb(s)) from extra_order_secrets s join extra_orders o on o.id = s.order_id where o.sender_user = uid), '[]'::jsonb),
    'threads', coalesce((select jsonb_agg(to_jsonb(t) order by t.last_at desc) from (
        select m.parcel_id, m.driver_user, p.code as parcel_code, p.sender_user, max(m.created_at) as last_at,
               (array_agg(m.body order by m.id desc))[1] as last_body, (array_agg(m.author_user order by m.id desc))[1] as last_author,
               count(*) filter (where m.author_user <> uid and m.read_at is null)::int as unread,
               (select display_name from extra_profiles x where x.user_id = case when m.driver_user = uid then p.sender_user else m.driver_user end) as counterparty_name
          from extra_messages m join extra_parcels p on p.id = m.parcel_id
         where p.sender_user = uid or m.driver_user = uid
         group by m.parcel_id, m.driver_user, p.code, p.sender_user) t), '[]'::jsonb),
    'incidents', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from extra_incidents i join extra_orders o on o.id = i.order_id where o.sender_user = uid or o.driver_user = uid), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r) - 'flagged_abuse' order by r.created_at desc) from extra_ratings r where r.rater_user = uid or r.ratee_user = uid), '[]'::jsonb)
  ) into res;
  return res;
end $$;

create or replace function public.extra_parcel_detail(p_parcel uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare uid uuid := auth.uid(); pc extra_parcels; adm boolean := private.is_admin(); is_sender boolean; ord extra_orders; is_driver boolean; res jsonb;
begin
  if uid is null then raise exception 'Trebuie să fii autentificat' using errcode = '42501'; end if;
  select * into pc from extra_parcels where id = p_parcel;
  if not found then raise exception 'Coletul nu există' using errcode = '22023'; end if;
  is_sender := pc.sender_user = uid;
  select * into ord from extra_orders where parcel_id = p_parcel order by (status = 'anulat'), created_at desc limit 1;
  is_driver := found and ord.driver_user = uid;
  if not (adm or is_sender or is_driver or pc.status in ('publicat','oferta_primita')) then raise exception 'Nu ai acces la acest colet' using errcode = '42501'; end if;
  res := jsonb_build_object(
    'role', case when adm then 'admin' when is_sender then 'sender' when is_driver then 'driver' else 'viewer' end,
    'parcel', to_jsonb(pc), 'sender_name', (select display_name from extra_profiles where user_id = pc.sender_user));
  if adm or is_sender then
    res := res || jsonb_build_object(
      'offers', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('driver_name', (select display_name from extra_profiles x where x.user_id = o.driver_user), 'route', private.extra_route_brief(r)) order by o.created_at desc)
                            from extra_offers o left join extra_routes r on r.id = o.route_id where o.parcel_id = p_parcel), '[]'::jsonb),
      'private', (select to_jsonb(pp) from extra_parcel_private pp where pp.parcel_id = p_parcel),
      'order', case when ord.id is not null then to_jsonb(ord) end,
      'secrets', (select to_jsonb(s) from extra_order_secrets s where s.order_id = ord.id));
  else
    res := res || jsonb_build_object(
      'my_offers', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('route', private.extra_route_brief(r)) order by o.created_at desc)
                               from extra_offers o left join extra_routes r on r.id = o.route_id where o.parcel_id = p_parcel and o.driver_user = uid), '[]'::jsonb),
      'order', case when is_driver then to_jsonb(ord) end,
      'private', case when is_driver and private.extra_driver_sees_private(p_parcel, uid) then (select to_jsonb(pp) from extra_parcel_private pp where pp.parcel_id = p_parcel) end);
    -- descrierea și valoarea declarată sunt vizibile oricărui utilizator autentificat (ca în view-ul public)
  end if;
  return res;
end $$;

-- ---------- administrare ----------
create or replace function public.admin_extra_settings(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare k text; v jsonb;
begin
  perform private.extra_admin_only();
  perform private.extra_req(p is not null and jsonb_typeof(p) = 'object', 'Cerere invalidă');
  for k, v in select key, value from jsonb_each(p) loop
    case k
      when 'cargoextra_enabled' then perform private.extra_req(jsonb_typeof(v) = 'boolean', k || ' trebuie să fie boolean');
      when 'cargoextra_require_verified_driver' then perform private.extra_req(jsonb_typeof(v) = 'boolean', k || ' trebuie să fie boolean');
      when 'cargoextra_commission_pct' then perform private.extra_req(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 50, k || ' trebuie să fie între 0 și 50');
      when 'cargoextra_commission_pct_firma' then perform private.extra_req(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 50, k || ' trebuie să fie între 0 și 50');
      when 'cargoextra_commission_min_eur' then perform private.extra_req(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 100, k || ' trebuie să fie între 0 și 100');
      when 'cargoextra_cancel_free_hours' then perform private.extra_req(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 720, k || ' trebuie să fie între 0 și 720');
      when 'cargoextra_promo_zero_until' then perform private.extra_req(v = 'null'::jsonb or (jsonb_typeof(v) = 'string' and (v #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$'), k || ' trebuie să fie dată (AAAA-LL-ZZ) sau null');
      when 'cargoextra_tariffs' then perform private.extra_req(jsonb_typeof(v) = 'object' and length(v::text) <= 4000, k || ' trebuie să fie obiect JSON');
      else raise exception 'Setare necunoscută: %', k using errcode = '22023';
    end case;
  end loop;
  for k, v in select key, value from jsonb_each(p) loop
    insert into private.app_settings(key, value, updated_at) values (k, v, now()) on conflict (key) do update set value = excluded.value, updated_at = now();
  end loop;
  return public.extra_config();
end $$;

create or replace function public.admin_extra_stats() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare pub int; deliv int;
begin
  perform private.extra_admin_only();
  select count(*) into pub from extra_parcels; select count(*) into deliv from extra_orders where status = 'livrat';
  return jsonb_build_object(
    'drivers_active', (select count(distinct driver_user) from extra_routes where status in ('activ','plin')),
    'clients_active', (select count(distinct sender_user) from extra_parcels where status in ('publicat','oferta_primita','rezervat')),
    'parcels_published', pub, 'parcels_transported', deliv,
    'routes_active', (select count(*) from extra_routes where status = 'activ'),
    'orders_by_status', (select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) from (select status, count(*) c from extra_orders group by status) s),
    'total_value_eur', (select coalesce(sum(price_eur), 0) from extra_orders where status not in ('anulat')),
    'commissions_eur', (select coalesce(sum(commission_eur), 0) from extra_orders where status = 'livrat'),
    'incidents_open', (select count(*) from extra_incidents where status in ('deschis','raspuns_primit','in_analiza')),
    'profiles_pending', (select count(*) from extra_profiles where verification = 'in_verificare'),
    'top_routes', (select coalesce(jsonb_agg(jsonb_build_object('from', f, 'to', t, 'parcels', c) order by c desc), '[]'::jsonb)
                     from (select from_city f, to_city t, count(*) c from extra_parcels group by 1, 2 order by c desc limit 10) x),
    'conversion_rate', case when pub = 0 then null else round(deliv::numeric / pub, 4) end);
end $$;

create or replace function public.admin_extra_queue() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  perform private.extra_admin_only();
  return jsonb_build_object(
    'profiles', coalesce((select jsonb_agg(to_jsonb(p) order by p.updated_at) from extra_profiles p where verification = 'in_verificare'), '[]'::jsonb),
    'incidents', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from extra_incidents i where status in ('deschis','raspuns_primit','in_analiza')), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from extra_ratings r where dispute_status = 'deschisa' or flagged_abuse), '[]'::jsonb),
    'routes', coalesce((select jsonb_agg(to_jsonb(r) - 'path' order by r.created_at desc) from (select * from extra_routes where status in ('activ','plin') order by created_at desc limit 30) r), '[]'::jsonb),
    'parcels', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from (select * from extra_parcels where status in ('publicat','oferta_primita') order by created_at desc limit 30) p), '[]'::jsonb));
end $$;

create or replace function public.admin_extra_verify_profile(p_user uuid, p_status text, p_employer_authorized boolean, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.extra_admin_only();
  perform private.extra_req(p_status in ('neverificat','in_verificare','verificat','respins'), 'Status invalid');
  perform private.assert_clean(p_note, 'notă', 500);
  update extra_profiles set verification = p_status, employer_authorized = coalesce(p_employer_authorized, employer_authorized), verification_note = nullif(btrim(p_note), '') where user_id = p_user;
  if not found then raise exception 'Profilul nu există' using errcode = '22023'; end if;
  perform private.extra_notify(p_user, case p_status when 'verificat' then 'Profil CargoExtra verificat' when 'respins' then 'Profil CargoExtra respins' else 'Profil CargoExtra actualizat' end,
                               coalesce(nullif(btrim(p_note), ''), 'Statusul profilului tău a fost actualizat.'), '#/extra/profil', 'extra-verified:' || p_user || ':' || p_status || ':' || to_char(now(), 'YYYYMMDDHH24MISS'));
end $$;

create or replace function public.admin_extra_moderate(p_kind text, p_id uuid, p_hide boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, private as $$
declare rs text := btrim(coalesce(p_reason, ''));
begin
  perform private.extra_admin_only();
  perform private.extra_req(p_kind in ('route','parcel'), 'Tip invalid (route sau parcel)');
  perform private.extra_req(not coalesce(p_hide, false) or char_length(rs) >= 5, 'Motivul ascunderii este obligatoriu (minimum 5 caractere)');
  perform private.assert_clean(rs, 'motiv', 500);
  if p_kind = 'route' then
    if coalesce(p_hide, false) then
      if exists (select 1 from extra_orders where route_id = p_id and status not in ('anulat','livrat')) then raise exception 'Traseul are comenzi active' using errcode = '22023'; end if;
      update extra_routes set status = 'ascuns', hidden_reason = rs where id = p_id and status in ('activ','plin');
    else
      update extra_routes set status = 'activ', hidden_reason = null where id = p_id and status = 'ascuns';
    end if;
  else
    if coalesce(p_hide, false) then
      if exists (select 1 from extra_orders where parcel_id = p_id and status not in ('anulat','livrat')) then raise exception 'Coletul are o comandă activă' using errcode = '22023'; end if;
      update extra_offers set status = 'expirata' where parcel_id = p_id and status in ('activa','contraoferta');
      update extra_parcels set status = 'ascuns', hidden_reason = rs where id = p_id and status in ('publicat','oferta_primita');
    else
      update extra_parcels set status = 'publicat', hidden_reason = null where id = p_id and status = 'ascuns';
    end if;
  end if;
  if not found then raise exception 'Înregistrarea nu există sau nu are starea potrivită' using errcode = '22023'; end if;
end $$;

create or replace function public.admin_extra_decide_incident(p_incident uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
declare i extra_incidents; ord extra_orders; prev text;
begin
  perform private.extra_admin_only();
  perform private.extra_req(p_status in ('rezolvat','respins','in_analiza'), 'Status invalid');
  perform private.assert_clean(p_note, 'notă', 2000);
  select * into i from extra_incidents where id = p_incident for update;
  if not found then raise exception 'Incidentul nu există' using errcode = '22023'; end if;
  perform private.extra_req(p_status = 'in_analiza' or char_length(btrim(coalesce(p_note, ''))) >= 5, 'Decizia cere o motivare (minimum 5 caractere)');
  update extra_incidents set status = p_status, decision_note = nullif(btrim(p_note), ''),
         decided_by = case when p_status = 'in_analiza' then decided_by else auth.uid() end, decided_at = case when p_status = 'in_analiza' then decided_at else now() end
   where id = p_incident;
  select * into ord from extra_orders where id = i.order_id for update;
  if p_status in ('rezolvat','respins') and ord.status = 'incident'
     and not exists (select 1 from extra_incidents where order_id = ord.id and id <> p_incident and status in ('deschis','raspuns_primit','in_analiza')) then
    select from_status into prev from extra_order_events where order_id = ord.id and to_status = 'incident' and from_status is distinct from 'incident' order by id desc limit 1;
    update extra_orders set status = coalesce(prev, 'confirmat') where id = ord.id;
  end if;
  perform private.extra_event(ord.id, 'admin', 'incident_' || p_status, ord.status, null, jsonb_build_object('incident', p_incident));
  perform private.extra_notify(ord.sender_user, 'Incident ' || p_status, 'Comanda ' || ord.ref || ': un administrator a actualizat incidentul.', '#/extra/comanda/' || ord.id, 'extra-inc-dec:' || p_incident || ':' || p_status || ':s');
  perform private.extra_notify(ord.driver_user, 'Incident ' || p_status, 'Comanda ' || ord.ref || ': un administrator a actualizat incidentul.', '#/extra/comanda/' || ord.id, 'extra-inc-dec:' || p_incident || ':' || p_status || ':d');
end $$;

create or replace function public.admin_extra_resolve_rating(p_rating uuid, p_hide boolean, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.extra_admin_only();
  perform private.assert_clean(p_note, 'notă', 1000);
  update extra_ratings set hidden = coalesce(p_hide, false), dispute_status = case when coalesce(p_hide, false) then 'ascunsa' else 'mentinuta' end,
         admin_note = nullif(btrim(p_note), ''), flagged_abuse = false where id = p_rating;
  if not found then raise exception 'Evaluarea nu există' using errcode = '22023'; end if;
end $$;

-- ---------- drepturi de execuție ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'extra\_%' or p.proname like 'admin\_extra\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
    if f.proname in ('extra_config','extra_track','extra_user_rating') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'private' and p.proname like 'extra\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    -- cele folosite în politici RLS / view-uri rulează în contextul apelantului sau al proprietarului
    if f.proname in ('extra_is_sender','extra_order_party','extra_driver_sees_private') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    -- funcțiile apelate din view-uri se execută cu drepturile apelantului (nu ale proprietarului view-ului)
    if f.proname = 'extra_range_peak' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
