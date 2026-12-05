-- =====================================================================
-- Bursa Transport – schema Supabase (Postgres 15+)
-- Model: bursă cu licitație (stil DAT / Truckstop / uShip), adaptat RO/UE (EUR, km).
-- Rulează o singură dată în Supabase → SQL Editor (sau `supabase db push`).
-- Scrierile sensibile (oferte, atribuire, status) trec DOAR prin funcții RPC
-- `security definer`, care verifică regulile și blochează rândul (fără dublă atribuire).
-- =====================================================================

create extension if not exists pgcrypto;

-- funcții ajutătoare interne: schema `private` nu e expusă prin API
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------- tipuri ----------
do $$ begin
  create type company_type as enum ('shipper', 'carrier', 'both');
exception when duplicate_object then null; end $$;
do $$ begin
  create type vehicle_type as enum ('prelata','frigorific','duba','cisterna','platforma','basculanta','container','autoutilitara');
exception when duplicate_object then null; end $$;
do $$ begin
  create type bid_mode as enum ('licitatie','licitatie_fix','fix','contact');
exception when duplicate_object then null; end $$;
do $$ begin
  create type load_status as enum ('activ','atribuit','in_tranzit','livrat','anulat');
exception when duplicate_object then null; end $$;
do $$ begin
  create type bid_status as enum ('activa','contraoferta','acceptata','respinsa','retrasa');
exception when duplicate_object then null; end $$;

-- ---------- firme și utilizatori ----------
create table if not exists companies (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null,
  type                      company_type not null,
  cui                       text unique,                 -- cod fiscal (verificat la ANAF)
  cui_verified              boolean not null default false,
  transport_license         text,                        -- licență ARR / licență comunitară
  license_verified          boolean not null default false,
  cmr_insurance_eur         numeric(12,2),
  cmr_insurance_valid_until date,
  fleet_size                int,
  city                      text,
  country                   char(2) not null default 'RO',
  phone                     text,
  contact_name              text,
  days_to_pay_avg           int,                         -- calculat periodic din bookings
  on_time_pct               int,
  credit_score              int,
  completed_count           int not null default 0,      -- curse livrate (actualizat de set_load_status)
  member_since              date not null default current_date,
  is_demo                   boolean not null default false,
  created_at                timestamptz not null default now()
);

create table if not exists profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  company_id  uuid references companies(id) on delete set null,
  full_name   text,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- firma utilizatorului logat (folosită în RLS și RPC)
create or replace function private.my_company_id() returns uuid
language sql stable security definer set search_path = public, private as $$
  select company_id from profiles where id = auth.uid()
$$;
create or replace function private.my_company_type() returns company_type
language sql stable security definer set search_path = public, private as $$
  select c.type from profiles p join companies c on c.id = p.company_id where p.id = auth.uid()
$$;

-- profil creat automat la înregistrare (Supabase Auth)
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- creează firma utilizatorului (o singură dată) și îl leagă de ea; verificările rămân false până la validare
create or replace function register_company(p_name text, p_type company_type, p_cui text, p_city text, p_phone text, p_contact text)
returns companies language plpgsql security definer set search_path = public, private as $$
declare c companies;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat'; end if;
  if my_company_id() is not null then raise exception 'Contul are deja o firmă'; end if;
  insert into companies(name, type, cui, city, phone, contact_name) values (p_name, p_type, p_cui, p_city, p_phone, p_contact) returning * into c;
  update profiles set company_id = c.id where id = auth.uid();
  return c;
end $$;

