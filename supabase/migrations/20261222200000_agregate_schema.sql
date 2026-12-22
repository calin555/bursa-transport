-- =====================================================================
-- CargoBursa Agregate (1/2): tabele, date de referință, reguli de acces, fișiere
-- Modul separat, la /agregate. Nu modifică niciun tabel, funcție sau politică existentă.
-- Acces: tabelele agg_* NU sunt accesibile direct (fără drepturi pentru anon / authenticated);
-- toate citirile și scrierile trec prin funcțiile RPC agg_* din migrația următoare, care decid ce vede fiecare.
-- Politicile RLS de mai jos sunt a doua barieră (doar administratorii), dacă cineva acordă din greșeală drepturi pe tabele.
-- =====================================================================

-- ---------- date de referință și configurare ----------
create table public.agg_counties (code text primary key check (code ~ '^[A-Z]{1,2}$'), name text not null, lat double precision not null, lng double precision not null);
create table public.agg_categories (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,60}$'), name text not null check (char_length(name) between 2 and 80),
  description text, sort int not null default 100, active boolean not null default true
);
create table public.agg_granulations (
  id bigint generated always as identity primary key, category text references public.agg_categories(slug) on delete cascade,  -- null = pentru orice material
  label text not null check (char_length(label) between 1 and 40), sort int not null default 100, active boolean not null default true
);
create unique index agg_gran_uq on public.agg_granulations(coalesce(category, ''), label);
create table public.agg_config (
  id boolean primary key default true check (id),
  commission_mode text not null default 'procent' check (commission_mode in ('procent','fix','abonament')),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 30),
  commission_fixed_ron numeric(10,2) not null default 0 check (commission_fixed_ron between 0 and 10000),
  subscription_ron numeric(10,2) not null default 0 check (subscription_ron between 0 and 100000),
  vat_rate numeric(4,2) not null default 21 check (vat_rate between 0 and 40),
  require_verified boolean not null default false,     -- true: doar furnizorii / transportatorii verificați pot oferta
  updated_at timestamptz not null default now()
);
create table public.agg_payment_methods (
  code text primary key, name text not null, enabled boolean not null default false,
  needs_processor boolean not null default false,      -- true: nu poate fi activată până nu există un procesator autorizat integrat
  only_companies boolean not null default false,
  max_pf_ron numeric(12,2), max_pj_ron numeric(12,2), sort int not null default 100, note text
);

-- ---------- participanți ----------
create table public.agg_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_client_pf boolean not null default false, is_client_pj boolean not null default false,
  contact_name text, phone text check (phone is null or phone ~ '^[+0-9 ()./-]{6,25}$'),
  company_name text, cui text,                         -- date de facturare pentru clientul persoană juridică
  notify_radius_km int not null default 50 check (notify_radius_km between 1 and 500),
  notify jsonb not null default '{}',                  -- { tip: false } = oprit
  notify_email boolean not null default true,
  suspended boolean not null default false, suspended_reason text,
  terms_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table public.agg_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  is_supplier boolean not null default false, supplier_kinds text[] not null default '{}' check (supplier_kinds <@ array['balastiera','cariera','depozit']),
  own_transport boolean not null default false, is_transporter boolean not null default false,
  name text not null check (char_length(name) between 2 and 160), cui text, reg_com text,
  county text not null references public.agg_counties(code), locality text not null check (char_length(locality) between 2 and 80),
  address text, lat double precision not null check (lat between 43.5 and 48.4), lng double precision not null check (lng between 20.1 and 29.9),
  radius_km int not null default 50 check (radius_km between 1 and 500),
  schedule text, description text, phone text not null check (phone ~ '^[+0-9 ()./-]{6,25}$'), contact_name text,
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  supplier_verified boolean not null default false, transporter_verified boolean not null default false,
  verified_at timestamptz, verification_note text, subscription_until date,
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (is_supplier or is_transporter or not active)
);
create unique index agg_providers_cui_uq on public.agg_providers(cui) where cui is not null;
create index agg_providers_company_idx on public.agg_providers(company_id);
create index agg_providers_county_idx on public.agg_providers(county);
create table public.agg_products (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.agg_providers(id) on delete cascade,
  category text not null references public.agg_categories(slug), granulation text, price_ron numeric(10,2) check (price_ron > 0 and price_ron < 100000),
  unit text not null default 't' check (unit in ('t','m3')), vat_included boolean not null default true,
  stock text not null default 'in_stoc' check (stock in ('in_stoc','limitat','la_comanda','epuizat')), stock_qty numeric(12,2) check (stock_qty >= 0),
  updated_at timestamptz not null default now()
);
create index agg_products_provider_idx on public.agg_products(provider_id);
create index agg_products_category_idx on public.agg_products(category);
create table public.agg_vehicles (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.agg_providers(id) on delete cascade,
  kind text not null check (kind in ('basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt')), label text,
  payload_t numeric(5,2) not null check (payload_t > 0 and payload_t <= 60), volume_m3 numeric(5,1) check (volume_m3 > 0 and volume_m3 <= 80),
  county text not null references public.agg_counties(code), locality text not null, available boolean not null default true,
  rate_ron numeric(10,2) check (rate_ron > 0), rate_basis text not null default 'cursa' check (rate_basis in ('cursa','km','tona','ora')),
  updated_at timestamptz not null default now()
);
create index agg_vehicles_provider_idx on public.agg_vehicles(provider_id);

