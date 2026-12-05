-- =====================================================================
-- ETAPA 1: licitații inverse avansate, verificarea firmelor, securitate
-- (aplicată peste init + private_helpers + fb_import_and_demo_refresh)
-- =====================================================================

-- ---------- utilitare comune ----------
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;

-- ora serverului: clientul își calculează decalajul față de ea (cronometru sincronizat)
create or replace function public.server_now() returns timestamptz
language sql volatile security invoker set search_path = public as $$ select clock_timestamp() $$;

-- limitare de ritm per utilizator (anti-spam / anti-abuz)
create table if not exists private.rate_events (
  user_id uuid not null,
  action  text not null,
  at      timestamptz not null default clock_timestamp()
);
create index if not exists rate_events_idx on private.rate_events(user_id, action, at);
create or replace function private.rate_limit(p_action text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = public, private as $$
declare n int; uid uuid := auth.uid();
begin
  if uid is null then return; end if;  -- service role / cron
  select count(*) into n from private.rate_events where user_id = uid and action = p_action and at > clock_timestamp() - p_window;
  if n >= p_max then raise exception 'Prea multe cereri (%). Încearcă din nou puțin mai târziu.', p_action using errcode = 'P0429'; end if;
  insert into private.rate_events(user_id, action) values (uid, p_action);
end $$;

-- validare text (defensiv; React escapează oricum la afișare, iar PostgREST folosește parametri → fără SQL injection)
create or replace function private.assert_clean(p_val text, p_field text, p_max int) returns void
language plpgsql immutable set search_path = public, private as $$
begin
  if p_val is null then return; end if;
  if char_length(p_val) > p_max then raise exception 'Câmpul „%” este prea lung (max. % caractere)', p_field, p_max using errcode = '22001'; end if;
  if p_val ~* '<\s*/?\s*(script|iframe|object|embed|style|svg|img|link|meta)\y|javascript\s*:|\yon[a-z]+\s*=' then
    raise exception 'Câmpul „%” conține cod nepermis', p_field using errcode = '22023';
  end if;
  if p_val ~ '[\x00-\x08\x0B\x0C\x0E-\x1F]' then raise exception 'Câmpul „%” conține caractere invalide', p_field using errcode = '22023'; end if;
end $$;

-- ---------- firme: blocare, risc, date pentru verificare ----------
alter table companies add column if not exists blocked          boolean not null default false;
alter table companies add column if not exists blocked_reason   text;
alter table companies add column if not exists risk_score       int not null default 50 check (risk_score between 0 and 100);
alter table companies add column if not exists risk_factors     jsonb not null default '[]';
alter table companies add column if not exists vat_country      char(2) not null default 'RO';
alter table companies add column if not exists cmr_verified     boolean not null default false;
alter table companies add column if not exists iban_verified    boolean not null default false;
alter table companies add column if not exists representative_verified boolean not null default false;
alter table companies add column if not exists vies_verified    boolean not null default false;
alter table companies add column if not exists official_name    text;   -- denumirea găsită la ANAF / VIES

-- nicio insignă „verificat” fără verificare reală: firmele demo pierd flag-urile setate manual
update companies set cui_verified = false, license_verified = false where is_demo;

create or replace function private.assert_active_company() returns uuid
language plpgsql stable security definer set search_path = public, private as $$
declare c companies;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '28000'; end if;
  select co.* into c from profiles p join companies co on co.id = p.company_id where p.id = auth.uid();
  if not found then raise exception 'Înregistrează-ți firma mai întâi'; end if;
  if c.blocked then raise exception 'Firma este blocată%', coalesce(': ' || c.blocked_reason, '') using errcode = '42501'; end if;
  return c.id;
end $$;

-- ---------- licitații: vizibilitate, atribuire automată, pas minim, prelungiri ----------
alter table loads add column if not exists auction_visibility text not null default 'public' check (auction_visibility in ('public','sealed'));
alter table loads add column if not exists auto_award        boolean not null default false;
alter table loads add column if not exists min_decrement_eur numeric(12,2) not null default 10 check (min_decrement_eur >= 1 and min_decrement_eur <= 10000);
alter table loads add column if not exists extensions        int not null default 0;
alter table loads add column if not exists awarded_by        text check (awarded_by in ('manual','auto','book_now','counter'));
alter table loads add column if not exists closed_at         timestamptz;

-- validări de conținut pe încărcări / camioane / mesaje / firme
alter table loads drop constraint if exists loads_text_len;
alter table loads add constraint loads_text_len check (char_length(coalesce(notes,'')) <= 2000 and char_length(coalesce(from_city,'')) <= 80 and char_length(coalesce(to_city,'')) <= 80
  and char_length(coalesce(contact_name,'')) <= 120 and char_length(coalesce(source_text,'')) <= 8000) not valid;
alter table loads drop constraint if exists loads_phone_fmt;
alter table loads add constraint loads_phone_fmt check (phone is null or phone ~ '^[+0-9 ()./-]{6,25}$') not valid;
alter table loads drop constraint if exists loads_numbers;
alter table loads add constraint loads_numbers check ((weight_t is null or weight_t between 0 and 100) and (budget_eur is null or budget_eur between 0 and 1000000)
  and (book_now_eur is null or book_now_eur between 10 and 1000000) and (distance_km is null or distance_km between 0 and 10000)) not valid;
alter table trucks drop constraint if exists trucks_phone_fmt;
alter table trucks add constraint trucks_phone_fmt check (phone is null or phone ~ '^[+0-9 ()./-]{6,25}$') not valid;
alter table companies drop constraint if exists companies_cui_fmt;
alter table companies add constraint companies_cui_fmt check (cui is null or upper(replace(cui,' ','')) ~ '^([A-Z]{2})?[0-9A-Z]{2,14}$') not valid;

create or replace function private.validate_content() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_table_name = 'loads' then
    perform private.assert_clean(new.notes, 'observații', 2000); perform private.assert_clean(new.from_city, 'oraș încărcare', 80);
    perform private.assert_clean(new.to_city, 'oraș descărcare', 80); perform private.assert_clean(new.contact_name, 'persoană de contact', 120);
    perform private.assert_clean(new.load_window, 'fereastră încărcare', 60); perform private.assert_clean(new.unload_window, 'fereastră descărcare', 60);
    if tg_op = 'INSERT' and auth.uid() is not null then
      perform private.assert_active_company();
      perform private.rate_limit('load_post_hour', 30, interval '1 hour');
      perform private.rate_limit('load_post_day', 200, interval '1 day');
    end if;
  elsif tg_table_name = 'trucks' then
    perform private.assert_clean(new.notes, 'observații', 2000); perform private.assert_clean(new.loc_city, 'localitate', 80);
    perform private.assert_clean(new.dest_city, 'destinație', 80); perform private.assert_clean(new.contact_name, 'persoană de contact', 120);
    if tg_op = 'INSERT' and auth.uid() is not null then perform private.assert_active_company(); perform private.rate_limit('truck_post_hour', 30, interval '1 hour'); end if;
  elsif tg_table_name = 'messages' then
    perform private.assert_clean(new.body, 'mesaj', 1000);
    if auth.uid() is not null then perform private.assert_active_company(); end if;
    perform private.rate_limit('message', 20, interval '1 minute');
  elsif tg_table_name = 'companies' then
    perform private.assert_clean(new.name, 'denumire', 160); perform private.assert_clean(new.city, 'oraș', 80);
    perform private.assert_clean(new.contact_name, 'persoană de contact', 120); perform private.assert_clean(new.transport_license, 'licență', 120);
    if new.phone is not null and new.phone !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Telefon invalid'; end if;
  elsif tg_table_name = 'ratings' then
    perform private.assert_clean(new.comment, 'comentariu', 500);
    perform private.rate_limit('rating', 20, interval '1 day');
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['loads','trucks','messages','companies','ratings'] loop
    execute format('drop trigger if exists validate_content on %I', t);
    execute format('create trigger validate_content before insert or update on %I for each row execute function private.validate_content()', t);
  end loop;
end $$;

-- ---------- istoric imuabil al ofertelor ----------
create table if not exists bid_events (
  id                 bigint generated always as identity primary key,
  bid_id             uuid not null,          -- fără FK: istoricul rămâne chiar dacă încărcarea e ștearsă
  load_id            uuid not null,
  carrier_company_id uuid not null,
  event              text not null,
  price_eur          numeric(12,2),
  counter_price_eur  numeric(12,2),
  source             text not null default 'manual' check (source in ('manual','proxy','system')),
  actor              uuid,
  at                 timestamptz not null default clock_timestamp()
);
create index if not exists bid_events_load_idx on bid_events(load_id, at);
create index if not exists bid_events_carrier_idx on bid_events(carrier_company_id);

create or replace function private.forbid_change() returns trigger
language plpgsql set search_path = public, private as $$
begin raise exception 'Înregistrare imuabilă (%): nu poate fi modificată sau ștearsă', tg_table_name using errcode = '42501'; end $$;
drop trigger if exists bid_events_immutable on bid_events;
create trigger bid_events_immutable before update or delete on bid_events for each row execute function private.forbid_change();

create or replace function private.log_bid_event() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare ev text; src text := coalesce(nullif(current_setting('bursa.bid_source', true), ''), 'manual');
begin
  if tg_op = 'INSERT' then ev := case when new.is_book_now then 'book_now' else 'placed' end;
  elsif new.status is distinct from old.status then
    ev := case new.status when 'retrasa' then 'withdrawn' when 'contraoferta' then 'countered' when 'acceptata' then 'accepted' when 'respinsa' then 'rejected'
                          when 'activa' then case when old.status = 'contraoferta' and new.price_eur = old.price_eur then 'counter_declined' else 'updated' end end;
  elsif new.price_eur is distinct from old.price_eur then ev := 'updated';
  else return new; end if;
  insert into bid_events(bid_id, load_id, carrier_company_id, event, price_eur, counter_price_eur, source, actor)
    values (new.id, new.load_id, new.carrier_company_id, ev, new.price_eur, new.counter_price_eur, case when ev in ('accepted','rejected') and src = 'manual' and auth.uid() is null then 'system' else src end, auth.uid());
  return new;
end $$;
drop trigger if exists bids_log on bids;
create trigger bids_log after insert or update on bids for each row execute function private.log_bid_event();

-- statistica publică: la licitațiile confidențiale nu se publică cea mai bună ofertă
create or replace function private._refresh_bid_stats() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare lid uuid := coalesce(new.load_id, old.load_id);
begin
  update loads set
    bid_count = (select count(*) from bids b where b.load_id = lid and b.status <> 'retrasa'),
    best_bid_eur = case when auction_visibility = 'sealed' then null
                        else (select min(b.price_eur) from bids b where b.load_id = lid and b.status in ('activa','contraoferta')) end
  where id = lid;
  return null;
end $$;

-- ---------- licitare automată (proxy) ----------
create table if not exists proxy_bids (
  load_id            uuid not null references loads(id) on delete cascade,
  carrier_company_id uuid not null references companies(id),
  min_price_eur      numeric(12,2) not null check (min_price_eur >= 10),
  active             boolean not null default true,
  created_by         uuid references auth.users(id),
  created_at         timestamptz not null default clock_timestamp(),
  updated_at         timestamptz not null default clock_timestamp(),
  primary key (load_id, carrier_company_id)
);
create index if not exists proxy_bids_carrier_idx on proxy_bids(carrier_company_id);
create index if not exists proxy_bids_created_by_idx on proxy_bids(created_by);

-- upsert ofertă (intern; apelat doar din funcțiile de mai jos, cu rândul încărcării deja blocat)
create or replace function private._upsert_bid(p_load uuid, p_carrier uuid, p_price numeric, p_note text, p_source text) returns bids
language plpgsql security definer set search_path = public, private as $$
declare b bids;
begin
  perform set_config('bursa.bid_source', p_source, true);
  update bids set price_eur = p_price, note = coalesce(p_note, note), status = 'activa', counter_price_eur = null, updated_at = clock_timestamp()
   where load_id = p_load and carrier_company_id = p_carrier and status in ('activa','contraoferta') returning * into b;
  if not found then
    insert into bids(load_id, carrier_company_id, created_by, price_eur, note) values (p_load, p_carrier, auth.uid(), p_price, p_note) returning * into b;
  end if;
  perform set_config('bursa.bid_source', 'manual', true);
  return b;
end $$;

-- rezolvă licitarea automată: fiecare proxy coboară doar cât e nevoie (pas minim), niciodată sub limita lui
create or replace function private._resolve_proxies(p_load uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare l loads; best numeric; best_carrier uuid; p proxy_bids; floor_ numeric; target numeric; i int := 0;
begin
  select * into l from loads where id = p_load;
  if l.auction_visibility <> 'public' then return; end if;
  loop
    i := i + 1; exit when i > 40;
    select b.price_eur, b.carrier_company_id into best, best_carrier from bids b
     where b.load_id = p_load and b.status in ('activa','contraoferta') order by b.price_eur, b.created_at limit 1;
    if best is null then exit; end if;
    select * into p from proxy_bids x where x.load_id = p_load and x.active and x.carrier_company_id <> best_carrier
       and x.min_price_eur <= best - l.min_decrement_eur order by x.min_price_eur, x.created_at limit 1;
    if not found then exit; end if;
    select least(best, coalesce(min(x.min_price_eur), best)) into floor_ from proxy_bids x
     where x.load_id = p_load and x.active and x.carrier_company_id <> p.carrier_company_id;
    target := greatest(p.min_price_eur, floor_ - l.min_decrement_eur);
    if target > best - l.min_decrement_eur then target := best - l.min_decrement_eur; end if;
    if target < p.min_price_eur then exit; end if;
    perform private._upsert_bid(p_load, p.carrier_company_id, round(target, 2), 'Licitare automată', 'proxy');
  end loop;
end $$;

-- prelungire anti-sniping: o ofertă în ultimul minut prelungește termenul cu 60 s (max. 60 de prelungiri)
create or replace function private._anti_snipe(l loads) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if l.bid_deadline - clock_timestamp() < interval '60 seconds' and l.extensions < 60 then
    update loads set bid_deadline = bid_deadline + interval '60 seconds', extensions = extensions + 1 where id = l.id;
  end if;
end $$;

create or replace function private._check_bid_allowed(l loads, me uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if l.id is null then raise exception 'Încărcarea nu există'; end if;
  if private.my_company_type() not in ('carrier','both') then raise exception 'Doar transportatorii pot licita'; end if;
  if l.shipper_company_id = me then raise exception 'Nu poți licita la propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('licitatie','licitatie_fix') or l.bid_deadline <= clock_timestamp() then raise exception 'Licitația este închisă'; end if;
end $$;

drop function if exists public.place_bid(uuid, numeric, text);
create or replace function public.place_bid(p_load_id uuid, p_price numeric, p_note text default null) returns bids
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); l loads; b bids; best_other numeric; mine bids;
begin
  perform private.rate_limit('bid', 20, interval '1 minute');
  perform private.assert_clean(p_note, 'notă', 500);
  select * into l from loads where id = p_load_id for update;
  perform private._check_bid_allowed(l, me);
  if p_price is null or p_price < 10 or p_price > 1000000 or p_price <> round(p_price, 2) then raise exception 'Preț invalid'; end if;
  select * into mine from bids where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta');
  if mine.id is not null and p_price >= mine.price_eur then raise exception 'Licitație inversă: noua ofertă trebuie să fie mai mică decât oferta ta actuală (%)', mine.price_eur; end if;
  if l.auction_visibility = 'public' then
    select min(price_eur) into best_other from bids where load_id = p_load_id and carrier_company_id <> me and status in ('activa','contraoferta');
    if best_other is not null and p_price > best_other - l.min_decrement_eur then
      raise exception 'Licitație inversă: oferta trebuie să fie cel mult % € (cea mai bună ofertă % € minus pasul de % €)', best_other - l.min_decrement_eur, best_other, l.min_decrement_eur;
    end if;
  end if;
  b := private._upsert_bid(p_load_id, me, p_price, p_note, 'manual');
  perform private._anti_snipe(l);
  perform private._resolve_proxies(p_load_id);
  select * into b from bids where id = b.id;
  return b;
end $$;

create or replace function public.set_proxy_bid(p_load_id uuid, p_min_price numeric) returns proxy_bids
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); l loads; p proxy_bids; best_other numeric; mine bids; start numeric;
begin
  perform private.rate_limit('proxy', 10, interval '1 minute');
  select * into l from loads where id = p_load_id for update;
  perform private._check_bid_allowed(l, me);
  if l.auction_visibility <> 'public' then raise exception 'Licitarea automată e disponibilă doar la licitațiile publice'; end if;
  if p_min_price is null or p_min_price < 10 or p_min_price > 1000000 then raise exception 'Limită minimă invalidă'; end if;
  insert into proxy_bids(load_id, carrier_company_id, min_price_eur, active, created_by) values (p_load_id, me, round(p_min_price, 2), true, auth.uid())
    on conflict (load_id, carrier_company_id) do update set min_price_eur = excluded.min_price_eur, active = true, updated_at = clock_timestamp()
    returning * into p;
  select * into mine from bids where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta');
  select min(price_eur) into best_other from bids where load_id = p_load_id and carrier_company_id <> me and status in ('activa','contraoferta');
  if mine.id is null then
    start := case when best_other is not null then greatest(p.min_price_eur, best_other - l.min_decrement_eur)
                  else greatest(p.min_price_eur, coalesce(l.budget_eur, l.book_now_eur, p.min_price_eur)) end;
    if best_other is null or start <= best_other - l.min_decrement_eur then
      perform private._upsert_bid(p_load_id, me, start, 'Licitare automată', 'proxy');
      perform private._anti_snipe(l);
    end if;
  end if;
  perform private._resolve_proxies(p_load_id);
  return p;
end $$;

create or replace function public.cancel_proxy_bid(p_load_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  update proxy_bids set active = false, updated_at = clock_timestamp() where load_id = p_load_id and carrier_company_id = private.my_company_id();
end $$;

create or replace function public.withdraw_bid(p_bid_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); b bids;
begin
  update bids set status = 'retrasa', updated_at = clock_timestamp()
   where id = p_bid_id and carrier_company_id = me and status in ('activa','contraoferta') returning * into b;
  if not found then raise exception 'Oferta nu poate fi retrasă'; end if;
  update proxy_bids set active = false where load_id = b.load_id and carrier_company_id = me;
end $$;

-- atribuire atomică: rândul încărcării e blocat de apelant; bookings.load_id e UNIQUE → a doua atribuire eșuează oricum
drop function if exists private._award(loads, bids, numeric);
create or replace function private._award(p_load loads, p_bid bids, p_price numeric, p_by text) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare bk bookings;
begin
  if exists (select 1 from bookings where load_id = p_load.id) then raise exception 'Încărcarea a fost deja atribuită'; end if;
  update bids set status = 'acceptata', price_eur = p_price, updated_at = clock_timestamp() where id = p_bid.id;
  update bids set status = 'respinsa', updated_at = clock_timestamp() where load_id = p_load.id and id <> p_bid.id and status in ('activa','contraoferta');
  update proxy_bids set active = false where load_id = p_load.id;
  update loads set status = 'atribuit', carrier_company_id = p_bid.carrier_company_id, final_price_eur = p_price, awarded_by = p_by,
                   closed_at = clock_timestamp(), updated_at = clock_timestamp() where id = p_load.id;
  insert into bookings(load_id, bid_id, shipper_company_id, carrier_company_id, price_eur, distance_km)
    values (p_load.id, p_bid.id, p_load.shipper_company_id, p_bid.carrier_company_id, p_price, p_load.distance_km) returning * into bk;
  insert into load_status_events(load_id, status, by_company_id) values (p_load.id, 'atribuit', coalesce(private.my_company_id(), p_load.shipper_company_id));
  return bk;
end $$;
revoke all on function private._award(loads, bids, numeric, text) from public;

create or replace function public.accept_bid(p_bid_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); b bids; l loads;
begin
  select * into b from bids where id = p_bid_id;
  if not found then raise exception 'Oferta nu există'; end if;
  select * into l from loads where id = b.load_id for update;
  select * into b from bids where id = p_bid_id for update;
  if l.shipper_company_id is distinct from me then raise exception 'Doar expeditorul poate accepta'; end if;
  if l.status <> 'activ' then raise exception 'Încărcarea a fost deja atribuită'; end if;
  if b.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai e activă'; end if;
  return private._award(l, b, b.price_eur, 'manual');
end $$;

create or replace function public.accept_counter(p_bid_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); b bids; l loads;
begin
  select * into b from bids where id = p_bid_id;
  if not found then raise exception 'Nu există contraofertă de acceptat'; end if;
  select * into l from loads where id = b.load_id for update;
  select * into b from bids where id = p_bid_id for update;
  if b.carrier_company_id is distinct from me or b.status <> 'contraoferta' then raise exception 'Nu există contraofertă de acceptat'; end if;
  if l.status <> 'activ' then raise exception 'Încărcarea a fost deja atribuită'; end if;
  return private._award(l, b, b.counter_price_eur, 'counter');
end $$;

create or replace function public.counter_bid(p_bid_id uuid, p_price numeric) returns void
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); b bids; l loads;
begin
  select * into b from bids where id = p_bid_id;
  if not found then raise exception 'Oferta nu există'; end if;
  select * into l from loads where id = b.load_id for update;
  if l.shipper_company_id is distinct from me then raise exception 'Doar expeditorul poate face contraofertă'; end if;
  if l.status <> 'activ' or b.status not in ('activa','contraoferta') then raise exception 'Nu se mai poate face contraofertă'; end if;
  if p_price is null or p_price < 10 or p_price > 1000000 then raise exception 'Preț invalid'; end if;
  update bids set status = 'contraoferta', counter_price_eur = round(p_price, 2), updated_at = clock_timestamp() where id = p_bid_id;
end $$;

create or replace function public.decline_bid(p_bid_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare b bids; l loads; me uuid := private.assert_active_company();
begin
  select * into b from bids where id = p_bid_id;
  select * into l from loads where id = b.load_id for update;
  if b.carrier_company_id = me and b.status = 'contraoferta' then
    update bids set status = 'activa', counter_price_eur = null, updated_at = clock_timestamp() where id = p_bid_id;
  elsif l.shipper_company_id = me and b.status in ('activa','contraoferta') and l.status = 'activ' then
    update bids set status = 'respinsa', updated_at = clock_timestamp() where id = p_bid_id;
  else
    raise exception 'Operație nepermisă';
  end if;
end $$;

create or replace function public.book_now(p_load_id uuid) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); l loads; b bids;
begin
  perform private.rate_limit('book_now', 10, interval '1 minute');
  if private.my_company_type() not in ('carrier','both') then raise exception 'Doar transportatorii pot rezerva'; end if;
  select * into l from loads where id = p_load_id for update;
  if not found then raise exception 'Încărcarea nu există'; end if;
  if l.shipper_company_id = me then raise exception 'Nu poți rezerva propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('fix','licitatie_fix') or l.book_now_eur is null then raise exception 'Încărcarea nu mai poate fi rezervată'; end if;
  update bids set status = 'retrasa' where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta');
  insert into bids(load_id, carrier_company_id, created_by, price_eur, note, is_book_now)
    values (p_load_id, me, auth.uid(), l.book_now_eur, 'Rezervă acum', true) returning * into b;
  return private._award(l, b, l.book_now_eur, 'book_now');
end $$;

create or replace function public.set_load_status(p_load_id uuid, p_status load_status) returns void
language plpgsql security definer set search_path = public, private as $$
declare l loads; me uuid := private.assert_active_company(); party boolean;
begin
  select * into l from loads where id = p_load_id for update;
  party := me in (l.shipper_company_id, l.carrier_company_id);
  if p_status = 'in_tranzit' and l.status = 'atribuit' and party then
    update bookings set picked_up_at = clock_timestamp() where load_id = p_load_id;
  elsif p_status = 'livrat' and l.status = 'in_tranzit' and party then
    update bookings set delivered_at = clock_timestamp() where load_id = p_load_id;
    update companies set completed_count = completed_count + 1 where id in (l.shipper_company_id, l.carrier_company_id);
  elsif p_status = 'anulat' and l.status = 'activ' and me = l.shipper_company_id then
    update bids set status = 'respinsa' where load_id = p_load_id and status in ('activa','contraoferta');
    update proxy_bids set active = false where load_id = p_load_id;
  else
    raise exception 'Schimbarea de status nu este permisă';
  end if;
  update loads set status = p_status, updated_at = clock_timestamp(), closed_at = coalesce(closed_at, clock_timestamp()) where id = p_load_id;
  insert into load_status_events(load_id, status, by_company_id) values (p_load_id, p_status, me);
end $$;

-- atribuire automată la expirare (pg_cron, la fiecare minut): oferta cea mai mică, la egalitate cea mai veche
create or replace function private.close_expired_auctions() returns int
language plpgsql security definer set search_path = public, private as $$
declare l loads; b bids; n int := 0;
begin
  for l in select * from loads where status = 'activ' and auto_award and bid_mode in ('licitatie','licitatie_fix')
            and bid_deadline <= clock_timestamp() for update skip locked loop
    select * into b from bids where load_id = l.id and status in ('activa','contraoferta') order by price_eur, created_at limit 1 for update;
    if found then perform private._award(l, b, b.price_eur, 'auto'); n := n + 1; end if;
  end loop;
  return n;
end $$;

-- oferte: la licitațiile confidențiale, ceilalți transportatori nu văd ofertele concurenței
drop policy if exists bids_read on bids;
create policy bids_read on bids for select to authenticated using (
  carrier_company_id = (select private.my_company_id())
  or (select private.is_admin())
  or exists (select 1 from loads l where l.id = bids.load_id
              and (l.shipper_company_id = (select private.my_company_id()) or l.auction_visibility = 'public')));
alter table bid_events enable row level security;
drop policy if exists bid_events_read on bid_events;
create policy bid_events_read on bid_events for select to authenticated using (
  carrier_company_id = (select private.my_company_id())
  or (select private.is_admin())
  or exists (select 1 from loads l where l.id = bid_events.load_id
              and (l.shipper_company_id = (select private.my_company_id()) or l.auction_visibility = 'public')));
alter table proxy_bids enable row level security;
drop policy if exists proxy_own on proxy_bids;
create policy proxy_own on proxy_bids for select to authenticated using (carrier_company_id = (select private.my_company_id()));

-- publicarea: firme blocate nu pot publica
drop policy if exists loads_insert on loads;
create policy loads_insert on loads for insert to authenticated
  with check (shipper_company_id = (select private.my_company_id()) and created_by = (select auth.uid()) and status = 'activ'
              and carrier_company_id is null and awarded_by is null
              and (source = 'platforma' or (source = 'facebook' and bid_mode = 'contact')));

-- ---------- verificarea firmelor ----------
do $$ begin create type verification_kind as enum ('cui_anaf','vies','arr_license','cmr_insurance','iban_holder','representative_id');
exception when duplicate_object then null; end $$;
do $$ begin create type verification_status as enum ('pending','verified','failed','manual_review','rejected','unavailable');
exception when duplicate_object then null; end $$;

create table if not exists company_verifications (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  kind          verification_kind not null,
  status        verification_status not null,
  method        text not null check (method in ('automatic','manual')),
  source        text not null,                 -- ex. 'ANAF webservicesp v9', 'VIES REST (Comisia Europeană)', 'revizuire admin'
  checked_at    timestamptz,
  raw           jsonb,                         -- răspunsul brut al sursei oficiale
  submitted     jsonb not null default '{}',   -- ce a declarat firma (nr. licență, poliță, IBAN, reprezentant…)
  summary       jsonb not null default '{}',
  valid_until   date,
  limit_eur     numeric(14,2),
  requested_by  uuid references auth.users(id),
  reviewed_by   uuid references auth.users(id),
  review_note   text,
  created_at    timestamptz not null default clock_timestamp()
);
create index if not exists verif_company_idx on company_verifications(company_id, kind, created_at desc);
create index if not exists verif_status_idx on company_verifications(status) where status in ('manual_review','pending');
create index if not exists verif_requested_by_idx on company_verifications(requested_by);
create index if not exists verif_reviewed_by_idx on company_verifications(reviewed_by);

create table if not exists company_documents (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  verification_id  uuid references company_verifications(id) on delete set null,
  kind             verification_kind not null,
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) <= 200),
  mime             text,
  size_bytes       int check (size_bytes between 1 and 10485760),
  uploaded_by      uuid references auth.users(id),
  created_at       timestamptz not null default clock_timestamp()
);
create index if not exists docs_company_idx on company_documents(company_id);
create index if not exists docs_verif_idx on company_documents(verification_id);
create index if not exists docs_uploaded_by_idx on company_documents(uploaded_by);