-- ---------- încărcări ----------
create table if not exists loads (
  id                  uuid primary key default gen_random_uuid(),
  shipper_company_id  uuid references companies(id),           -- null pentru anunțuri preluate din Facebook
  created_by          uuid references auth.users(id),
  from_city           text,
  from_country        char(2),
  to_city             text,
  to_country          char(2),
  load_date           date,
  unload_date         date,
  load_window         text,
  unload_window       text,
  weight_t            numeric(6,2),
  volume_m3           numeric(6,1),
  pallets             int,
  vehicle_type        vehicle_type,
  distance_km         int,
  budget_eur          numeric(12,2),
  bid_mode            bid_mode not null default 'licitatie',
  bid_deadline        timestamptz,
  book_now_eur        numeric(12,2),
  payment_terms_days  int,
  notes               text,
  contact_name        text,
  phone               text,
  status              load_status not null default 'activ',
  carrier_company_id  uuid references companies(id),           -- setat la atribuire
  final_price_eur     numeric(12,2),
  source              text not null default 'platforma' check (source in ('platforma','facebook')),
  source_url          text unique,
  source_group        text,
  source_author       text,
  source_text         text,
  source_posted_at    timestamptz,
  bid_count           int not null default 0,                   -- denormalizat (trigger pe bids)
  best_bid_eur        numeric(12,2),
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint auction_needs_deadline check (bid_mode not in ('licitatie','licitatie_fix') or bid_deadline is not null),
  constraint fix_needs_price check (bid_mode not in ('fix','licitatie_fix') or book_now_eur > 0),
  constraint fb_is_contact_only check (source <> 'facebook' or bid_mode = 'contact'),
  constraint platform_has_shipper check (source = 'facebook' or shipper_company_id is not null)
);
create index if not exists loads_status_idx on loads(status, bid_deadline);
create index if not exists loads_lane_idx on loads(from_country, to_country, vehicle_type);
create index if not exists loads_shipper_idx on loads(shipper_company_id);
create index if not exists loads_carrier_idx on loads(carrier_company_id);
create index if not exists loads_created_by_idx on loads(created_by);

create table if not exists trucks (
  id                  uuid primary key default gen_random_uuid(),
  carrier_company_id  uuid references companies(id),
  created_by          uuid references auth.users(id),
  loc_city            text,
  loc_country         char(2),
  dest_city           text,
  dest_country        char(2),
  avail_date          date,
  vehicle_type        vehicle_type,
  capacity_t          numeric(6,2),
  pallets             int,
  volume_m3           numeric(6,1),
  notes               text,
  contact_name        text,
  phone               text,
  source              text not null default 'platforma' check (source in ('platforma','facebook')),
  source_url          text unique,
  source_group        text,
  source_author       text,
  source_text         text,
  source_posted_at    timestamptz,
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now()
);
create index if not exists trucks_carrier_idx on trucks(carrier_company_id);
create index if not exists trucks_created_by_idx on trucks(created_by);