-- ---------- cereri (partea publicabilă) + datele private ale clientului, separat ----------
create table public.agg_requests (
  id uuid primary key default gen_random_uuid(), client_id uuid references auth.users(id) on delete set null,
  client_kind text not null check (client_kind in ('pf','pj')),
  mode text not null check (mode in ('material_transport','material','transport')),
  category text not null references public.agg_categories(slug), granulation text,
  qty numeric(10,2) not null check (qty > 0 and qty <= 100000), unit text not null check (unit in ('t','m3','curse')),
  county text not null references public.agg_counties(code), locality text not null,
  lat_approx double precision not null, lng_approx double precision not null,      -- rotunjite la ~1 km
  pickup_county text references public.agg_counties(code), pickup_locality text,   -- doar pentru „doar transport”
  delivery_date date not null, urgent boolean not null default false,
  truck_access text not null check (truck_access in ('mare','mic')), unload_conditions text, notes text,
  status text not null default 'publicata' check (status in ('publicata','oferte_primite','acceptata','anulata')),
  expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index agg_requests_open_idx on public.agg_requests(status, expires_at);
create index agg_requests_client_idx on public.agg_requests(client_id);
create table public.agg_request_private (
  request_id uuid primary key references public.agg_requests(id) on delete cascade,
  address text not null, lat double precision not null, lng double precision not null, pickup_address text,
  contact_name text not null, phone text not null, photos text[] not null default '{}'
);

-- ---------- oferte ----------
create table public.agg_offers (
  id uuid primary key default gen_random_uuid(), request_id uuid not null references public.agg_requests(id) on delete cascade,
  provider_id uuid not null references public.agg_providers(id) on delete cascade,
  material_unit_ron numeric(10,2) check (material_unit_ron > 0), price_unit text check (price_unit in ('t','m3')), qty numeric(10,2) check (qty > 0),
  material_ron numeric(12,2) not null default 0,
  transport_basis text check (transport_basis in ('cursa','km','tona','ora')), transport_rate_ron numeric(10,2) check (transport_rate_ron >= 0),
  transport_units numeric(10,2) check (transport_units > 0), transport_ron numeric(12,2) not null default 0,
  vat_mode text not null check (vat_mode in ('inclus','exclus','neplatitor')), vat_rate numeric(4,2) not null default 0,
  total_ron numeric(12,2) not null check (total_ron > 0),          -- total de plată, cu TVA
  trips int check (trips between 1 and 5000), qty_available numeric(12,2), delivery_date date not null, valid_until date not null,
  origin text, docs text[] not null default '{}', notes text,
  recalc_mode text not null default 'real' check (recalc_mode in ('real','fix')),  -- real: se plătește cantitatea cântărită; fix: prețul nu se schimbă
  tolerance_pct numeric(4,1) not null default 10 check (tolerance_pct between 0 and 30),
  distance_km int, revision int not null default 1,
  status text not null default 'activa' check (status in ('activa','acceptata','neacceptata','respinsa','retrasa')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index agg_offers_one_uq on public.agg_offers(request_id, provider_id);
create index agg_offers_provider_idx on public.agg_offers(provider_id);
create table public.agg_offer_history (
  id bigint generated always as identity primary key, offer_id uuid not null references public.agg_offers(id) on delete cascade,
  revision int not null, data jsonb not null, at timestamptz not null default now()
);
create index agg_offer_history_idx on public.agg_offer_history(offer_id);

-- ---------- mesagerie: o conversație = cerere + ofertant ----------
create table public.agg_threads (
  request_id uuid not null references public.agg_requests(id) on delete cascade, provider_id uuid not null references public.agg_providers(id) on delete cascade,
  client_read_at timestamptz not null default now(), provider_read_at timestamptz not null default now(), last_at timestamptz not null default now(),
  primary key (request_id, provider_id)
);
create index agg_threads_provider_idx on public.agg_threads(provider_id);
create table public.agg_messages (
  id bigint generated always as identity primary key, request_id uuid not null, provider_id uuid not null,
  from_client boolean not null, body text not null check (char_length(body) between 1 and 1500), at timestamptz not null default now(),
  foreign key (request_id, provider_id) references public.agg_threads(request_id, provider_id) on delete cascade
);
create index agg_messages_thread_idx on public.agg_messages(request_id, provider_id, id);

-- ---------- comenzi ----------
create table public.agg_orders (
  id uuid primary key default gen_random_uuid(), number bigint generated always as identity unique,
  request_id uuid not null references public.agg_requests(id), offer_id uuid not null references public.agg_offers(id),
  client_id uuid references auth.users(id) on delete set null, provider_id uuid not null references public.agg_providers(id),
  status text not null default 'oferta_acceptata' check (status in ('oferta_acceptata','confirmata','incarcare','in_transport','livrat','finalizat','anulat','in_disputa')),
  status_before text, terms jsonb not null,                       -- condițiile acceptate de client (copie imuabilă a ofertei)
  qty_est numeric(10,2), qty_unit text, qty_delivered numeric(10,2), qty_over boolean not null default false, qty_over_ok boolean not null default false,
  total_est_ron numeric(12,2) not null, total_final_ron numeric(12,2),
  payment_method text not null references public.agg_payment_methods(code),
  commission_mode text not null, commission_value numeric(10,2) not null, commission_ron numeric(12,2) not null default 0,
  delivered_by text check (delivered_by in ('pin','client','admin')), delivered_at timestamptz, finalized_at timestamptz,
  dispute_reason text, cancel_reason text, cancelled_by text, created_at timestamptz not null default now()
);
create unique index agg_orders_request_uq on public.agg_orders(request_id) where status <> 'anulat';
create index agg_orders_client_idx on public.agg_orders(client_id);
create index agg_orders_provider_idx on public.agg_orders(provider_id);
create index agg_orders_offer_idx on public.agg_orders(offer_id);
create table public.agg_order_pins (order_id uuid primary key references public.agg_orders(id) on delete cascade, pin text not null, tries int not null default 0);
create table public.agg_order_events (
  id bigint generated always as identity primary key, order_id uuid not null references public.agg_orders(id) on delete cascade,
  event text not null, by_role text not null, note text, at timestamptz not null default now()
);
create index agg_order_events_idx on public.agg_order_events(order_id);
create table public.agg_order_files (
  id bigint generated always as identity primary key, order_id uuid not null references public.agg_orders(id) on delete cascade,
  kind text not null check (kind in ('bon_cantar','aviz','factura','foto_livrare')), path text not null unique, name text not null, by_role text not null, at timestamptz not null default now()
);
create index agg_order_files_idx on public.agg_order_files(order_id);

-- ---------- plăți: plata e directă între părți; platforma doar ține evidența ----------
-- processor / processor_ref + agg_payment_splits sunt pregătite pentru un procesator autorizat de tip marketplace.
-- CargoBursa NU reține fonduri și NU există sold / portofel.
create table public.agg_payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.agg_orders(id) on delete cascade,
  method text not null references public.agg_payment_methods(code), amount_ron numeric(12,2) not null,
  status text not null default 'in_asteptare' check (status in ('in_asteptare','incasata','esuata','rambursata','anulata')),
  processor text, processor_ref text, paid_at timestamptz, created_at timestamptz not null default now()
);
create unique index agg_payments_order_uq on public.agg_payments(order_id) where status in ('in_asteptare','incasata');
create table public.agg_payment_splits (
  id bigint generated always as identity primary key, payment_id uuid not null references public.agg_payments(id) on delete cascade,
  beneficiary text not null check (beneficiary in ('furnizor','platforma')), provider_id uuid references public.agg_providers(id), amount_ron numeric(12,2) not null, processor_ref text
);
create index agg_splits_payment_idx on public.agg_payment_splits(payment_id);

-- ---------- recenzii, notificări, semnale, fișiere de șters ----------
create table public.agg_reviews (
  id uuid primary key default gen_random_uuid(), order_id uuid not null unique references public.agg_orders(id) on delete cascade,
  provider_id uuid not null references public.agg_providers(id) on delete cascade, client_id uuid references auth.users(id) on delete set null,
  rating int not null check (rating between 1 and 5), comment text, hidden boolean not null default false, at timestamptz not null default now()
);
create index agg_reviews_provider_idx on public.agg_reviews(provider_id);
create table public.agg_notifications (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null, title text not null, body text, link text, at timestamptz not null default now(), read_at timestamptz
);
create index agg_notifications_idx on public.agg_notifications(user_id, id desc);
create table public.agg_flags (
  id bigint generated always as identity primary key, kind text not null, provider_id uuid references public.agg_providers(id) on delete cascade,
  offer_id uuid references public.agg_offers(id) on delete cascade, details text, resolved boolean not null default false, at timestamptz not null default now()
);
create index agg_flags_provider_idx on public.agg_flags(provider_id);
create index agg_flags_offer_idx on public.agg_flags(offer_id);
create table public.agg_file_trash (path text primary key, bucket text not null, at timestamptz not null default now());

-- ---------- RLS: nimeni nu citește / scrie direct ----------
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'agg\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy agg_admin_only on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

-- ---------- date inițiale ----------
insert into public.agg_counties(code, name, lat, lng) values
  ('AB','Alba',46.07,23.58),
  ('AR','Arad',46.18,21.31),
  ('AG','Argeș',44.86,24.87),
  ('BC','Bacău',46.57,26.91),
  ('BH','Bihor',47.07,21.92),
  ('BN','Bistrița-Năsăud',47.13,24.50),
  ('BT','Botoșani',47.75,26.67),
  ('BV','Brașov',45.65,25.61),
  ('BR','Brăila',45.27,27.96),
  ('B','București',44.43,26.10),
  ('BZ','Buzău',45.15,26.82),
  ('CS','Caraș-Severin',45.30,21.89),
  ('CL','Călărași',44.20,27.33),
  ('CJ','Cluj',46.77,23.59),
  ('CT','Constanța',44.18,28.63),
  ('CV','Covasna',45.86,25.79),
  ('DB','Dâmbovița',44.93,25.46),
  ('DJ','Dolj',44.32,23.80),
  ('GL','Galați',45.44,28.05),
  ('GR','Giurgiu',43.90,25.97),
  ('GJ','Gorj',45.04,23.27),
  ('HR','Harghita',46.36,25.80),
  ('HD','Hunedoara',45.88,22.90),
  ('IL','Ialomița',44.56,27.37),
  ('IS','Iași',47.16,27.59),
  ('IF','Ilfov',44.56,25.95),
  ('MM','Maramureș',47.66,23.58),
  ('MH','Mehedinți',44.63,22.66),
  ('MS','Mureș',46.54,24.56),
  ('NT','Neamț',46.93,26.37),
  ('OT','Olt',44.43,24.37),
  ('PH','Prahova',44.94,26.02),
  ('SM','Satu Mare',47.79,22.89),
  ('SJ','Sălaj',47.19,23.06),
  ('SB','Sibiu',45.79,24.15),
  ('SV','Suceava',47.65,26.26),
  ('TR','Teleorman',43.97,25.33),
  ('TM','Timiș',45.75,21.23),
  ('TL','Tulcea',45.18,28.80),
  ('VS','Vaslui',46.64,27.73),
  ('VL','Vâlcea',45.10,24.37),
  ('VN','Vrancea',45.70,27.18);
insert into public.agg_categories(slug, name, sort) values
  ('nisip','Nisip',10),('balast','Balast',20),('pietris','Pietriș',30),('piatra-sparta','Piatră spartă',40),('refuz-de-ciur','Refuz de ciur',50),
  ('sorturi-de-agregate','Sorturi de agregate',60),('pamant-vegetal','Pământ vegetal',70),('pamant-de-umplutura','Pământ de umplutură',80),
  ('agregate-reciclate','Agregate reciclate',90),('alte-materiale','Alte materiale',100);
insert into public.agg_granulations(label, sort) values ('0–4 mm',10),('4–8 mm',20),('8–16 mm',30),('16–32 mm',40),('0–32 mm',50),('32–63 mm',60),('0–63 mm',70),('peste 63 mm',80);
insert into public.agg_granulations(category, label, sort) values ('pamant-vegetal','Cernut',10),('pamant-vegetal','Necernut',20);
insert into public.agg_config default values;
-- Plafoane pentru numerar: Legea 70/2015, valorile în vigoare la 22.12.2026 (persoană fizică 10.000 lei / zi, firmă 5.000 lei / zi). Se schimbă din administrare.
insert into public.agg_payment_methods(code, name, enabled, needs_processor, only_companies, max_pf_ron, max_pj_ron, sort, note) values
  ('numerar','Numerar la livrare',true,false,false,10000,5000,10,'În limitele Legii 70/2015'),
  ('transfer','Transfer bancar',true,false,false,null,null,20,'Direct în contul furnizorului'),
  ('card','Card online',false,true,false,null,null,30,'Disponibil după integrarea unui procesator autorizat'),
  ('termen','Factură cu plata la termen',true,false,true,null,null,40,'Doar pentru firme, cu acordul furnizorului');

-- ---------- fișiere: agg-public (fotografiile furnizorilor) și agg-files (private) ----------
-- calea începe mereu cu id-ul utilizatorului: <uid>/<nume>. Citirea fișierelor private se decide după înregistrările din tabele.
create or replace function private.agg_can_read_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or private.is_admin()
    or exists (select 1 from public.agg_order_files f join public.agg_orders o on o.id = f.order_id left join public.agg_providers p on p.id = o.provider_id
               where f.path = p_name and auth.uid() in (o.client_id, p.user_id))
    or exists (select 1 from public.agg_offers f join public.agg_requests r on r.id = f.request_id where p_name = any(f.docs) and r.client_id = auth.uid())
    or exists (select 1 from public.agg_request_private rp join public.agg_requests r on r.id = rp.request_id
               join public.agg_providers p on p.user_id = auth.uid() and p.active join public.agg_members m on m.user_id = p.user_id and not m.suspended
               where p_name = any(rp.photos) and ((r.status in ('publicata','oferte_primite') and r.expires_at > now())
                 or exists (select 1 from public.agg_orders o where o.request_id = r.id and o.provider_id = p.id)))
  )
$$;
revoke all on function private.agg_can_read_file(text) from public, anon;
grant execute on function private.agg_can_read_file(text) to authenticated;
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
      ('agg-public', 'agg-public', true, 5242880, array['image/jpeg','image/png','image/webp']),
      ('agg-files', 'agg-files', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;
    execute $p$create policy agg_files_insert on storage.objects for insert to authenticated
      with check (bucket_id in ('agg-public','agg-files') and split_part(name, '/', 1) = (select auth.uid())::text)$p$;
    execute $p$create policy agg_files_read on storage.objects for select to authenticated
      using (case when bucket_id = 'agg-files' then private.agg_can_read_file(name) when bucket_id = 'agg-public' then split_part(name, '/', 1) = (select auth.uid())::text or (select private.is_admin()) else false end)$p$;
    execute $p$create policy agg_files_delete on storage.objects for delete to authenticated
      using (bucket_id in ('agg-public','agg-files') and (select private.is_admin()))$p$;
  end if;
end $$;