alter table company_verifications enable row level security;
alter table company_documents enable row level security;
drop policy if exists verif_read on company_verifications;
create policy verif_read on company_verifications for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));
drop policy if exists docs_read on company_documents;
create policy docs_read on company_documents for select to authenticated
  using (company_id = (select private.my_company_id()) or (select private.is_admin()));
drop policy if exists docs_insert on company_documents;
create policy docs_insert on company_documents for insert to authenticated
  with check (company_id = (select private.my_company_id()) and uploaded_by = (select auth.uid())
              and storage_path like (company_id::text || '/%'));

-- recalculează insignele + scorul de risc din verificările efective (singura cale de a obține „verificat”)
create or replace function private.recompute_company(p_company uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare c companies; ok_cui boolean; ok_vies boolean; ok_lic boolean; ok_cmr boolean; ok_iban boolean; ok_rep boolean;
        cmr company_verifications; bad int; dup int; score int := 50; factors jsonb := '[]'; digits text; ph text;
begin
  select * into c from companies where id = p_company;
  if not found then return; end if;
  select exists(select 1 from company_verifications where company_id = p_company and kind = 'cui_anaf' and status = 'verified') into ok_cui;
  select exists(select 1 from company_verifications where company_id = p_company and kind = 'vies' and status = 'verified') into ok_vies;
  select exists(select 1 from company_verifications where company_id = p_company and kind = 'arr_license' and status = 'verified'
                and (valid_until is null or valid_until >= current_date)) into ok_lic;
  select * into cmr from company_verifications where company_id = p_company and kind = 'cmr_insurance' and status = 'verified'
                and valid_until >= current_date order by created_at desc limit 1;
  ok_cmr := cmr.id is not null;
  select exists(select 1 from company_verifications where company_id = p_company and kind = 'iban_holder' and status = 'verified') into ok_iban;
  select exists(select 1 from company_verifications where company_id = p_company and kind = 'representative_id' and status = 'verified') into ok_rep;
  select count(*) into bad from company_verifications where company_id = p_company and status in ('failed','rejected');

  digits := regexp_replace(coalesce(c.cui, ''), '\D', '', 'g');
  ph := right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 9);
  select count(*) into dup from companies o where o.id <> c.id and (
     (digits <> '' and regexp_replace(coalesce(o.cui,''), '\D', '', 'g') = digits)
     or (length(ph) = 9 and right(regexp_replace(coalesce(o.phone,''), '\D', '', 'g'), 9) = ph));

  if ok_cui  then score := score - 15; factors := factors || '["CUI confirmat la ANAF"]'; else factors := factors || '["CUI neverificat"]'; end if;
  if ok_vies then score := score - 5;  factors := factors || '["TVA intracomunitar valid (VIES)"]'; end if;
  if ok_lic  then score := score - 10; factors := factors || '["Licență transport verificată"]'; end if;
  if ok_cmr  then score := score - 10; factors := factors || '["Asigurare CMR verificată"]'; end if;
  if ok_iban then score := score - 5;  factors := factors || '["Titular IBAN verificat"]'; end if;
  if ok_rep  then score := score - 5;  factors := factors || '["Identitate reprezentant verificată"]'; end if;
  if bad > 0 then score := score + 20; factors := factors || jsonb_build_array(bad || ' verificări eșuate/respinse'); end if;
  if dup > 0 then score := score + 25; factors := factors || jsonb_build_array('Date identice cu alte ' || dup || ' firme (posibil cont duplicat)'); end if;
  if c.created_at > now() - interval '7 days' and not c.is_demo then score := score + 10; factors := factors || '["Cont nou (< 7 zile)"]'; end if;
  if c.blocked then score := 100; factors := factors || '["Firmă blocată"]'; end if;

  update companies set cui_verified = ok_cui, vies_verified = ok_vies, license_verified = ok_lic, cmr_verified = ok_cmr,
         iban_verified = ok_iban, representative_verified = ok_rep,
         cmr_insurance_eur = case when ok_cmr then cmr.limit_eur else cmr_insurance_eur end,
         cmr_insurance_valid_until = case when ok_cmr then cmr.valid_until else cmr_insurance_valid_until end,
         risk_score = greatest(0, least(100, score)), risk_factors = factors
   where id = p_company;