-- ---------- oferte, rezervări, status, evaluări, mesaje ----------
create table if not exists bids (
  id                  uuid primary key default gen_random_uuid(),
  load_id             uuid not null references loads(id) on delete cascade,
  carrier_company_id  uuid not null references companies(id),
  created_by          uuid references auth.users(id),
  price_eur           numeric(12,2) not null check (price_eur > 0),
  counter_price_eur   numeric(12,2) check (counter_price_eur > 0),
  note                text,
  status              bid_status not null default 'activa',
  is_book_now         boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- o singură ofertă activă per transportator per încărcare
create unique index if not exists bids_one_active on bids(load_id, carrier_company_id) where status in ('activa','contraoferta');
create index if not exists bids_load_idx on bids(load_id);
create index if not exists bids_carrier_idx on bids(carrier_company_id);
create index if not exists bids_created_by_idx on bids(created_by);

create table if not exists bookings (
  id                  uuid primary key default gen_random_uuid(),
  load_id             uuid not null unique references loads(id) on delete cascade,
  bid_id              uuid references bids(id),
  shipper_company_id  uuid not null references companies(id),
  carrier_company_id  uuid not null references companies(id),
  price_eur           numeric(12,2) not null,
  distance_km         int,
  booked_at           timestamptz not null default now(),
  picked_up_at        timestamptz,
  delivered_at        timestamptz,
  paid_at             timestamptz
);
create index if not exists bookings_bid_idx on bookings(bid_id);
create index if not exists bookings_shipper_idx on bookings(shipper_company_id);
create index if not exists bookings_carrier_idx on bookings(carrier_company_id);

create table if not exists load_status_events (
  id             bigint generated always as identity primary key,
  load_id        uuid not null references loads(id) on delete cascade,
  status         load_status not null,
  by_company_id  uuid references companies(id),
  at             timestamptz not null default now()
);
create index if not exists status_events_load_idx on load_status_events(load_id);
create index if not exists status_events_by_idx on load_status_events(by_company_id);

create table if not exists ratings (
  id             uuid primary key default gen_random_uuid(),
  booking_id     uuid references bookings(id) on delete cascade,   -- null doar la recenziile demo
  company_id     uuid not null references companies(id),   -- firma evaluată
  by_company_id  uuid not null references companies(id),   -- firma care evaluează
  stars          int not null check (stars between 1 and 5),
  comment        text check (char_length(comment) <= 500),
  created_at     timestamptz not null default now(),
  unique (booking_id, by_company_id)
);
create index if not exists ratings_company_idx on ratings(company_id);
create index if not exists ratings_by_idx on ratings(by_company_id);

create table if not exists messages (
  id          uuid primary key default gen_random_uuid(),
  load_id     uuid not null references loads(id) on delete cascade,
  company_id  uuid not null references companies(id),
  author_id   uuid not null references auth.users(id),
  body        text not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists messages_load_idx on messages(load_id);
create index if not exists messages_company_idx on messages(company_id);
create index if not exists messages_author_idx on messages(author_id);
create index if not exists profiles_company_idx on profiles(company_id);

-- nr. de oferte și cea mai bună ofertă, denormalizate pe încărcare (citibile public fără acces la bids)
create or replace function private._refresh_bid_stats() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare lid uuid := coalesce(new.load_id, old.load_id);
begin
  update loads set
    bid_count = (select count(*) from bids b where b.load_id = lid and b.status <> 'retrasa'),
    best_bid_eur = (select min(b.price_eur) from bids b where b.load_id = lid and b.status in ('activa','contraoferta'))
  where id = lid;
  return null;
end $$;
drop trigger if exists bids_stats on bids;
create trigger bids_stats after insert or update or delete on bids for each row execute function private._refresh_bid_stats();

-- ---------- view-uri ----------
-- security_invoker: respectă RLS și drepturile pe coloane ale celui care citește.
drop view if exists loads_with_bid_stats;
drop view if exists companies_public;
create view companies_public with (security_invoker = true) as
select c.id, c.name, c.type, c.city, c.country, c.cui, c.cui_verified, c.transport_license, c.license_verified,
       c.cmr_insurance_eur, c.cmr_insurance_valid_until, c.fleet_size, c.days_to_pay_avg, c.on_time_pct, c.credit_score,
       c.completed_count as completed, c.member_since, c.is_demo, c.created_at,
       (select round(avg(r.stars)::numeric, 1) from ratings r where r.company_id = c.id) as rating_avg,
       (select count(*) from ratings r where r.company_id = c.id) as rating_count
from companies c;

-- tarif mediu pe rută (ultimele 30 de zile, din încărcări atribuite)
drop view if exists lane_rates;
create view lane_rates with (security_invoker = true) as
select l.from_country, l.to_country, l.vehicle_type,
       count(*) as n,
       round(avg(l.final_price_eur / l.distance_km)::numeric, 2) as avg_eur_km,
       round(min(l.final_price_eur / l.distance_km)::numeric, 2) as min_eur_km,
       round(max(l.final_price_eur / l.distance_km)::numeric, 2) as max_eur_km
from loads l
where l.status in ('atribuit','in_tranzit','livrat') and l.final_price_eur > 0 and l.distance_km > 0
  and l.updated_at > now() - interval '30 days'
group by 1, 2, 3;

-- contactele se văd doar de părți (sau la anunțurile „doar contact”)
create or replace function load_contact(p_load_id uuid) returns table(contact_name text, phone text)
language sql stable security definer set search_path = public, private as $$
  select l.contact_name, l.phone from loads l
  where l.id = p_load_id
    and (l.bid_mode = 'contact' or my_company_id() in (l.shipper_company_id, l.carrier_company_id))
$$;
create or replace function my_deal_contacts() returns table(load_id uuid, company_id uuid, contact_name text, phone text)
language sql stable security definer set search_path = public, private as $$
  select bk.load_id, c.id, c.contact_name, c.phone
  from bookings bk join companies c on c.id in (bk.shipper_company_id, bk.carrier_company_id)
  where my_company_id() in (bk.shipper_company_id, bk.carrier_company_id)
  union all
  select null, c.id, c.contact_name, c.phone from companies c where c.id = my_company_id()
$$;

-- ---------- RPC: licitație ----------
create or replace function place_bid(p_load_id uuid, p_price numeric, p_note text default null) returns bids
language plpgsql security definer set search_path = public, private as $$
declare l loads; me uuid := my_company_id(); b bids;
begin
  if me is null or my_company_type() not in ('carrier','both') then raise exception 'Doar transportatorii pot licita'; end if;
  select * into l from loads where id = p_load_id for update;
  if not found then raise exception 'Încărcarea nu există'; end if;
  if l.shipper_company_id = me then raise exception 'Nu poți licita la propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('licitatie','licitatie_fix') or l.bid_deadline <= now() then raise exception 'Licitația este închisă'; end if;
  if p_price is null or p_price < 10 then raise exception 'Preț invalid'; end if;
  update bids set price_eur = p_price, note = p_note, status = 'activa', counter_price_eur = null, updated_at = now()
    where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta') returning * into b;
  if not found then
    insert into bids(load_id, carrier_company_id, created_by, price_eur, note) values (p_load_id, me, auth.uid(), p_price, p_note) returning * into b;
  end if;
  return b;
end $$;

create or replace function withdraw_bid(p_bid_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  update bids set status = 'retrasa', updated_at = now()
   where id = p_bid_id and carrier_company_id = my_company_id() and status in ('activa','contraoferta');
  if not found then raise exception 'Oferta nu poate fi retrasă'; end if;
end $$;

create or replace function counter_bid(p_bid_id uuid, p_price numeric) returns void
language plpgsql security definer set search_path = public, private as $$
declare b bids; l loads;
begin
  select * into b from bids where id = p_bid_id for update;
  select * into l from loads where id = b.load_id for update;
  if l.shipper_company_id is distinct from my_company_id() then raise exception 'Doar expeditorul poate face contraofertă'; end if;
  if l.status <> 'activ' or b.status not in ('activa','contraoferta') then raise exception 'Nu se mai poate face contraofertă'; end if;
  update bids set status = 'contraoferta', counter_price_eur = p_price, updated_at = now() where id = p_bid_id;
end $$;

create or replace function decline_bid(p_bid_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare b bids; l loads; me uuid := my_company_id();
begin
  select * into b from bids where id = p_bid_id for update;
  select * into l from loads where id = b.load_id;
  if b.carrier_company_id = me and b.status = 'contraoferta' then
    update bids set status = 'activa', counter_price_eur = null, updated_at = now() where id = p_bid_id;   -- transportatorul refuză contraoferta
  elsif l.shipper_company_id = me and b.status in ('activa','contraoferta') then
    update bids set status = 'respinsa', updated_at = now() where id = p_bid_id;
  else
    raise exception 'Operație nepermisă';
  end if;
end $$;

-- atribuire internă (apelată doar din RPC-urile de mai jos)
create or replace function private._award(p_load loads, p_bid bids, p_price numeric) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare bk bookings;
begin
  update bids set status = 'acceptata', price_eur = p_price, updated_at = now() where id = p_bid.id;
  update bids set status = 'respinsa', updated_at = now() where load_id = p_load.id and id <> p_bid.id and status in ('activa','contraoferta');
  update loads set status = 'atribuit', carrier_company_id = p_bid.carrier_company_id, final_price_eur = p_price, updated_at = now() where id = p_load.id;
  insert into bookings(load_id, bid_id, shipper_company_id, carrier_company_id, price_eur, distance_km)
    values (p_load.id, p_bid.id, p_load.shipper_company_id, p_bid.carrier_company_id, p_price, p_load.distance_km) returning * into bk;
  insert into load_status_events(load_id, status, by_company_id) values (p_load.id, 'atribuit', my_company_id());
  return bk;
end $$;
revoke all on function private._award(loads, bids, numeric) from public;

create or replace function accept_bid(p_bid_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare b bids; l loads;
begin
  select * into b from bids where id = p_bid_id for update;
  if not found then raise exception 'Oferta nu există'; end if;
  select * into l from loads where id = b.load_id for update;
  if l.shipper_company_id is distinct from my_company_id() then raise exception 'Doar expeditorul poate accepta'; end if;
  if l.status <> 'activ' then raise exception 'Încărcarea a fost deja atribuită'; end if;
  if b.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai e activă'; end if;
  return _award(l, b, b.price_eur);
end $$;

create or replace function accept_counter(p_bid_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare b bids; l loads;
begin
  select * into b from bids where id = p_bid_id for update;
  if b.carrier_company_id is distinct from my_company_id() or b.status <> 'contraoferta' then raise exception 'Nu există contraofertă de acceptat'; end if;
  select * into l from loads where id = b.load_id for update;
  if l.status <> 'activ' then raise exception 'Încărcarea a fost deja atribuită'; end if;
  return _award(l, b, b.counter_price_eur);
end $$;

create or replace function book_now(p_load_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare l loads; b bids; me uuid := my_company_id();
begin
  if me is null or my_company_type() not in ('carrier','both') then raise exception 'Doar transportatorii pot rezerva'; end if;
  select * into l from loads where id = p_load_id for update;
  if l.shipper_company_id = me then raise exception 'Nu poți rezerva propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('fix','licitatie_fix') or l.book_now_eur is null then raise exception 'Încărcarea nu mai poate fi rezervată'; end if;
  update bids set status = 'retrasa' where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta');
  insert into bids(load_id, carrier_company_id, created_by, price_eur, note, is_book_now)
    values (p_load_id, me, auth.uid(), l.book_now_eur, 'Rezervă acum', true) returning * into b;
  return _award(l, b, l.book_now_eur);
end $$;

create or replace function set_load_status(p_load_id uuid, p_status load_status) returns void
language plpgsql security definer set search_path = public, private as $$
declare l loads; me uuid := my_company_id(); party boolean;
begin
  select * into l from loads where id = p_load_id for update;
  party := me in (l.shipper_company_id, l.carrier_company_id);
  if p_status = 'in_tranzit' and l.status = 'atribuit' and party then
    update bookings set picked_up_at = now() where load_id = p_load_id;
  elsif p_status = 'livrat' and l.status = 'in_tranzit' and party then
    update bookings set delivered_at = now() where load_id = p_load_id;
    update companies set completed_count = completed_count + 1 where id in (l.shipper_company_id, l.carrier_company_id);
  elsif p_status = 'anulat' and l.status = 'activ' and me = l.shipper_company_id then
    update bids set status = 'respinsa' where load_id = p_load_id and status in ('activa','contraoferta');
  else
    raise exception 'Schimbarea de status nu este permisă';
  end if;
  update loads set status = p_status, updated_at = now() where id = p_load_id;
  insert into load_status_events(load_id, status, by_company_id) values (p_load_id, p_status, me);
end $$;

-- ---------- RLS ----------
alter table companies          enable row level security;
alter table profiles           enable row level security;
alter table loads              enable row level security;
alter table trucks             enable row level security;
alter table bids               enable row level security;
alter table bookings           enable row level security;
alter table load_status_events enable row level security;
alter table ratings            enable row level security;
alter table messages           enable row level security;

-- firme: directorul public e vizibil tuturor; doar membrii își editează firma
drop policy if exists companies_read on companies;
create policy companies_read on companies for select using (true);
drop policy if exists companies_update on companies;
create policy companies_update on companies for update to authenticated using (id = (select private.my_company_id()))
  with check (id = (select private.my_company_id()));

drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- încărcări: toată lumea le vede; expeditorul le creează/editează cât sunt „activ” și fără oferte
drop policy if exists loads_read on loads;
create policy loads_read on loads for select using (true);
drop policy if exists loads_insert on loads;
create policy loads_insert on loads for insert to authenticated
  with check (shipper_company_id = (select private.my_company_id()) and created_by = (select auth.uid()) and status = 'activ'
              and carrier_company_id is null and (source = 'platforma' or (source = 'facebook' and bid_mode = 'contact')));
drop policy if exists loads_update on loads;
create policy loads_update on loads for update to authenticated
  using (shipper_company_id = (select private.my_company_id()) and status = 'activ'
         and not exists (select 1 from bids b where b.load_id = loads.id and b.status <> 'retrasa'))
  with check (shipper_company_id = (select private.my_company_id()) and status = 'activ' and carrier_company_id is null);
drop policy if exists loads_delete on loads;
create policy loads_delete on loads for delete to authenticated
  using (shipper_company_id = (select private.my_company_id()) and status = 'activ'
         and not exists (select 1 from bids b where b.load_id = loads.id and b.status <> 'retrasa'));

drop policy if exists trucks_read on trucks;
create policy trucks_read on trucks for select using (true);
drop policy if exists trucks_write on trucks;
drop policy if exists trucks_insert on trucks;
create policy trucks_insert on trucks for insert to authenticated
  with check (carrier_company_id = (select private.my_company_id()) and source in ('platforma','facebook'));
drop policy if exists trucks_update on trucks;
create policy trucks_update on trucks for update to authenticated
  using (carrier_company_id = (select private.my_company_id())) with check (carrier_company_id = (select private.my_company_id()));
drop policy if exists trucks_delete on trucks;
create policy trucks_delete on trucks for delete to authenticated using (carrier_company_id = (select private.my_company_id()));

-- oferte: vizibile utilizatorilor logați (licitație transparentă); scrierea doar prin RPC
drop policy if exists bids_read on bids;
create policy bids_read on bids for select to authenticated using (true);

-- rezervări: doar părțile
drop policy if exists bookings_read on bookings;
create policy bookings_read on bookings for select to authenticated
  using ((select private.my_company_id()) in (shipper_company_id, carrier_company_id));

drop policy if exists status_read on load_status_events;
create policy status_read on load_status_events for select using (true);

-- evaluări: publice; doar părțile unei curse livrate, o singură dată, despre cealaltă parte
drop policy if exists ratings_read on ratings;
create policy ratings_read on ratings for select using (true);
drop policy if exists ratings_insert on ratings;
create policy ratings_insert on ratings for insert to authenticated with check (
  by_company_id = (select private.my_company_id()) and exists (
    select 1 from bookings bk where bk.id = booking_id and bk.delivered_at is not null
      and ((bk.shipper_company_id = by_company_id and bk.carrier_company_id = company_id)
        or (bk.carrier_company_id = by_company_id and bk.shipper_company_id = company_id))));

-- mesaje pe încărcare: utilizatorii logați citesc; scriu în numele propriei firme
drop policy if exists messages_read on messages;
create policy messages_read on messages for select to authenticated using (true);
drop policy if exists messages_insert on messages;
create policy messages_insert on messages for insert to authenticated
  with check (company_id = (select private.my_company_id()) and author_id = (select auth.uid()));

-- ---------- permisiuni ----------
-- Supabase dă implicit ALL pe tabele și EXECUTE pe funcții rolurilor anon/authenticated; retragem și acordăm explicit.
revoke all on companies, profiles, loads, trucks, bids, bookings, load_status_events, ratings, messages,
  companies_public, lane_rates from anon, authenticated;
grant usage on schema public to anon, authenticated;
-- telefon / persoană de contact NU sunt citibile direct (load_contact / my_deal_contacts)
grant select (id, shipper_company_id, created_by, from_city, from_country, to_city, to_country, load_date, unload_date, load_window,
  unload_window, weight_t, volume_m3, pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur,
  payment_terms_days, notes, status, carrier_company_id, final_price_eur, source, source_url, source_group, source_author, source_text,
  source_posted_at, bid_count, best_bid_eur, is_demo, created_at, updated_at) on loads to anon, authenticated;
grant select (id, name, type, cui, cui_verified, transport_license, license_verified, cmr_insurance_eur, cmr_insurance_valid_until,
  fleet_size, city, country, days_to_pay_avg, on_time_pct, credit_score, completed_count, member_since, is_demo, created_at)
  on companies to anon, authenticated;
grant select on trucks, load_status_events, ratings, companies_public, lane_rates to anon, authenticated;
grant select on bids, bookings, messages, profiles to authenticated;
grant insert, delete on loads to authenticated;
grant update (from_city, from_country, to_city, to_country, load_date, unload_date, load_window, unload_window, weight_t, volume_m3,
  pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur, payment_terms_days, notes, contact_name, phone, updated_at)
  on loads to authenticated;                                   -- status/atribuire doar prin RPC
grant insert, update, delete on trucks to authenticated;
-- firma: membrii editează datele, dar NU câmpurile de verificare (le setează adminul / service role)
grant update (name, transport_license, cmr_insurance_eur, cmr_insurance_valid_until, fleet_size, city, country, phone, contact_name)
  on companies to authenticated;
grant update (full_name) on profiles to authenticated;        -- company_id se setează doar prin register_company()
grant insert on ratings, messages to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function register_company(text, company_type, text, text, text, text), place_bid(uuid, numeric, text), withdraw_bid(uuid),
  counter_bid(uuid, numeric), decline_bid(uuid), accept_bid(uuid), accept_counter(uuid), book_now(uuid), set_load_status(uuid, load_status),
  my_deal_contacts() to authenticated;
grant execute on function load_contact(uuid) to anon, authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.my_company_id(), private.my_company_type() to authenticated;

-- Realtime (oferte și mesaje live), dacă publicația există
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table bids, messages, loads;
  end if;
exception when duplicate_object then null; end $$;

-- date DEMO „vii” (pg_cron) – vezi migrations/20261205171000_fb_import_and_demo_refresh.sql