end $$;

create or replace function private.on_verification_change() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin perform private.recompute_company(new.company_id); return null; end $$;
drop trigger if exists verif_recompute on company_verifications;
create trigger verif_recompute after insert or update on company_verifications for each row execute function private.on_verification_change();

-- cerere de verificare manuală (licență ARR, CMR, IBAN, reprezentant): intră în coada de revizuire a adminului
create or replace function public.request_verification(p_kind verification_kind, p_data jsonb) returns company_verifications
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); v company_verifications; k text;
begin
  perform private.rate_limit('verification_request', 20, interval '1 day');
  if p_kind in ('cui_anaf','vies') then raise exception 'CUI și VIES se verifică automat (butonul „Verifică la ANAF / VIES”)'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Date lipsă'; end if;
  for k in select jsonb_object_keys(p_data) loop perform private.assert_clean(p_data->>k, k, 300); end loop;
  insert into company_verifications(company_id, kind, status, method, source, submitted, requested_by,
                                    valid_until, limit_eur)
    values (me, p_kind, 'manual_review', 'manual', 'declarație firmă + document, în așteptarea revizuirii admin', p_data, auth.uid(),
            nullif(p_data->>'valid_until','')::date, nullif(p_data->>'limit_eur','')::numeric)
    returning * into v;
  return v;
end $$;

-- admin: aprobă / respinge o verificare manuală (rămâne în istoric cine, când și de ce)
create or replace function public.admin_review_verification(p_id uuid, p_approve boolean, p_note text, p_valid_until date default null, p_limit_eur numeric default null) returns company_verifications
language plpgsql security definer set search_path = public, private as $$
declare v company_verifications;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  update company_verifications set status = case when p_approve then 'verified' else 'rejected' end::verification_status,
         reviewed_by = auth.uid(), review_note = p_note, checked_at = clock_timestamp(),
         source = 'revizuire manuală admin (document încărcat)', valid_until = coalesce(p_valid_until, valid_until), limit_eur = coalesce(p_limit_eur, limit_eur)
   where id = p_id and method = 'manual' and status in ('manual_review','pending') returning * into v;
  if not found then raise exception 'Verificarea nu e în coada de revizuire'; end if;
  return v;
end $$;

create or replace function public.admin_block_company(p_company uuid, p_blocked boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  perform private.assert_clean(p_reason, 'motiv', 500);
  update companies set blocked = p_blocked, blocked_reason = case when p_blocked then p_reason else null end where id = p_company;
  if p_blocked then
    update bids set status = 'retrasa' where carrier_company_id = p_company and status in ('activa','contraoferta');
    update proxy_bids set active = false where carrier_company_id = p_company;
  end if;
  perform private.recompute_company(p_company);
end $$;

-- admin: grupuri de firme cu date identice (CUI / telefon) = posibile conturi duplicate
create or replace function public.admin_duplicate_groups() returns table(match_type text, match_value text, company_ids uuid[], names text[])
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return query
    select 'CUI'::text, d, array_agg(id), array_agg(name) from (select id, name, regexp_replace(coalesce(cui,''), '\D', '', 'g') d from companies) x
     where d <> '' group by d having count(*) > 1
    union all
    select 'telefon', d, array_agg(id), array_agg(name) from (select id, name, right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 9) d from companies) x
     where length(d) = 9 group by d having count(*) > 1;
end $$;

-- ---------- audit log (imuabil, citit doar de admin) ----------
create table if not exists audit_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default clock_timestamp(),
  actor     uuid,
  tbl       text not null,
  op        text not null,
  row_id    text,
  old_data  jsonb,
  new_data  jsonb
);
create index if not exists audit_at_idx on audit_log(at desc);
create index if not exists audit_row_idx on audit_log(tbl, row_id);
alter table audit_log enable row level security;
drop policy if exists audit_admin on audit_log;
create policy audit_admin on audit_log for select to authenticated using ((select private.is_admin()));
drop trigger if exists audit_immutable on audit_log;
create trigger audit_immutable before update or delete on audit_log for each row execute function private.forbid_change();

create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into audit_log(actor, tbl, op, row_id, old_data, new_data)
    values (auth.uid(), tg_table_name, tg_op, coalesce(n->>'id', o->>'id', n->>'load_id', o->>'load_id'), o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['companies','profiles','loads','bids','bookings','company_verifications','company_documents','proxy_bids','ratings'] loop
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function private.audit()', t);
  end loop;
end $$;

-- register_company: limită de ritm + validare
create or replace function public.register_company(p_name text, p_type company_type, p_cui text, p_city text, p_phone text, p_contact text)
returns companies language plpgsql security definer set search_path = public, private as $$
declare c companies;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat'; end if;
  perform private.rate_limit('register_company', 3, interval '1 day');
  if private.my_company_id() is not null then raise exception 'Contul are deja o firmă'; end if;
  if char_length(coalesce(trim(p_name), '')) < 2 then raise exception 'Denumirea firmei este obligatorie'; end if;
  insert into companies(name, type, cui, city, phone, contact_name, vat_country)
    values (trim(p_name), p_type, nullif(upper(replace(trim(coalesce(p_cui,'')), ' ', '')), ''), nullif(trim(p_city), ''), trim(p_phone), nullif(trim(p_contact), ''),
            case when upper(coalesce(p_cui,'')) ~ '^[A-Z]{2}' and upper(left(p_cui, 2)) <> 'RO' then upper(left(p_cui, 2)) else 'RO' end)
    returning * into c;
  update profiles set company_id = c.id where id = auth.uid();
  perform private.recompute_company(c.id);
  select * into c from companies where id = c.id;
  return c;
end $$;

-- ---------- Realtime: notificări „ceva s-a schimbat” (doar id-uri; datele se citesc prin RLS) ----------
create or replace function private.notify_change() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare r jsonb; lid uuid;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  lid := (case when tg_table_name = 'loads' then r->>'id' else r->>'load_id' end)::uuid;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send(jsonb_build_object('load_id', lid, 'table', tg_table_name, 'op', tg_op), 'change', 'load:' || lid, false);
    perform realtime.send(jsonb_build_object('load_id', lid, 'table', tg_table_name, 'op', tg_op), 'change', 'loads', false);
  end if;
  return null;
exception when others then return null;   -- notificarea nu are voie să blocheze tranzacția
end $$;
drop trigger if exists notify_change on loads;
create trigger notify_change after insert or update or delete on loads for each row execute function private.notify_change();
drop trigger if exists notify_change on bids;
create trigger notify_change after insert or update or delete on bids for each row execute function private.notify_change();
drop trigger if exists notify_change on messages;
create trigger notify_change after insert on messages for each row execute function private.notify_change();

-- ---------- view public al firmelor (cu flag-urile noi) ----------
drop view if exists companies_public;
create view companies_public with (security_invoker = true) as
select c.id, c.name, c.official_name, c.type, c.city, c.country, c.vat_country, c.cui, c.cui_verified, c.vies_verified,
       c.transport_license, c.license_verified, c.cmr_insurance_eur, c.cmr_insurance_valid_until, c.cmr_verified,
       c.iban_verified, c.representative_verified, c.fleet_size, c.days_to_pay_avg, c.on_time_pct, c.credit_score,
       c.completed_count as completed, c.member_since, c.is_demo, c.blocked, c.risk_score, c.created_at,
       (select round(avg(r.stars)::numeric, 1) from ratings r where r.company_id = c.id) as rating_avg,
       (select count(*) from ratings r where r.company_id = c.id) as rating_count
from companies c;

-- ---------- permisiuni ----------
revoke all on bid_events, proxy_bids, company_verifications, company_documents, audit_log, companies_public from anon, authenticated;
grant select (id, name, official_name, type, cui, cui_verified, vies_verified, transport_license, license_verified, cmr_insurance_eur, cmr_insurance_valid_until,
  cmr_verified, iban_verified, representative_verified, fleet_size, city, country, vat_country, days_to_pay_avg, on_time_pct, credit_score,
  completed_count, member_since, is_demo, blocked, risk_score, created_at) on companies to anon, authenticated;
grant select (auction_visibility, auto_award, min_decrement_eur, extensions, awarded_by, closed_at) on loads to anon, authenticated;
grant update (auction_visibility, auto_award, min_decrement_eur) on loads to authenticated;
grant select on companies_public to anon, authenticated;
grant select on bid_events, proxy_bids, company_verifications, company_documents, audit_log to authenticated;
grant insert (company_id, verification_id, kind, storage_path, file_name, mime, size_bytes, uploaded_by) on company_documents to authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_company_id(), private.my_company_type(), private.is_admin() to authenticated;
grant execute on function public.server_now() to anon, authenticated;
grant execute on function public.load_contact(uuid) to anon, authenticated;
grant execute on function public.register_company(text, company_type, text, text, text, text), public.place_bid(uuid, numeric, text),
  public.set_proxy_bid(uuid, numeric), public.cancel_proxy_bid(uuid), public.withdraw_bid(uuid), public.counter_bid(uuid, numeric),
  public.decline_bid(uuid), public.accept_bid(uuid), public.accept_counter(uuid), public.book_now(uuid), public.set_load_status(uuid, load_status),
  public.my_deal_contacts(), public.request_verification(verification_kind, jsonb), public.admin_review_verification(uuid, boolean, text, date, numeric),
  public.admin_block_company(uuid, boolean, text), public.admin_duplicate_groups() to authenticated;

-- ---------- Storage: documente de verificare (privat, per firmă) ----------
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
      values ('company-docs', 'company-docs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
      on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists company_docs_insert on storage.objects';
    execute $p$create policy company_docs_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'company-docs' and (storage.foldername(name))[1] = (select private.my_company_id())::text)$p$;
    execute 'drop policy if exists company_docs_read on storage.objects';
    execute $p$create policy company_docs_read on storage.objects for select to authenticated
      using (bucket_id = 'company-docs' and ((storage.foldername(name))[1] = (select private.my_company_id())::text or (select private.is_admin())))$p$;
  end if;
end $$;

-- ---------- joburi programate ----------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('bursa-close-auctions','bursa-rate-cleanup');
    perform cron.schedule('bursa-close-auctions', '* * * * *', 'select private.close_expired_auctions()');
    perform cron.schedule('bursa-rate-cleanup', '30 3 * * *', $c$delete from private.rate_events where at < now() - interval '2 days'$c$);
  end if;
end $$;

-- recalculează toate firmele existente (insigne doar din verificări reale)
select private.recompute_company(id) from companies;
