-- =====================================================================
-- CargoBursa Agregate (3): stații de betoane, stații de asfalt, utilaje și servicii
--  • secțiuni de catalog (agregate / beton / asfalt / utilaje), administrate dinamic
--  • stații cu locație, capacitate, rază și certificări proprii (o firmă poate avea mai multe)
--  • cereri și oferte pe componente: material, transport, pompare, manoperă, utilaje; clientul poate combina furnizori
--  • livrări programate în mai multe curse / zile, hartă, estimarea timpului de transport
-- Extinde doar obiecte agg_*; tabelele și funcțiile bursei de transport rămân neatinse.
-- =====================================================================

-- ---------- catalog ----------
alter table public.agg_categories add column section text not null default 'agregate' check (section in ('agregate','beton','asfalt','utilaje')),
  add column density numeric(4,2) check (density between 0.1 and 5),            -- t/mc, orientativă; pentru calculatoare
  add column time_critical boolean not null default false;                     -- materialul are timp limitat până la punerea în operă
alter table public.agg_granulations add column density numeric(4,2) check (density between 0.1 and 5);
alter table public.agg_config add column road_factor numeric(3,2) not null default 1.35 check (road_factor between 1 and 3),
  add column truck_speed_kmh int not null default 45 check (truck_speed_kmh between 10 and 90);
insert into public.agg_categories(slug, name, sort, section, density, time_critical, description) values
  ('beton','Beton preparat',200,'beton',2.4,true,'Beton de stație, pe clase de rezistență.'),('sapa','Șapă',210,'beton',2.1,true,'Șapă preparată, livrată la șantier.'),('mortar','Mortar',220,'beton',2.0,true,'Mortar de zidărie sau tencuială, preparat la stație.'),
  ('asfalt-la-cald','Asfalt la cald',300,'asfalt',2.35,true,'Mixturi pentru strat de uzură, legătură și bază.'),('asfalt-la-rece','Asfalt la rece',310,'asfalt',2.1,false,'Pentru plombări și reparații, inclusiv pe vreme rece.'),
  ('pompa-beton','Pompă de beton',400,'utilaje',null,false,'Pompare cu braț, la oră sau la metru cub.'),('finisor-asfalt','Finisor asfalt',410,'utilaje',null,false,'Așternerea mixturii, cu operator.'),
  ('compactor','Compactor',420,'utilaje',null,false,'Cilindru compactor pentru asfalt sau terasamente.'),('excavator','Excavator',430,'utilaje',null,false,'Săpături, încărcare și nivelare.')
on conflict (slug) do nothing;
insert into public.agg_granulations(category, label, sort) select 'beton', x, 10 * n::int from unnest(array['C8/10','C12/15','C16/20','C20/25','C25/30','C30/37','C35/45']) with ordinality t(x, n) on conflict do nothing;
insert into public.agg_granulations(category, label, sort, density) values ('asfalt-la-cald','BA 8',10,2.35),('asfalt-la-cald','BA 16',20,2.35),('asfalt-la-cald','BAD 22,4',30,2.35),('asfalt-la-cald','AB 31,5',40,2.35),('asfalt-la-cald','Mixtură asfaltică stabilizată',50,2.40),('asfalt-la-cald','Altă mixtură',90,null) on conflict do nothing;

-- ---------- furnizori: tipuri noi, servicii, stații ----------
alter table public.agg_providers add column services text[] not null default '{}' check (services <@ array['pompare','asfaltare','utilaje']), add column services_verified boolean not null default false;
alter table public.agg_providers drop constraint agg_providers_supplier_kinds_check, drop constraint agg_providers_check;
alter table public.agg_providers add constraint agg_providers_supplier_kinds_check check (supplier_kinds <@ array['balastiera','cariera','depozit','statie_betoane','statie_asfalt']),
  add constraint agg_providers_role_check check (is_supplier or is_transporter or services <> '{}' or not active);
create table public.agg_plants (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references public.agg_providers(id) on delete cascade,
  kind text not null check (kind in ('beton','asfalt')), name text not null check (char_length(name) between 2 and 120),
  county text not null references public.agg_counties(code), locality text not null, address text,
  lat double precision not null check (lat between 43.5 and 48.4), lng double precision not null check (lng between 20.1 and 29.9),
  capacity numeric(7,1) check (capacity > 0), radius_km int not null default 40 check (radius_km between 1 and 500), min_order numeric(8,1) check (min_order >= 0),
  mixers int check (mixers between 0 and 500), pumps int check (pumps between 0 and 200), own_transport boolean not null default false,
  max_minutes int check (max_minutes between 5 and 600),         -- timpul maxim de transport acceptat de stație
  schedule text, certificates text, docs text[] not null default '{}' check (cardinality(docs) <= 8), updated_at timestamptz not null default now()
);
create index agg_plants_provider_idx on public.agg_plants(provider_id);
alter table public.agg_vehicles drop constraint agg_vehicles_kind_check, drop constraint agg_vehicles_rate_basis_check, alter column payload_t drop not null, add column boom_m numeric(4,1) check (boom_m between 5 and 80);
alter table public.agg_vehicles add constraint agg_vehicles_kind_check check (kind in ('basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera','pompa','finisor','compactor','excavator')),
  add constraint agg_vehicles_rate_basis_check check (rate_basis in ('cursa','km','tona','mc','ora','zi'));

-- ---------- cereri, oferte și comenzi pe componente ----------
alter table public.agg_requests drop constraint agg_requests_mode_check, drop constraint agg_requests_unit_check,
  add column needs text[] not null default '{}', add column specs jsonb not null default '{}', add column slots jsonb not null default '[]', add column time_from time, add column time_to time, add column radius_km int check (radius_km between 1 and 500);
alter table public.agg_requests add constraint agg_requests_mode_check check (mode in ('material_transport','material','transport','executie','utilaje')), add constraint agg_requests_unit_check check (unit in ('t','m3','curse','ore','zile'));
alter table public.agg_offers drop constraint agg_offers_transport_basis_check, add column covers text[] not null default '{}',
  add column pump_ron numeric(12,2) not null default 0 check (pump_ron >= 0), add column standby_ron numeric(12,2) not null default 0 check (standby_ron >= 0),
  add column standby_free_min int check (standby_free_min between 0 and 1440), add column standby_rate_ron numeric(10,2) check (standby_rate_ron >= 0),   -- staționarea peste timpul gratuit, afișată separat
  add column labor_ron numeric(12,2) not null default 0 check (labor_ron >= 0), add column equipment_ron numeric(12,2) not null default 0 check (equipment_ron >= 0),
  add column travel_min int check (travel_min between 1 and 1440), add column feasible boolean not null default false, add column tech_notes text;
alter table public.agg_offers add constraint agg_offers_transport_basis_check check (transport_basis in ('cursa','km','tona','mc','ora'));
alter table public.agg_orders drop constraint agg_orders_status_check, add column covers text[] not null default '{}', add column flow text not null default 'livrare' check (flow in ('livrare','ridicare','lucrare'));
alter table public.agg_orders add constraint agg_orders_status_check check (status in ('oferta_acceptata','confirmata','incarcare','in_transport','in_executie','livrat','finalizat','anulat','in_disputa'));
update public.agg_requests set needs = case mode when 'material' then array['material'] when 'transport' then array['transport'] else array['material','transport'] end;
update public.agg_offers o set covers = r.needs from public.agg_requests r where r.id = o.request_id;
update public.agg_orders o set covers = r.needs, flow = case when r.mode = 'material' then 'ridicare' else 'livrare' end from public.agg_requests r where r.id = o.request_id;
-- o cerere poate avea mai multe comenzi (furnizori diferiți pentru componente diferite), dar o ofertă o singură comandă
drop index public.agg_orders_request_uq;
create index agg_orders_request_idx on public.agg_orders(request_id);
create unique index agg_orders_offer_uq on public.agg_orders(offer_id) where status <> 'anulat';
create table public.agg_deliveries (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.agg_orders(id) on delete cascade,
  day date not null, time_from time, time_to time, qty numeric(10,2) check (qty > 0), qty_delivered numeric(10,2) check (qty_delivered >= 0), vehicle text, seq bigint generated always as identity,
  status text not null default 'planificata' check (status in ('planificata','plecata','livrata')), updated_at timestamptz not null default now()
);
create index agg_deliveries_order_idx on public.agg_deliveries(order_id, day);
do $$ declare t text; begin
  foreach t in array array['agg_plants','agg_deliveries'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy agg_admin_only on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

-- ---------- reguli: cine ce poate acoperi ----------
create or replace function private.agg_sells(kinds text[], p_section text) returns boolean language sql immutable set search_path = '' as $$
  select case p_section when 'agregate' then kinds && array['balastiera','cariera','depozit'] when 'beton' then 'statie_betoane' = any(kinds) when 'asfalt' then 'statie_asfalt' = any(kinds) else false end
$$;
create or replace function private.agg_open_needs(p_request uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(n order by i), '{}') from public.agg_requests r, unnest(r.needs) with ordinality u(n, i)
  where r.id = p_request and not exists (select 1 from public.agg_orders o where o.request_id = r.id and o.status <> 'anulat' and n = any(o.covers))
$$;
create or replace function private.agg_caps(v public.agg_providers, p_section text, p_mode text) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(n), '{}') from unnest(array['material','transport','pompare','manopera','utilaje']) n where v.id is not null and case n
    when 'material' then private.agg_sells(v.supplier_kinds, p_section) or (p_section = 'agregate' and p_mode = 'material_transport' and v.is_transporter) or (p_section = 'asfalt' and 'asfaltare' = any(v.services))
    -- betonul se transportă doar cu autobetoniera: firma are nevoie de una înscrisă
    when 'transport' then (v.is_transporter or v.own_transport) and (p_section <> 'beton' or exists (select 1 from public.agg_vehicles h where h.provider_id = v.id and h.kind = 'autobetoniera')) or (p_mode <> 'transport' and private.agg_sells(v.supplier_kinds, p_section)) or (p_section = 'asfalt' and 'asfaltare' = any(v.services))
    when 'pompare' then 'pompare' = any(v.services) or (p_section = 'beton' and 'statie_betoane' = any(v.supplier_kinds))
    when 'manopera' then 'asfaltare' = any(v.services)
    else v.services && array['utilaje','asfaltare'] end
$$;
create or replace function private.agg_can_bid(v public.agg_providers, r public.agg_requests) returns boolean language sql stable security definer set search_path = '' as $$
  select private.agg_caps(v, (select section from public.agg_categories where slug = r.category), r.mode) && private.agg_open_needs(r.id)
$$;
-- distanța până la cel mai apropiat punct relevant al firmei (stația potrivită, altfel sediul); secțiune null = orice punct
create or replace function private.agg_near_km(v public.agg_providers, p_section text, la double precision, ln double precision) returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select min(private.agg_km(s.lat, s.lng, la, ln)) from public.agg_plants s where s.provider_id = v.id and p_section in ('beton','asfalt') and s.kind = p_section and private.agg_sells(v.supplier_kinds, p_section)),
    least(private.agg_km(v.lat, v.lng, la, ln), case when p_section is null then (select min(private.agg_km(s.lat, s.lng, la, ln)) from public.agg_plants s where s.provider_id = v.id) end))
$$;
create or replace function private.agg_reaches(v public.agg_providers, p_section text, la double precision, ln double precision) returns boolean language sql stable security definer set search_path = '' as $$
  select private.agg_km(v.lat, v.lng, la, ln) <= v.radius_km or exists (select 1 from public.agg_plants s where s.provider_id = v.id and (p_section is null or s.kind = p_section) and private.agg_km(s.lat, s.lng, la, ln) <= s.radius_km)
$$;
create or replace function private.agg_has_kind(v public.agg_providers, k text) returns boolean language sql stable security definer set search_path = '' as $$
  select case k when 'transportator' then v.is_transporter or v.own_transport when 'asfaltare' then 'asfaltare' = any(v.services) when 'utilaje' then 'utilaje' = any(v.services)
    when 'pompa' then 'pompare' = any(v.services) or exists (select 1 from public.agg_vehicles h where h.provider_id = v.id and h.kind = 'pompa' and h.available) or exists (select 1 from public.agg_plants s where s.provider_id = v.id and s.pumps > 0)
    when 'autobetoniera' then exists (select 1 from public.agg_vehicles h where h.provider_id = v.id and h.kind = 'autobetoniera') or exists (select 1 from public.agg_plants s where s.provider_id = v.id and s.mixers > 0)
    else k = any(v.supplier_kinds) end
$$;
-- estimare: linie dreaptă × factor de drum, la viteza medie din configurare
create or replace function private.agg_minutes(km int) returns int language sql stable security definer set search_path = '' as $$
  select greatest(5, ceil(km * c.road_factor / c.truck_speed_kmh * 60)::int) from public.agg_config c where km is not null
$$;
create or replace function private.agg_flow(p_mode text, covers text[]) returns text language sql immutable set search_path = '' as $$
  select case when p_mode in ('executie','utilaje') and covers && array['manopera','utilaje','pompare'] or not covers && array['material','transport'] then 'lucrare' when 'transport' = any(covers) then 'livrare' else 'ridicare' end
$$;
drop function private.agg_eligible(public.agg_providers, text) cascade;

-- ---------- funcții existente, extinse ----------
create or replace function private.agg_can_read_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or private.is_admin()
    or exists (select 1 from public.agg_plants s where p_name = any(s.docs))      -- certificările stațiilor: orice utilizator autentificat
    or exists (select 1 from public.agg_order_files f join public.agg_orders o on o.id = f.order_id left join public.agg_providers p on p.id = o.provider_id
               where f.path = p_name and auth.uid() in (o.client_id, p.user_id))
    or exists (select 1 from public.agg_offers f join public.agg_requests r on r.id = f.request_id where p_name = any(f.docs) and r.client_id = auth.uid())
    or exists (select 1 from public.agg_request_private rp join public.agg_requests r on r.id = rp.request_id
               join public.agg_providers p on p.user_id = auth.uid() and p.active join public.agg_members m on m.user_id = p.user_id and not m.suspended
               where p_name = any(rp.photos) and ((r.status in ('publicata','oferte_primite') and r.expires_at > now())
                 or exists (select 1 from public.agg_orders o where o.request_id = r.id and o.provider_id = p.id)))
  )
$$;

create or replace function private.agg_provider_card(p public.agg_providers) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'county', p.county, 'locality', p.locality, 'is_supplier', p.is_supplier, 'supplier_kinds', p.supplier_kinds,
    'own_transport', p.own_transport, 'services', p.services, 'plants', (select count(*) from public.agg_plants s where s.provider_id = p.id), 'is_transporter', p.is_transporter, 'radius_km', p.radius_km,
    'verified', (p.supplier_verified or not p.is_supplier) and (p.transporter_verified or not p.is_transporter) and (p.services_verified or p.services = '{}'), 'services_verified', p.services_verified, 'supplier_verified', p.supplier_verified, 'transporter_verified', p.transporter_verified,
    'photo', p.photos[1], 'rating', private.agg_rating(p.id), 'done', (select count(*) from public.agg_orders o where o.provider_id = p.id and o.status = 'finalizat'))
$$;

create or replace function private.agg_request_json(r public.agg_requests) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'client_kind', r.client_kind, 'mode', r.mode, 'category', r.category, 'category_name', c.name, 'section', c.section, 'time_critical', c.time_critical, 'needs', r.needs, 'open_needs', private.agg_open_needs(r.id), 'specs', r.specs, 'slots', r.slots, 'time_from', to_char(r.time_from, 'HH24:MI'), 'time_to', to_char(r.time_to, 'HH24:MI'), 'granulation', r.granulation, 'qty', r.qty, 'unit', r.unit,
    'county', r.county, 'locality', r.locality, 'pickup_county', r.pickup_county, 'pickup_locality', r.pickup_locality, 'delivery_date', r.delivery_date, 'urgent', r.urgent,
    'truck_access', r.truck_access, 'unload_conditions', r.unload_conditions, 'notes', r.notes, 'expires_at', r.expires_at, 'created_at', r.created_at,
    'status', case when r.status in ('publicata','oferte_primite') and r.expires_at < now() then 'expirata' else r.status end)
  from public.agg_categories c where c.slug = r.category
$$;

create or replace function public.agg_meta() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'description', description, 'section', section, 'time_critical', time_critical, 'density', density) order by sort, name) from public.agg_categories where active),
    'granulations', (select jsonb_agg(jsonb_build_object('category', category, 'label', label, 'density', density) order by sort, id) from public.agg_granulations where active),
    'payments', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'only_companies', only_companies, 'max_pf', max_pf_ron, 'max_pj', max_pj_ron, 'note', note) order by sort) from public.agg_payment_methods where enabled),
    'road_factor', (select road_factor from public.agg_config), 'truck_speed_kmh', (select truck_speed_kmh from public.agg_config), 'vat_rate', (select vat_rate from public.agg_config), 'require_verified', (select require_verified from public.agg_config))
$$;

create or replace function public.agg_list_requests(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35);
  rad numeric := private.agg_num(p, 'radius', 'rază', 1, 1000); off int := coalesce(private.agg_num(p, 'offset', 'pagină', 0, 100000), 0);
begin
  return (select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(j order by ord) filter (where ord > off and ord <= off + 20), '[]')) from (
    select private.agg_request_json(x.r) || jsonb_build_object('distance_km', x.km, 'offers', (select count(*) from public.agg_offers o where o.request_id = (x.r).id and o.status = 'activa')) as j,
      row_number() over (order by (x.r).urgent desc, case when p->>'sort' = 'distanta' then x.km end nulls last, (x.r).created_at desc) as ord
    from (select r, case when la is not null and ln is not null then private.agg_km(la, ln, r.lat_approx, r.lng_approx) end as km from public.agg_requests r
      where r.status in ('publicata','oferte_primite') and r.expires_at > now()
        and (nullif(p->>'category', '') is null or r.category = p->>'category') and (nullif(p->>'county', '') is null or r.county = p->>'county')
        and (nullif(p->>'section', '') is null or r.category in (select slug from public.agg_categories where section = p->>'section')) and (nullif(p->>'mode', '') is null or r.mode = p->>'mode') and (coalesce(p->>'urgent', '') <> 'true' or r.urgent)) x
    where rad is null or x.km is null or x.km <= rad) y);
end $$;

create or replace function public.agg_list_providers(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35);
  rad numeric := private.agg_num(p, 'radius', 'rază', 1, 1000); off int := coalesce(private.agg_num(p, 'offset', 'pagină', 0, 100000), 0);
begin
  return (select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(j order by ord) filter (where ord > off and ord <= off + 20), '[]')) from (
    select private.agg_provider_card(x.v) || jsonb_build_object('distance_km', x.km,
        'products', (select coalesce(jsonb_agg(jsonb_build_object('category', g.category, 'granulation', g.granulation, 'price_ron', g.price_ron, 'unit', g.unit, 'vat_included', g.vat_included, 'stock', g.stock) order by g.category = coalesce(p->>'category', '') desc, g.updated_at desc), '[]') from public.agg_products g where g.provider_id = (x.v).id),
        'vehicles', (select count(*) from public.agg_vehicles h where h.provider_id = (x.v).id and h.available)) as j,
      row_number() over (order by ((x.v).supplier_verified or (x.v).transporter_verified) desc, x.km nulls last, (x.v).created_at) as ord
    from (select v, case when la is not null and ln is not null then private.agg_near_km(v, null, la, ln) end as km from public.agg_providers v
      where v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
        and (nullif(p->>'county', '') is null or v.county = p->>'county')
        and (coalesce(p->>'role', '') <> 'furnizor' or v.is_supplier) and (coalesce(p->>'role', '') <> 'transportator' or v.is_transporter or v.own_transport)
        and (nullif(p->>'kind', '') is null or private.agg_has_kind(v, p->>'kind')) and (nullif(p->>'category', '') is null or exists (select 1 from public.agg_products g where g.provider_id = v.id and g.category = p->>'category' and g.stock <> 'epuizat'))) x
    where rad is null or x.km is null or x.km <= rad) y);
end $$;

create or replace function public.agg_get_provider(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.agg_provider_card(v) || jsonb_build_object('cui', v.cui, 'reg_com', v.reg_com, 'address', v.address, 'lat', v.lat, 'lng', v.lng, 'schedule', v.schedule, 'description', v.description, 'photos', v.photos,
    'since', v.created_at::date,
    'products', (select coalesce(jsonb_agg(to_jsonb(g) - 'provider_id' order by g.category, g.granulation), '[]') from public.agg_products g where g.provider_id = v.id),
    'plants', (select coalesce(jsonb_agg(to_jsonb(s) - 'provider_id' order by s.kind, s.name), '[]') from public.agg_plants s where s.provider_id = v.id),
    'vehicles', (select coalesce(jsonb_agg(to_jsonb(h) - 'provider_id' order by h.kind, h.payload_t), '[]') from public.agg_vehicles h where h.provider_id = v.id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', w.rating, 'comment', w.comment, 'at', w.at, 'category', c.name, 'county', r.county) order by w.at desc), '[]')
       from public.agg_reviews w join public.agg_orders o on o.id = w.order_id join public.agg_requests r on r.id = o.request_id join public.agg_categories c on c.slug = r.category where w.provider_id = v.id and not w.hidden))
  from public.agg_providers v where v.id = p_id and v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
$$;

create or replace function public.agg_market(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35);
  cat text := nullif(p->>'category', ''); sec text := coalesce((select section from public.agg_categories where slug = p->>'category'), nullif(p->>'section', '')); vat numeric := (select vat_rate from public.agg_config);
begin
  return (with pr as (
    select v.* from public.agg_providers v where v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
      and (la is null or ln is null or private.agg_reaches(v, sec, la, ln))
  ), g as (
    select g.category, g.unit, g.price_ron * case when g.vat_included then 1 else 1 + vat / 100 end as price from public.agg_products g join pr on pr.id = g.provider_id
    where g.price_ron is not null and g.stock <> 'epuizat' and (cat is null or g.category = cat) and (sec is null or g.category in (select slug from public.agg_categories where section = sec))
  ) select jsonb_build_object(
    'suppliers', (select count(*) from pr where is_supplier and (sec is null or sec = 'utilaje' or private.agg_sells(pr.supplier_kinds, sec)) and (cat is null or exists (select 1 from public.agg_products x where x.provider_id = pr.id and x.category = cat))),
    'transporters', (select count(*) from pr where is_transporter or own_transport),
    'requests', (select count(*) from public.agg_requests r where r.status in ('publicata','oferte_primite') and r.expires_at > now() and (cat is null or r.category = cat) and (sec is null or r.category in (select slug from public.agg_categories where section = sec)) and (la is null or ln is null or private.agg_km(la, ln, r.lat_approx, r.lng_approx) <= 50)),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'unit', unit, 'min', round(mn, 2), 'max', round(mx, 2), 'count', n) order by category, unit), '[]') from (select category, unit, min(price) mn, max(price) mx, count(*) n from g group by category, unit) q)));
end $$;

create or replace function public.agg_save_provider(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); old public.agg_providers; co public.companies; v_cui text; v_name text; kinds text[]; sup boolean; tra boolean; la double precision; ln double precision; r_id uuid; svc text[];
begin
  perform private.rate_limit('agg_firma', 20, interval '1 hour');
  select * into old from public.agg_providers where user_id = u;
  select c.* into co from public.profiles pr join public.companies c on c.id = pr.company_id where pr.id = u;
  sup := coalesce((p->>'is_supplier')::boolean, false); tra := coalesce((p->>'is_transporter')::boolean, false);
  select coalesce(array_agg(distinct x), '{}') into svc from jsonb_array_elements_text(case when jsonb_typeof(p->'services') = 'array' then p->'services' else '[]' end) x where x in ('pompare','asfaltare','utilaje');
  if not sup and not tra and svc = '{}' then raise exception 'Alege cel puțin un rol: furnizor, transportator sau servicii.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into kinds from jsonb_array_elements_text(case when jsonb_typeof(p->'supplier_kinds') = 'array' then p->'supplier_kinds' else '[]' end) x where x in ('balastiera','cariera','depozit','statie_betoane','statie_asfalt');
  if sup and cardinality(kinds) = 0 then raise exception 'Alege ce fel de furnizor ești: balastieră, carieră, depozit, stație de betoane sau stație de asfalt.' using errcode = '22023'; end if;
  -- identitatea firmei: din contul CargoBursa, dacă există; altfel CUI valid, neînregistrat de altcineva
  if co.id is not null and co.cui is not null then v_cui := upper(regexp_replace(co.cui, '\s|^RO', '', 'gi')); v_name := co.name;
  else
    v_cui := upper(regexp_replace(coalesce(p->>'cui', ''), '\s|^RO', '', 'gi')); v_name := private.agg_txt(p, 'name', 'denumire firmă', 160, true);
    if not private.ro_cui_valid(v_cui) then raise exception 'CUI invalid (verificăm cifra de control).' using errcode = '22023'; end if;
    if exists (select 1 from public.companies c where upper(regexp_replace(c.cui, '\s|^RO', '', 'gi')) = v_cui and c.id is distinct from co.id) then
      raise exception 'Firma cu acest CUI are deja cont pe CargoBursa. Folosește contul firmei sau scrie-ne la contact.' using errcode = '23505'; end if;
  end if;
  if exists (select 1 from public.agg_providers x where x.cui = v_cui and x.user_id is distinct from u) then raise exception 'Firma cu acest CUI este deja înscrisă în Agregate.' using errcode = '23505'; end if;
  if coalesce(p->>'phone', '') !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Completează un telefon valid.' using errcode = '22023'; end if;
  la := private.agg_num(p, 'lat', 'punctul pe hartă', 43.5, 48.4, true); ln := private.agg_num(p, 'lng', 'punctul pe hartă', 20.1, 29.9, true);
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul.' using errcode = '22023'; end if;
  insert into public.agg_providers as v (user_id, company_id, is_supplier, supplier_kinds, own_transport, is_transporter, services, name, cui, reg_com, county, locality, address, lat, lng, radius_km, schedule, description, phone, contact_name, photos)
  values (u, co.id, sup, case when sup then kinds else '{}' end, sup and coalesce((p->>'own_transport')::boolean, false), tra, svc, v_name, v_cui, private.agg_txt(p, 'reg_com', 'nr. registrul comerțului', 40),
    p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true), private.agg_txt(p, 'address', 'adresă', 200), la, ln, coalesce(private.agg_num(p, 'radius_km', 'raza de livrare', 1, 500), 50),
    private.agg_txt(p, 'schedule', 'program', 200), private.agg_txt(p, 'description', 'descriere', 1500), p->>'phone', private.agg_txt(p, 'contact_name', 'persoană de contact', 120), private.agg_paths(p, 'photos', 8))
  on conflict (user_id) do update set company_id = excluded.company_id, is_supplier = excluded.is_supplier, supplier_kinds = excluded.supplier_kinds, own_transport = excluded.own_transport, is_transporter = excluded.is_transporter, services = excluded.services,
    name = excluded.name, cui = excluded.cui, reg_com = excluded.reg_com, county = excluded.county, locality = excluded.locality, address = excluded.address, lat = excluded.lat, lng = excluded.lng, radius_km = excluded.radius_km,
    schedule = excluded.schedule, description = excluded.description, phone = excluded.phone, contact_name = excluded.contact_name, photos = excluded.photos, active = true, updated_at = now(),
    -- schimbarea identității firmei sau a rolului anulează verificarea
    supplier_verified = v.supplier_verified and excluded.is_supplier and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    transporter_verified = v.transporter_verified and excluded.is_transporter and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    services_verified = v.services_verified and excluded.services <> '{}' and excluded.services <@ v.services and v.cui is not distinct from excluded.cui and v.name = excluded.name
  returning id into r_id;
  if old.id is null then
    perform private.agg_notify(a.id, 'admin', 'Furnizor / transportator nou de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  return public.agg_me();
end $$;

create or replace function public.agg_save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid; cat text := p->>'category'; sec text := (select section from public.agg_categories where slug = p->>'category');
begin
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not v.is_supplier then raise exception 'Doar furnizorii au catalog de materiale.' using errcode = '42501'; end if;
  if not exists (select 1 from public.agg_categories where slug = cat and active) then raise exception 'Alege materialul.' using errcode = '22023'; end if;
  if sec = 'utilaje' then raise exception 'Utilajele se adaugă la „Vehicule și utilaje”.' using errcode = '22023'; end if;
  if not private.agg_sells(v.supplier_kinds, sec) then raise exception 'Activează întâi tipul de furnizor potrivit pentru acest material.' using errcode = '42501'; end if;
  if r is null then
    if (select count(*) from public.agg_products where provider_id = v.id) >= 100 then raise exception 'Poți avea cel mult 100 de materiale.'; end if;
    insert into public.agg_products(provider_id, category) values (v.id, cat) returning id into r;
  end if;
  update public.agg_products set category = cat, granulation = private.agg_txt(p, 'granulation', 'granulație', 40), price_ron = private.agg_num(p, 'price_ron', 'preț', 0.01, 99999),
    unit = private.agg_pick(p, 'unit', 'unitate', array['t','m3'], 't'), vat_included = coalesce((p->>'vat_included')::boolean, true), stock = private.agg_pick(p, 'stock', 'stoc', array['in_stoc','limitat','la_comanda','epuizat'], 'in_stoc'),
    stock_qty = private.agg_num(p, 'stock_qty', 'cantitate în stoc', 0, 9999999), updated_at = now() where id = r and provider_id = v.id;
  if not found then raise exception 'Materialul nu există.'; end if;
  return r;
end $$;

create or replace function public.agg_save_vehicle(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid;
        k text := private.agg_pick(p, 'kind', 'tip vehicul', array['basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera','pompa','finisor','compactor','excavator']); pay numeric;
begin
  -- sarcina utilă e obligatorie la camioane, volumul la autobetoniere, brațul la pompe
  pay := private.agg_num(p, 'payload_t', 'sarcina utilă', 0.1, 60, k not in ('autobetoniera','pompa','finisor','compactor','excavator'));
  perform private.agg_num(p, 'volume_m3', 'volumul tobei', 0.1, 80, k = 'autobetoniera'); perform private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80, k = 'pompa');
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul vehiculului.' using errcode = '22023'; end if;
  if r is null then
    if (select count(*) from public.agg_vehicles where provider_id = v.id) >= 100 then raise exception 'Poți avea cel mult 100 de vehicule.'; end if;
    insert into public.agg_vehicles(provider_id, kind, payload_t, county, locality) values (v.id, k, pay, p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true)) returning id into r;
  end if;
  update public.agg_vehicles set kind = k, label = private.agg_txt(p, 'label', 'denumire', 80), payload_t = pay, volume_m3 = private.agg_num(p, 'volume_m3', 'volumul benei', 0.1, 80), boom_m = case when k = 'pompa' then private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80) end, county = p->>'county', locality = private.agg_txt(p, 'locality', 'localitate', 80, true),
    available = coalesce((p->>'available')::boolean, true), rate_ron = private.agg_num(p, 'rate_ron', 'tarif', 0.01, 99999), rate_basis = private.agg_pick(p, 'rate_basis', 'mod de tarifare', array['cursa','km','tona','mc','ora','zi'], 'cursa'), updated_at = now()
    where id = r and provider_id = v.id;
  if not found then raise exception 'Vehiculul nu există.'; end if;
  return r;
end $$;

create or replace function public.agg_delete_item(p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider();
begin
  if p_kind = 'produs' then delete from public.agg_products where id = p_id and provider_id = v.id; elsif p_kind = 'vehicul' then delete from public.agg_vehicles where id = p_id and provider_id = v.id; elsif p_kind = 'statie' then
    insert into public.agg_file_trash(path, bucket) select x, 'agg-files' from public.agg_plants s, unnest(s.docs) x where s.id = p_id and s.provider_id = v.id on conflict do nothing;
    delete from public.agg_plants where id = p_id and provider_id = v.id; end if;
end $$;

create or replace function public.agg_get_request(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); r public.agg_requests; v public.agg_providers; j jsonb; adm boolean := private.is_admin(); sus boolean;
begin
  select * into r from public.agg_requests where id = p_id;
  if r.id is null then return null; end if;
  select * into v from public.agg_providers where user_id = u and active;
  sus := coalesce((select suspended from public.agg_members where user_id = u), false);
  j := private.agg_request_json(r) || jsonb_build_object('offers_count', (select count(*) from public.agg_offers where request_id = r.id and status in ('activa','acceptata')), 'role', 'public');
  if u is not null and (r.client_id = u or adm) then
    return j || jsonb_build_object('role', case when r.client_id = u then 'client' else 'admin' end,
      'private', (select to_jsonb(q) - 'request_id' from public.agg_request_private q where q.request_id = r.id),
      'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'covers', o.covers, 'provider', x.name) order by o.number), '[]') from public.agg_orders o join public.agg_providers x on x.id = o.provider_id where o.request_id = r.id and o.status <> 'anulat'),
      'offers', (select coalesce(jsonb_agg(private.agg_offer_json(o) || jsonb_build_object('provider', private.agg_provider_card(x), 'expired', o.status = 'activa' and o.valid_until < (now() at time zone 'Europe/Bucharest')::date) order by o.total_ron), '[]') from public.agg_offers o join public.agg_providers x on x.id = o.provider_id where o.request_id = r.id and o.status <> 'retrasa'),
      'threads', (select coalesce(jsonb_agg(jsonb_build_object('provider_id', t.provider_id, 'name', x.name) order by t.last_at desc), '[]') from public.agg_threads t join public.agg_providers x on x.id = t.provider_id where t.request_id = r.id));
  end if;
  if v.id is not null and not sus then     -- ofertantul: propria ofertă, niciodată ofertele celorlalți
    return j || jsonb_build_object('role', 'provider', 'caps', to_jsonb(private.agg_caps(v, (select section from public.agg_categories where slug = r.category), r.mode)), 'eligible', private.agg_can_bid(v, r), 'distance_km', private.agg_near_km(v, (select section from public.agg_categories where slug = r.category), r.lat_approx, r.lng_approx),
      'travel_min', private.agg_minutes(private.agg_near_km(v, (select section from public.agg_categories where slug = r.category), r.lat_approx, r.lng_approx)),
      'max_minutes', (select max(s.max_minutes) from public.agg_plants s where s.provider_id = v.id and s.kind = (select section from public.agg_categories where slug = r.category)),
      'my_offer', (select private.agg_offer_json(o) from public.agg_offers o where o.request_id = r.id and o.provider_id = v.id),
      'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'covers', o.covers) order by o.number), '[]') from public.agg_orders o where o.request_id = r.id and o.provider_id = v.id and o.status <> 'anulat'),
      'photos', case when r.status in ('publicata','oferte_primite') and r.expires_at > now() then (select to_jsonb(q.photos) from public.agg_request_private q where q.request_id = r.id) else '[]' end);
  end if;
  if r.status not in ('publicata','oferte_primite') or r.expires_at < now() then j := j - 'notes' - 'unload_conditions'; end if;
  return j;
end $$;

create or replace function public.agg_my_requests() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.agg_request_json(r) || jsonb_build_object('offers', (select count(*) from public.agg_offers o where o.request_id = r.id and o.status in ('activa','acceptata')),
    'best_ron', (select min(o.total_ron) from public.agg_offers o where o.request_id = r.id and o.status = 'activa'), 'orders', (select count(*) from public.agg_orders o where o.request_id = r.id and o.status <> 'anulat')) order by r.created_at desc), '[]')
  from public.agg_requests r where r.client_id = auth.uid()
$$;

create or replace function public.agg_cancel_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid();
begin
  update public.agg_requests set status = case when exists (select 1 from public.agg_orders o where o.request_id = p_id and o.status <> 'anulat') then 'acceptata' else 'anulata' end where id = p_id and client_id = u and status in ('publicata','oferte_primite');
  if not found then raise exception 'Cererea nu mai poate fi anulată.'; end if;
  perform private.agg_notify(v.user_id, 'comanda', 'Cererea a fost anulată de client', null, '#/cerere/' || p_id) from public.agg_offers o join public.agg_providers v on v.id = o.provider_id where o.request_id = p_id and o.status = 'activa';
  update public.agg_offers set status = 'neacceptata' where request_id = p_id and status = 'activa';
end $$;

-- ---------- stații ----------
create or replace function public.agg_save_plant(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid; k text := private.agg_pick(p, 'kind', 'tipul stației', array['beton','asfalt']); s public.agg_plants;
begin
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not private.agg_sells(v.supplier_kinds, k) then raise exception 'Bifează întâi, la datele firmei, că ai stație de %.', case k when 'beton' then 'betoane' else 'asfalt' end using errcode = '42501'; end if;
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul stației.' using errcode = '22023'; end if;
  s.name := private.agg_txt(p, 'name', 'numele stației', 120, true); s.locality := private.agg_txt(p, 'locality', 'localitate', 80, true);
  s.lat := private.agg_num(p, 'lat', 'punctul pe hartă', 43.5, 48.4, true); s.lng := private.agg_num(p, 'lng', 'punctul pe hartă', 20.1, 29.9, true);
  if r is null then
    if (select count(*) from public.agg_plants where provider_id = v.id) >= 30 then raise exception 'Poți avea cel mult 30 de stații.'; end if;
    insert into public.agg_plants(provider_id, kind, name, county, locality, lat, lng) values (v.id, k, s.name, p->>'county', s.locality, s.lat, s.lng) returning id into r;
  end if;
  update public.agg_plants set kind = k, name = s.name, county = p->>'county', locality = s.locality, lat = s.lat, lng = s.lng, address = private.agg_txt(p, 'address', 'adresă', 200),
    capacity = private.agg_num(p, 'capacity', 'capacitate', 0.1, 99999), radius_km = coalesce(private.agg_num(p, 'radius_km', 'rază de livrare', 1, 500), 40), min_order = private.agg_num(p, 'min_order', 'comandă minimă', 0, 99999),
    mixers = case when k = 'beton' then private.agg_num(p, 'mixers', 'autobetoniere', 0, 500) end, pumps = case when k = 'beton' then private.agg_num(p, 'pumps', 'pompe', 0, 200) end, own_transport = coalesce((p->>'own_transport')::boolean, false),
    max_minutes = private.agg_num(p, 'max_minutes', 'timp maxim de transport', 5, 600), schedule = private.agg_txt(p, 'schedule', 'program', 200), certificates = private.agg_txt(p, 'certificates', 'certificări', 1000), docs = private.agg_paths(p, 'docs', 8), updated_at = now()
    where id = r and provider_id = v.id;
  if not found then raise exception 'Stația nu există.'; end if;
  return r;
end $$;

-- ---------- hartă și numărul de firme eligibile ----------
create or replace function public.agg_map(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35); rad numeric := private.agg_num(p, 'radius', 'rază', 1, 500); ks text[];
begin
  select coalesce(array_agg(x), '{}') into ks from jsonb_array_elements_text(case when jsonb_typeof(p->'kinds') = 'array' then p->'kinds' else '[]' end) x;
  return (with pts as (
    select v.id, v.name, null::text as plant, k.k as kind, v.lat, v.lng, v.county, v.locality, v as row from public.agg_providers v, unnest(array['balastiera','cariera','depozit','statie_betoane','statie_asfalt','transportator','pompa','asfaltare','utilaje']) k(k)
      where v.active and private.agg_has_kind(v, k.k) and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
        and not (k.k in ('statie_betoane','statie_asfalt') and exists (select 1 from public.agg_plants s where s.provider_id = v.id and s.kind = case k.k when 'statie_betoane' then 'beton' else 'asfalt' end))
    union all
    select v.id, v.name, s.name, case s.kind when 'beton' then 'statie_betoane' else 'statie_asfalt' end, s.lat, s.lng, s.county, s.locality, v from public.agg_plants s join public.agg_providers v on v.id = s.provider_id
      where v.active and private.agg_sells(v.supplier_kinds, s.kind) and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
  ), g as (
    select id, name, plant, lat, lng, county, locality, array_agg(kind order by kind) as kinds, min(case when la is not null and ln is not null then private.agg_km(la, ln, lat, lng) end) as km, (array_agg(row))[1] as row
    from pts where ks = '{}' or kind = any(ks) group by id, name, plant, lat, lng, county, locality
  ) select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'plant', q.plant, 'kinds', q.kinds, 'lat', q.lat, 'lng', q.lng, 'county', q.county, 'locality', q.locality, 'km', q.km,
      'verified', private.agg_provider_card(q.row)->'verified', 'rating', private.agg_rating(q.id)) order by q.km nulls last, q.name), '[]')
    from (select * from g where rad is null or km is null or km <= rad order by km nulls last, name limit 500) q);
end $$;
create or replace function private.agg_needs(p_mode text, p_category text, p_section text, p_pump boolean) returns text[] language sql immutable set search_path = '' as $$
  select case p_mode when 'material' then array['material'] when 'transport' then array['transport'] when 'material_transport' then array['material','transport'] when 'executie' then array['material','transport','manopera','utilaje']
    else case when p_category = 'pompa-beton' then array['pompare'] else array['utilaje'] end end || case when p_section = 'beton' and p_pump and p_mode in ('material','material_transport') then array['pompare'] else '{}'::text[] end
$$;
-- câte firme ar primi cererea; doar numărul, fără nume
create or replace function public.agg_count_eligible(p jsonb) returns int language plpgsql stable security definer set search_path = '' as $$
declare sec text := (select section from public.agg_categories where slug = p->>'category'); la double precision := round(private.agg_num(p, 'lat', 'latitudine', 40, 50, true), 2); ln double precision := round(private.agg_num(p, 'lng', 'longitudine', 15, 35, true), 2);
  rad numeric := private.agg_num(p, 'radius', 'rază', 1, 500); need text[] := private.agg_needs(p->>'mode', p->>'category', sec, coalesce((p->>'pump')::boolean, false));
begin
  return (select count(*) from public.agg_providers v join public.agg_members m on m.user_id = v.user_id where v.active and not m.suspended and v.user_id is distinct from auth.uid()
    and private.agg_caps(v, sec, p->>'mode') && need and private.agg_near_km(v, sec, la, ln) <= coalesce(rad, m.notify_radius_km));
end $$;

-- ---------- cereri ----------
create or replace function private.agg_time(p jsonb, k text) returns time language plpgsql immutable set search_path = '' as $$
begin
  if nullif(p->>k, '') is null then return null; end if;
  if p->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Oră invalidă.' using errcode = '22023'; end if;
  return (p->>k)::time;
end $$;
-- program: [{date, from, to, qty}], maximum 60 de intervale
create or replace function private.agg_slots(a jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare x jsonb; r jsonb := '[]'; d date; f time; t time;
begin
  if jsonb_typeof(a) is distinct from 'array' then return '[]'; end if;
  if jsonb_array_length(a) > 60 then raise exception 'Poți programa cel mult 60 de livrări.' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(a) loop
    d := private.agg_date(x, 'date', 'data livrării', 180); f := private.agg_time(x, 'from'); t := private.agg_time(x, 'to');
    if f is not null and t is not null and t <= f then raise exception 'Ora de sfârșit trebuie să fie după ora de început.' using errcode = '22023'; end if;
    r := r || jsonb_build_object('date', d, 'from', to_char(f, 'HH24:MI'), 'to', to_char(t, 'HH24:MI'), 'qty', private.agg_num(x, 'qty', 'cantitatea livrării', 0.1, 100000));
  end loop;
  return r;
end $$;

create or replace function public.agg_create_request(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); m public.agg_members; r public.agg_requests; la numeric; ln numeric; k text := private.agg_pick(p, 'client_kind', 'tip client', array['pf','pj']);
  md text := private.agg_pick(p, 'mode', 'ce ai nevoie', array['material_transport','material','transport','executie','utilaje']); cat public.agg_categories; sp jsonb := coalesce(p->'specs', '{}'); sx jsonb := '{}'; n record; loc text; what text; sl jsonb; d date; q numeric; un text; dens numeric;
begin
  perform private.rate_limit('agg_cerere_ora', 10, interval '1 hour'); perform private.rate_limit('agg_cerere_zi', 30, interval '1 day');
  select * into m from public.agg_members where user_id = u;
  if k = 'pf' and not m.is_client_pf or k = 'pj' and not m.is_client_pj then raise exception 'Activează întâi rolul de client potrivit în cont.' using errcode = '42501'; end if;
  select * into cat from public.agg_categories where slug = p->>'category' and active;
  if cat.slug is null then raise exception 'Alege materialul sau serviciul.' using errcode = '22023'; end if;
  if (cat.section = 'utilaje') <> (md = 'utilaje') or md = 'executie' and cat.section <> 'asfalt' then raise exception 'Varianta aleasă nu se potrivește cu produsul.' using errcode = '22023'; end if;
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul.' using errcode = '22023'; end if;
  if coalesce(p->>'phone', '') !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Completează un telefon valid.' using errcode = '22023'; end if;
  la := private.agg_num(p, 'lat', 'locația pe hartă', 43.5, 48.4, true); ln := private.agg_num(p, 'lng', 'locația pe hartă', 20.1, 29.9, true); loc := private.agg_txt(p, 'locality', 'localitate', 80, true);
  if md = 'transport' and (private.agg_txt(p, 'pickup_locality', 'localitatea de încărcare', 80) is null or not exists (select 1 from public.agg_counties where code = p->>'pickup_county')) then raise exception 'Completează județul și localitatea de încărcare.' using errcode = '22023'; end if;
  sl := private.agg_slots(p->'slots');
  if sl <> '[]' then select min((x->>'date')::date) into d from jsonb_array_elements(sl) x; else d := private.agg_date(p, 'delivery_date', 'data livrării', 180); end if;
  r.time_from := private.agg_time(p, 'time_from'); r.time_to := private.agg_time(p, 'time_to');
  -- specificații: doar câmpurile cunoscute, pe secțiuni
  if cat.section = 'beton' then
    sx := jsonb_build_object('consistency', private.agg_txt(sp, 'consistency', 'clasa de consistență', 20), 'exposure', private.agg_txt(sp, 'exposure', 'clasa de expunere', 60), 'dmax', private.agg_txt(sp, 'dmax', 'dimensiunea maximă a agregatelor', 20), 'element', private.agg_txt(sp, 'element', 'ce se toarnă', 120),
      'pump', case when md <> 'transport' then coalesce((sp->>'pump')::boolean, false) end, 'boom_m', private.agg_num(sp, 'boom_m', 'lungimea brațului', 5, 80), 'rate_m3h', private.agg_num(sp, 'rate_m3h', 'ritmul de livrare', 0.5, 500));
    if md <> 'transport' and r.time_from is null and sl = '[]' then raise exception 'Completează ora turnării.' using errcode = '22023'; end if;
    un := private.agg_pick(p, 'unit', 'unitate de măsură', array['m3'], 'm3');
  elsif cat.section = 'asfalt' then
    dens := coalesce(private.agg_num(sp, 'density', 'densitate', 0.5, 5), (select g.density from public.agg_granulations g where g.category = cat.slug and g.label = p->>'granulation'), cat.density);
    sx := jsonb_build_object('area_m2', private.agg_num(sp, 'area_m2', 'suprafață', 1, 1000000, md = 'executie'), 'thickness_cm', private.agg_num(sp, 'thickness_cm', 'grosimea stratului', 0.5, 60, md = 'executie'), 'density', dens, 'base', private.agg_txt(sp, 'base', 'stratul suport', 200));
    un := private.agg_pick(p, 'unit', 'unitate de măsură', array['t'], 't');
  elsif cat.section = 'utilaje' then
    sx := jsonb_build_object('boom_m', private.agg_num(sp, 'boom_m', 'lungimea brațului', 5, 80), 'volume_m3', private.agg_num(sp, 'volume_m3', 'volumul de pompat', 0.5, 100000), 'operator', coalesce((sp->>'operator')::boolean, true), 'job', private.agg_txt(sp, 'job', 'descrierea lucrării', 500));
    un := private.agg_pick(p, 'unit', 'durata', array['ore','zile']);
  else un := private.agg_pick(p, 'unit', 'unitate de măsură', array['t','m3','curse']); end if;
  sx := jsonb_strip_nulls(sx);
  -- asfalt: suprafață × grosime × densitate, dacă nu s-a dat cantitatea
  q := private.agg_num(p, 'qty', 'cantitate', 0.1, 100000, not (cat.section = 'asfalt' and sx ? 'area_m2' and sx ? 'thickness_cm'));
  if q is null then q := round((sx->>'area_m2')::numeric * (sx->>'thickness_cm')::numeric / 100 * dens, 1); end if;
  if q is null or q <= 0 or q > 100000 then raise exception 'Cantitatea calculată nu este validă.' using errcode = '22023'; end if;
  insert into public.agg_requests(client_id, client_kind, mode, category, granulation, qty, unit, county, locality, lat_approx, lng_approx, pickup_county, pickup_locality, delivery_date, urgent, truck_access, unload_conditions, notes, expires_at, needs, specs, slots, time_from, time_to, radius_km)
  values (u, k, md, cat.slug, private.agg_txt(p, 'granulation', 'sortiment', 40), q, un, p->>'county', loc, round(la, 2), round(ln, 2), case when md = 'transport' then p->>'pickup_county' end, case when md = 'transport' then private.agg_txt(p, 'pickup_locality', 'localitatea de încărcare', 80) end,
    d, coalesce((p->>'urgent')::boolean, false), private.agg_pick(p, 'truck_access', 'acces camion', array['mare','mic']), private.agg_txt(p, 'unload_conditions', 'condiții de descărcare', 300), private.agg_txt(p, 'notes', 'observații', 1000),
    ((d + 1)::timestamp at time zone 'Europe/Bucharest'), private.agg_needs(md, cat.slug, cat.section, coalesce((sx->>'pump')::boolean, false)), sx, sl, r.time_from, r.time_to, private.agg_num(p, 'radius_km', 'raza cererii', 1, 500)) returning * into r;
  insert into public.agg_request_private(request_id, address, lat, lng, pickup_address, contact_name, phone, photos)
  values (r.id, private.agg_txt(p, 'address', 'adresa de livrare', 250, true), la, ln, case when md = 'transport' then private.agg_txt(p, 'pickup_address', 'adresa de încărcare', 250) end, private.agg_txt(p, 'contact_name', 'persoană de contact', 120, true), p->>'phone', private.agg_paths(p, 'photos', 6));
  update public.agg_members set phone = coalesce(phone, p->>'phone'), contact_name = coalesce(contact_name, nullif(btrim(p->>'contact_name'), '')) where user_id = u;
  -- toate firmele eligibile din raza aleasă de client; fără rază aleasă, din raza de notificare a fiecărei firme (cel mult 200, cele mai apropiate)
  what := cat.name || coalesce(' ' || r.granulation, '') || ', ' || trim(to_char(r.qty, 'FM999999990.##'), '.') || ' ' || case r.unit when 't' then 'tone' when 'm3' then 'mc' else r.unit end;
  for n in select v.user_id, private.agg_near_km(v, cat.section, r.lat_approx, r.lng_approx) as km from public.agg_providers v join public.agg_members mm on mm.user_id = v.user_id
           where v.active and not mm.suspended and v.user_id <> u and private.agg_caps(v, cat.section, md) && r.needs and private.agg_near_km(v, cat.section, r.lat_approx, r.lng_approx) <= coalesce(r.radius_km, mm.notify_radius_km) order by 2 limit 200 loop
    perform private.agg_notify(n.user_id, case when r.urgent then 'cerere_urgenta' else 'cerere_noua' end, case when r.urgent then 'Cerere urgentă: ' else 'Cerere nouă: ' end || what, loc || case when n.km < 1 then ' · la sub 1 km de tine' else ' · la circa ' || n.km || ' km de tine' end, '#/cerere/' || r.id);
  end loop;
  return r.id;
end $$;

-- ---------- oferte pe componente ----------
create or replace function public.agg_submit_offer(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r public.agg_requests; cat public.agg_categories; cfg public.agg_config; o public.agg_offers; prev public.agg_offers; caps text[]; cov text[]; opn text[];
  net numeric; med numeric; n int; today date := (now() at time zone 'Europe/Bucharest')::date; lump boolean; lim int;
begin
  perform private.rate_limit('agg_oferta_ora', 60, interval '1 hour');
  select * into cfg from public.agg_config;
  select * into r from public.agg_requests where id = nullif(p->>'request_id', '')::uuid for update; select * into cat from public.agg_categories where slug = r.category;
  if r.id is null or r.status not in ('publicata','oferte_primite') or r.expires_at < now() then raise exception 'Cererea nu mai primește oferte.'; end if;
  if r.client_id = v.user_id then raise exception 'Nu poți oferta la propria cerere.' using errcode = '42501'; end if;
  caps := private.agg_caps(v, cat.section, r.mode); opn := private.agg_open_needs(r.id);
  if not caps && opn then raise exception 'Rolul tău nu se potrivește cu această cerere.' using errcode = '42501'; end if;
  if cfg.require_verified and not (v.supplier_verified or v.transporter_verified or v.services_verified) then raise exception 'Firma ta așteaptă verificarea administratorului. Vei putea trimite oferte după aprobare.' using errcode = '42501'; end if;
  if cfg.commission_mode = 'abonament' and cfg.subscription_ron > 0 and coalesce(v.subscription_until, '-infinity') < today then raise exception 'Ai nevoie de un abonament activ ca să trimiți oferte.' using errcode = '42501'; end if;
  select * into prev from public.agg_offers where request_id = r.id and provider_id = v.id;
  if prev.status in ('respinsa','acceptata') then raise exception 'Oferta nu mai poate fi modificată.'; end if;
  -- ce acoperă oferta; fără precizare = tot ce cere clientul
  if jsonb_typeof(p->'covers') = 'array' then select coalesce(array_agg(x order by array_position(r.needs, x)), '{}') into cov from (select distinct jsonb_array_elements_text(p->'covers') x) z; else cov := opn; end if;
  if cov = '{}' then raise exception 'Alege ce oferi: material, transport sau servicii.' using errcode = '22023'; end if;
  if not cov <@ opn then raise exception 'Clientul nu mai are nevoie de toate componentele alese. Reîncarcă cererea.' using errcode = '22023'; end if;
  if not cov <@ caps then raise exception 'Rolul tău nu acoperă toate componentele alese.' using errcode = '42501'; end if;
  o.request_id := r.id; o.provider_id := v.id; o.covers := cov; o.material_ron := 0; o.transport_ron := 0; o.pump_ron := 0; o.standby_ron := 0; o.labor_ron := 0; o.equipment_ron := 0;
  lump := r.mode = 'executie' and cov = r.needs and nullif(p->>'lump_ron', '') is not null;      -- execuție completă la preț unic
  if lump then o.labor_ron := round(private.agg_num(p, 'lump_ron', 'prețul execuției complete', 1, 99999999, true), 2);
  else
    if 'material' = any(cov) then
      o.material_unit_ron := private.agg_num(p, 'material_unit_ron', 'preț material', 0.01, 99999, true); o.price_unit := private.agg_pick(p, 'price_unit', 'unitatea prețului', array['t','m3'], case cat.section when 'beton' then 'm3' when 'asfalt' then 't' end);
      o.qty := case when r.unit = o.price_unit then r.qty else private.agg_num(p, 'qty', 'cantitatea ofertată', 0.1, 100000, true) end; o.material_ron := round(o.material_unit_ron * o.qty, 2);
    end if;
    if 'transport' = any(cov) then
      o.transport_basis := private.agg_pick(p, 'transport_basis', 'mod de tarifare transport', array['cursa','km','tona','mc','ora']); o.transport_rate_ron := private.agg_num(p, 'transport_rate_ron', 'tarif transport', 0, 99999, true);
      o.transport_units := private.agg_num(p, 'transport_units', 'număr de unități de transport', 0.1, 100000, true); o.transport_ron := round(o.transport_rate_ron * o.transport_units, 2);
      o.trips := private.agg_num(p, 'trips', 'număr de curse', 1, 5000, true);
      o.standby_ron := round(coalesce(private.agg_num(p, 'standby_ron', 'staționare', 0, 9999999), 0), 2);
      o.standby_free_min := private.agg_num(p, 'standby_free_min', 'minute gratuite', 0, 1440); o.standby_rate_ron := private.agg_num(p, 'standby_rate_ron', 'tarif staționare', 0, 99999);
    end if;
    if 'pompare' = any(cov) then o.pump_ron := round(private.agg_num(p, 'pump_ron', 'preț pompare', 0, 9999999, true), 2); end if;
    if 'manopera' = any(cov) then o.labor_ron := round(private.agg_num(p, 'labor_ron', 'preț manoperă', 0, 99999999, true), 2); end if;
    if 'utilaje' = any(cov) then o.equipment_ron := round(private.agg_num(p, 'equipment_ron', 'preț utilaje', 0, 99999999, true), 2); end if;
  end if;
  o.vat_mode := private.agg_pick(p, 'vat_mode', 'TVA', array['inclus','exclus','neplatitor']); o.vat_rate := case when o.vat_mode = 'neplatitor' then 0 else cfg.vat_rate end;
  net := o.material_ron + o.transport_ron + o.pump_ron + o.standby_ron + o.labor_ron + o.equipment_ron; o.total_ron := round(case when o.vat_mode = 'exclus' then net * (1 + o.vat_rate / 100) else net end, 2);
  if o.total_ron <= 0 then raise exception 'Prețul total trebuie să fie mai mare decât zero.' using errcode = '22023'; end if;
  o.qty_available := private.agg_num(p, 'qty_available', 'cantitate disponibilă', 0, 9999999); o.delivery_date := private.agg_date(p, 'delivery_date', 'data livrării', 180); o.valid_until := private.agg_date(p, 'valid_until', 'valabilitatea ofertei', 60);
  o.origin := private.agg_txt(p, 'origin', 'proveniența materialului', 200, 'material' = any(cov) and not lump); o.docs := private.agg_paths(p, 'docs', 5); o.notes := private.agg_txt(p, 'notes', 'observații', 1000);
  o.recalc_mode := case when o.material_unit_ron is null and coalesce(o.transport_basis, '') not in ('tona','mc') then 'fix' else private.agg_pick(p, 'recalc_mode', 'recalculare', array['real','fix'], 'real') end; o.tolerance_pct := coalesce(private.agg_num(p, 'tolerance_pct', 'toleranță', 0, 30), 10);
  o.distance_km := private.agg_near_km(v, case when 'material' = any(cov) then cat.section else 'sediu' end, r.lat_approx, r.lng_approx);
  -- beton, mortar, asfalt la cald: cine livrează materialul confirmă timpul de transport și condițiile tehnologice
  o.feasible := coalesce((p->>'feasible')::boolean, false); o.tech_notes := private.agg_txt(p, 'tech_notes', 'condiții tehnologice', 800);
  if cat.time_critical and cov && array['material','transport'] then
    o.travel_min := coalesce(private.agg_num(p, 'travel_min', 'timp de transport', 1, 1440), private.agg_minutes(o.distance_km));
    if not o.feasible then raise exception 'Confirmă că livrarea este fezabilă în timpul de transport estimat.' using errcode = '22023'; end if;
    select max(s.max_minutes) into lim from public.agg_plants s where s.provider_id = v.id and s.kind = cat.section;
    if o.travel_min > lim and o.tech_notes is null then raise exception 'Timpul de transport (% min) depășește limita stației tale (% min). Scrie la condiții tehnologice cum asiguri calitatea materialului.', o.travel_min, lim using errcode = '22023'; end if;
  else o.travel_min := null; o.feasible := false; end if;
  insert into public.agg_offers as x (request_id, provider_id, covers, material_unit_ron, price_unit, qty, material_ron, transport_basis, transport_rate_ron, transport_units, transport_ron, pump_ron, standby_ron, standby_free_min, standby_rate_ron, labor_ron, equipment_ron, vat_mode, vat_rate, total_ron, trips, qty_available, delivery_date, valid_until, origin, docs, notes, recalc_mode, tolerance_pct, distance_km, travel_min, feasible, tech_notes)
  values (o.request_id, o.provider_id, o.covers, o.material_unit_ron, o.price_unit, o.qty, o.material_ron, o.transport_basis, o.transport_rate_ron, o.transport_units, o.transport_ron, o.pump_ron, o.standby_ron, o.standby_free_min, o.standby_rate_ron, o.labor_ron, o.equipment_ron, o.vat_mode, o.vat_rate, o.total_ron, o.trips, o.qty_available, o.delivery_date, o.valid_until, o.origin, o.docs, o.notes, o.recalc_mode, o.tolerance_pct, o.distance_km, o.travel_min, o.feasible, o.tech_notes)
  on conflict (request_id, provider_id) do update set covers = excluded.covers, material_unit_ron = excluded.material_unit_ron, price_unit = excluded.price_unit, qty = excluded.qty, material_ron = excluded.material_ron, transport_basis = excluded.transport_basis, transport_rate_ron = excluded.transport_rate_ron, transport_units = excluded.transport_units, transport_ron = excluded.transport_ron,
    pump_ron = excluded.pump_ron, standby_ron = excluded.standby_ron, standby_free_min = excluded.standby_free_min, standby_rate_ron = excluded.standby_rate_ron, labor_ron = excluded.labor_ron, equipment_ron = excluded.equipment_ron, vat_mode = excluded.vat_mode, vat_rate = excluded.vat_rate, total_ron = excluded.total_ron, trips = excluded.trips, qty_available = excluded.qty_available,
    delivery_date = excluded.delivery_date, valid_until = excluded.valid_until, origin = excluded.origin, docs = excluded.docs, notes = excluded.notes, recalc_mode = excluded.recalc_mode, tolerance_pct = excluded.tolerance_pct, distance_km = excluded.distance_km, travel_min = excluded.travel_min, feasible = excluded.feasible, tech_notes = excluded.tech_notes, revision = x.revision + 1, status = 'activa', updated_at = now()
  returning * into o;
  insert into public.agg_offer_history(offer_id, revision, data) values (o.id, o.revision, private.agg_offer_json(o));
  insert into public.agg_threads(request_id, provider_id) values (r.id, v.id) on conflict do nothing;
  update public.agg_requests set status = 'oferte_primite' where id = r.id and status = 'publicata';
  -- semnal antifraudă: preț de material mult sub mediana ultimelor 90 de zile, la același sortiment
  if o.material_unit_ron is not null then
    select percentile_cont(0.5) within group (order by case when f.vat_mode = 'exclus' then f.material_unit_ron * (1 + f.vat_rate / 100) else f.material_unit_ron end), count(*) into med, n
      from public.agg_offers f join public.agg_requests q on q.id = f.request_id where q.category = r.category and (cat.section = 'agregate' or q.granulation is not distinct from r.granulation) and f.price_unit = o.price_unit and f.provider_id <> v.id and f.created_at > now() - interval '90 days';
    if n >= 5 and o.material_unit_ron < med * 0.4 and not exists (select 1 from public.agg_flags where offer_id = o.id and not resolved) then
      insert into public.agg_flags(kind, provider_id, offer_id, details) values ('pret_neobisnuit', v.id, o.id, 'Preț ' || o.material_unit_ron || ' lei/' || o.price_unit || ', mediana ' || round(med, 2)); end if;
  end if;
  perform private.agg_notify(r.client_id, 'oferta_primita', case when o.revision > 1 then 'Ofertă actualizată de la ' else 'Ofertă nouă de la ' end || v.name, 'Total ' || o.total_ron || ' lei', '#/cerere/' || r.id);
  return o.id;
end $$;

-- ---------- livrări programate ----------
-- furnizorul înlocuiește planul curselor încă neplecate; cursele plecate / livrate rămân
create or replace function public.agg_save_deliveries(p_order uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o public.agg_orders; sl jsonb := private.agg_slots(p);
begin
  perform private.agg_uid(); select * into o from public.agg_orders where id = p_order for update;
  if private.agg_order_role(o) is distinct from 'provider' then raise exception 'Doar furnizorul stabilește planul de livrare.' using errcode = '42501'; end if;
  if o.status not in ('confirmata','incarcare','in_transport','in_executie') then raise exception 'Planul se poate modifica după confirmarea comenzii și până la finalul livrării.'; end if;
  perform private.rate_limit('agg_plan', 60, interval '1 hour');
  delete from public.agg_deliveries where order_id = o.id and status = 'planificata';
  if (select count(*) from public.agg_deliveries where order_id = o.id) + jsonb_array_length(sl) > 200 then raise exception 'Prea multe curse pe comandă.'; end if;
  insert into public.agg_deliveries(order_id, day, time_from, time_to, qty, vehicle) select o.id, (x.v->>'date')::date, (x.v->>'from')::time, (x.v->>'to')::time, (x.v->>'qty')::numeric, private.agg_txt(p->(x.i::int - 1), 'vehicle', 'vehicul', 60) from jsonb_array_elements(sl) with ordinality x(v, i);
  perform private.agg_event(o.id, 'plan', 'provider', jsonb_array_length(sl) || case when jsonb_array_length(sl) = 1 then ' livrare' else ' livrări' end);
  perform private.agg_notify(o.client_id, 'comanda', 'Planul de livrare a fost actualizat', 'Comanda ' || o.number, '#/comanda/' || o.id);
end $$;
create or replace function public.agg_delivery_action(p_id uuid, p_action text, p_qty numeric default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.agg_deliveries; o public.agg_orders; done numeric;
begin
  perform private.agg_uid(); select * into d from public.agg_deliveries where id = p_id;
  select * into o from public.agg_orders where id = d.order_id for update; select * into d from public.agg_deliveries where id = p_id for update;
  if d.id is null or private.agg_order_role(o) is distinct from 'provider' then raise exception 'Livrarea nu există.' using errcode = '42501'; end if;
  if o.status not in ('confirmata','incarcare','in_transport','in_executie') then raise exception 'Comanda nu este în derulare.'; end if;
  if p_action = 'pleaca' and d.status = 'planificata' then
    update public.agg_deliveries set status = 'plecata', updated_at = now() where id = d.id;
    if o.status in ('confirmata','incarcare') and o.flow = 'livrare' then update public.agg_orders set status = 'in_transport' where id = o.id; perform private.agg_event(o.id, 'in_transport', 'provider');
    elsif o.status = 'confirmata' and o.flow = 'lucrare' then update public.agg_orders set status = 'in_executie' where id = o.id; perform private.agg_event(o.id, 'in_executie', 'provider'); end if;
    perform private.agg_notify(o.client_id, 'comanda', 'O cursă a plecat spre tine', 'Comanda ' || o.number || coalesce(' · ' || trim(to_char(d.qty, 'FM999999990.##'), '.') || ' ' || case o.qty_unit when 'm3' then 'mc' else o.qty_unit end, ''), '#/comanda/' || o.id);
  elsif p_action = 'livrat' and d.status = 'plecata' then
    if p_qty is not null and (p_qty <= 0 or p_qty > 100000) then raise exception 'Cantitate invalidă.' using errcode = '22023'; end if;
    update public.agg_deliveries set status = 'livrata', qty_delivered = coalesce(p_qty, qty), updated_at = now() where id = d.id;
    perform private.agg_event(o.id, 'cursa_livrata', 'provider', trim(to_char(coalesce(p_qty, d.qty), 'FM999999990.##'), '.'));
    perform private.agg_notify(o.client_id, 'comanda', 'O cursă a fost livrată', 'Comanda ' || o.number, '#/comanda/' || o.id);
    -- după ultima cursă, cantitatea comenzii devine suma curselor (cu regulile obișnuite de toleranță)
    if not exists (select 1 from public.agg_deliveries where order_id = o.id and status <> 'livrata') and not exists (select 1 from public.agg_deliveries where order_id = o.id and qty_delivered is null) and o.terms->>'price_unit' is not null then
      select sum(qty_delivered) into done from public.agg_deliveries where order_id = o.id; perform public.agg_order_action(o.id, 'cantitate', jsonb_build_object('qty', done)); end if;
  else raise exception 'Acțiune nepermisă pentru această cursă.'; end if;
end $$;

create or replace function public.agg_accept_offer(p_id uuid, p_payment text, p_total numeric, p_terms boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_offers; r public.agg_requests; v public.agg_providers; pm public.agg_payment_methods; cfg public.agg_config; ord uuid; pay uuid; lim numeric; rest text[]; val numeric; com numeric; n record;
begin
  select q.* into r from public.agg_requests q join public.agg_offers f on f.request_id = q.id where f.id = p_id for update of q;   -- blocarea cererii: o singură ofertă acceptată
  if r.id is null or r.client_id is distinct from u then raise exception 'Oferta nu există.' using errcode = '42501'; end if;
  if r.status not in ('publicata','oferte_primite') then raise exception 'Cererea este închisă: ai acceptat deja oferte pentru tot ce ai cerut.'; end if;
  select * into o from public.agg_offers where id = p_id for update; select * into v from public.agg_providers where id = o.provider_id;
  if o.status <> 'activa' then raise exception 'Oferta nu mai este activă.'; end if;
  if o.valid_until < (now() at time zone 'Europe/Bucharest')::date then raise exception 'Oferta a expirat. Cere furnizorului să o actualizeze.'; end if;
  if not o.covers <@ private.agg_open_needs(r.id) then raise exception 'Ai acceptat deja altă ofertă pentru o parte din aceste servicii.'; end if;
  if not v.active or exists (select 1 from public.agg_members where user_id = v.user_id and suspended) then raise exception 'Ofertantul nu mai este activ.'; end if;
  if o.total_ron is distinct from p_total then raise exception 'Oferta a fost actualizată între timp. Verifică noul preț și acceptă din nou.' using errcode = '40001'; end if;
  if not coalesce(p_terms, false) then raise exception 'Confirmă condițiile de recalculare a prețului.' using errcode = '22023'; end if;
  select * into pm from public.agg_payment_methods where code = p_payment;
  if pm.code is null or not pm.enabled or pm.needs_processor then raise exception 'Metoda de plată nu este disponibilă.' using errcode = '22023'; end if;
  if pm.only_companies and r.client_kind <> 'pj' then raise exception 'Metoda de plată este disponibilă doar firmelor.' using errcode = '22023'; end if;
  lim := case when r.client_kind = 'pf' then pm.max_pf_ron else pm.max_pj_ron end;
  if lim is not null and o.total_ron > lim then raise exception 'Totalul depășește plafonul pentru această metodă (% lei). Alege transfer bancar.', lim using errcode = '22023'; end if;
  select * into cfg from public.agg_config; val := case cfg.commission_mode when 'procent' then cfg.commission_pct when 'fix' then cfg.commission_fixed_ron else 0 end;
  com := private.agg_commission(cfg.commission_mode, val, o.total_ron);
  insert into public.agg_orders(request_id, offer_id, client_id, provider_id, terms, covers, flow, qty_est, qty_unit, total_est_ron, payment_method, commission_mode, commission_value, commission_ron)
  values (r.id, o.id, u, v.id, private.agg_offer_json(o), o.covers, private.agg_flow(r.mode, o.covers), coalesce(o.qty, o.transport_units), coalesce(o.price_unit, o.transport_basis), o.total_ron, pm.code, cfg.commission_mode, val, com) returning id into ord;
  insert into public.agg_order_pins(order_id, pin) values (ord, lpad(((('x' || substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0'));
  insert into public.agg_payments(order_id, method, amount_ron) values (ord, pm.code, o.total_ron) returning id into pay;
  insert into public.agg_payment_splits(payment_id, beneficiary, provider_id, amount_ron) values (pay, 'furnizor', v.id, o.total_ron - com), (pay, 'platforma', null, com);
  -- programul cerut de client devine planul de livrare, pe care furnizorul îl poate detalia
  if o.covers && array['material','transport'] then
    insert into public.agg_deliveries(order_id, day, time_from, time_to, qty) select ord, (x->>'date')::date, (x->>'from')::time, (x->>'to')::time, (x->>'qty')::numeric from jsonb_array_elements(r.slots) x; end if;
  rest := private.agg_open_needs(r.id);
  update public.agg_requests set status = case when rest = '{}' then 'acceptata' else 'oferte_primite' end where id = r.id; update public.agg_offers set status = 'acceptata' where id = o.id;
  for n in update public.agg_offers f set status = 'neacceptata' from public.agg_providers x where f.request_id = r.id and f.id <> o.id and f.status = 'activa' and not f.covers <@ rest and x.id = f.provider_id returning x.user_id loop
    perform private.agg_notify(n.user_id, 'comanda', 'Clientul a ales altă ofertă', case when rest <> '{}' then 'Mai poți oferta pentru partea rămasă din cerere.' end, '#/cerere/' || r.id); end loop;
  perform private.agg_event(ord, 'oferta_acceptata', 'client');
  perform private.agg_notify(v.user_id, 'oferta_acceptata', 'Oferta ta a fost acceptată', 'Total ' || o.total_ron || ' lei · confirmă comanda', '#/comanda/' || ord);
  return ord;
end $$;

create or replace function public.agg_send_message(p_request uuid, p_provider uuid, p_body text) returns void language plpgsql security definer set search_path = '' as $$
declare s text; b text := btrim(coalesce(p_body, '')); tgt uuid; r public.agg_requests;
begin
  perform private.agg_uid(); s := private.agg_side(p_request, p_provider);
  if s is null then raise exception 'Nu ai acces la această conversație.' using errcode = '42501'; end if;
  if b = '' then raise exception 'Scrie un mesaj.' using errcode = '22023'; end if;
  perform private.assert_clean(b, 'mesaj', 1500); perform private.rate_limit('agg_mesaj', 20, interval '1 minute');
  select * into r from public.agg_requests where id = p_request;
  if not exists (select 1 from public.agg_threads where request_id = p_request and provider_id = p_provider) then
    if s = 'client' then raise exception 'Poți scrie după ce primești o ofertă sau un mesaj.'; end if;
    if r.status not in ('publicata','oferte_primite') or r.expires_at < now() then raise exception 'Cererea este închisă.'; end if;
    if not private.agg_can_bid((select v from public.agg_providers v where v.id = p_provider), r) then raise exception 'Rolul tău nu se potrivește cu această cerere.' using errcode = '42501'; end if;
    insert into public.agg_threads(request_id, provider_id) values (p_request, p_provider);
  end if;
  insert into public.agg_messages(request_id, provider_id, from_client, body, at) values (p_request, p_provider, s = 'client', b, clock_timestamp());
  update public.agg_threads set last_at = clock_timestamp(), client_read_at = case when s = 'client' then clock_timestamp() else client_read_at end, provider_read_at = case when s = 'provider' then clock_timestamp() else provider_read_at end where request_id = p_request and provider_id = p_provider;
  tgt := case when s = 'client' then (select user_id from public.agg_providers where id = p_provider) else r.client_id end;
  if not exists (select 1 from public.agg_notifications where user_id = tgt and kind = 'mesaj' and read_at is null and link = '#/mesaje/' || p_request || '/' || p_provider) then
    perform private.agg_notify(tgt, 'mesaj', 'Mesaj nou de la ' || case when s = 'client' then 'client' else (select name from public.agg_providers where id = p_provider) end, left(b, 120), '#/mesaje/' || p_request || '/' || p_provider); end if;
end $$;

create or replace function private.agg_recalc(o public.agg_orders) returns numeric language plpgsql immutable set search_path = '' as $$
declare t jsonb := o.terms; q numeric; net numeric; mat numeric := (t->>'material_ron')::numeric; tr numeric := (t->>'transport_ron')::numeric;
begin
  if t->>'recalc_mode' = 'fix' or o.qty_delivered is null then return o.total_est_ron; end if;
  q := o.qty_delivered;
  if q > o.qty_est * (1 + (t->>'tolerance_pct')::numeric / 100) and not o.qty_over_ok then q := round(o.qty_est * (1 + (t->>'tolerance_pct')::numeric / 100), 2); end if;
  if t->>'material_unit_ron' is not null then mat := round((t->>'material_unit_ron')::numeric * q, 2); end if;
  if t->>'transport_basis' = 'tona' and coalesce(t->>'price_unit', 't') = 't' or t->>'transport_basis' = 'mc' and coalesce(t->>'price_unit', 'm3') = 'm3' then tr := round((t->>'transport_rate_ron')::numeric * q, 2); end if;
  -- pomparea, staționarea, manopera și utilajele nu depind de cântar
  net := mat + tr + coalesce((t->>'pump_ron')::numeric, 0) + coalesce((t->>'standby_ron')::numeric, 0) + coalesce((t->>'labor_ron')::numeric, 0) + coalesce((t->>'equipment_ron')::numeric, 0);
  return round(case when t->>'vat_mode' = 'exclus' then net * (1 + (t->>'vat_rate')::numeric / 100) else net end, 2);
end $$;

create or replace function public.agg_get_order(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.agg_orders; s text; r public.agg_requests; v public.agg_providers;
begin
  select * into o from public.agg_orders where id = p_id; s := private.agg_order_role(o);
  if o.id is null or s is null then return null; end if;
  select * into r from public.agg_requests where id = o.request_id; select * into v from public.agg_providers where id = o.provider_id;
  return to_jsonb(o) - 'client_id' - case when s = 'client' then 'commission_value' else '' end - case when s = 'client' then 'commission_ron' else '' end || jsonb_build_object('role', s, 'request', private.agg_request_json(r), 'provider', private.agg_provider_card(v),
    'provider_contact', jsonb_build_object('name', v.contact_name, 'phone', v.phone, 'cui', v.cui, 'address', v.address, 'locality', v.locality, 'county', v.county, 'lat', v.lat, 'lng', v.lng),
    -- datele clientului: doar părțile comenzii, doar cât comanda e în derulare (sau pentru documente, denumirea firmei)
    'client_contact', case when s <> 'provider' or o.status not in ('finalizat','anulat') then (select to_jsonb(q) - 'request_id' from public.agg_request_private q where q.request_id = r.id) end,
    'client_company', case when r.client_kind = 'pj' then (select jsonb_build_object('name', m.company_name, 'cui', m.cui) from public.agg_members m where m.user_id = o.client_id) end,
    'pin', case when s = 'client' and o.status not in ('livrat','finalizat','anulat') then (select pin from public.agg_order_pins where order_id = o.id) end,
    'payment', (select jsonb_build_object('method', y.method, 'name', pm.name, 'amount_ron', y.amount_ron, 'status', y.status, 'paid_at', y.paid_at) from public.agg_payments y join public.agg_payment_methods pm on pm.code = y.method where y.order_id = o.id order by y.created_at desc limit 1),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('event', e.event, 'by', e.by_role, 'note', e.note, 'at', e.at) order by e.id), '[]') from public.agg_order_events e where e.order_id = o.id),
    'deliveries', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'day', d.day, 'from', to_char(d.time_from, 'HH24:MI'), 'to', to_char(d.time_to, 'HH24:MI'), 'qty', d.qty, 'qty_delivered', d.qty_delivered, 'vehicle', d.vehicle, 'status', d.status) order by d.day, d.time_from nulls last, d.seq), '[]') from public.agg_deliveries d where d.order_id = o.id),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', f.kind, 'path', f.path, 'name', f.name, 'by', f.by_role, 'at', f.at) order by f.id), '[]') from public.agg_order_files f where f.order_id = o.id),
    'review', (select jsonb_build_object('rating', w.rating, 'comment', w.comment) from public.agg_reviews w where w.order_id = o.id));
end $$;

create or replace function public.agg_my_orders() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'covers', o.covers, 'flow', o.flow, 'role', case when o.client_id = auth.uid() then 'client' else 'provider' end, 'provider', v.name, 'total_ron', coalesce(o.total_final_ron, o.total_est_ron), 'created_at', o.created_at, 'request', private.agg_request_json(r), 'reviewed', exists (select 1 from public.agg_reviews w where w.order_id = o.id)) order by o.created_at desc), '[]')
  from public.agg_orders o join public.agg_providers v on v.id = o.provider_id join public.agg_requests r on r.id = o.request_id where auth.uid() in (o.client_id, v.user_id)
$$;

create or replace function public.agg_order_action(p_id uuid, p_action text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_orders; s text; pu uuid; why text; tgt uuid; st text; msg text; pin public.agg_order_pins; q numeric; t text;
begin
  select * into o from public.agg_orders where id = p_id for update; s := private.agg_order_role(o);
  if o.id is null or s is null or s = 'admin' then raise exception 'Comanda nu există.' using errcode = '42501'; end if;
  select user_id into pu from public.agg_providers where id = o.provider_id;
  tgt := case when s = 'client' then pu else o.client_id end; st := o.status;
  case p_action
  when 'confirma' then if s <> 'provider' or st <> 'oferta_acceptata' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'confirmata'; msg := 'Furnizorul a confirmat comanda';
  when 'incepe' then if s <> 'provider' or st <> 'confirmata' or o.flow <> 'lucrare' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'in_executie'; msg := 'Lucrarea a început';
  when 'incarcare' then if s <> 'provider' or st <> 'confirmata' or o.flow = 'lucrare' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'incarcare'; msg := 'Comanda ta se încarcă';
  when 'transport' then if s <> 'provider' or st <> 'incarcare' or o.flow <> 'livrare' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'in_transport'; msg := 'Marfa este în drum spre tine';
  when 'cantitate' then
    if s <> 'provider' or st not in ('incarcare','in_transport','in_executie','livrat') or o.qty_est is null or exists (select 1 from public.agg_payments where order_id = o.id and status = 'incasata') then raise exception 'Cantitatea nu mai poate fi modificată.'; end if;
    q := private.agg_num(p, 'qty', 'cantitatea livrată', 0.01, 100000, true);
    update public.agg_orders set qty_delivered = q, qty_over_ok = false, qty_over = (o.terms->>'recalc_mode') = 'real' and q > o.qty_est * (1 + (o.terms->>'tolerance_pct')::numeric / 100) where id = o.id returning * into o;
    perform private.agg_sync_money(o.id); msg := case when o.qty_over then 'Cantitatea depășește toleranța: ai nevoie să decizi' else 'Cantitatea cântărită a fost înregistrată' end; why := q || ' ' || coalesce(o.qty_unit, '');
  when 'accepta_diferenta' then if s <> 'client' or not o.qty_over or o.qty_over_ok or st in ('finalizat','anulat') then raise exception 'Nu există o diferență de aprobat.'; end if;
    update public.agg_orders set qty_over_ok = true where id = o.id; perform private.agg_sync_money(o.id); msg := 'Clientul a acceptat cantitatea suplimentară';
  when 'livrat_pin', 'livrat_client' then
    if not (st = 'in_transport' or st = 'incarcare' and o.flow = 'ridicare' or st = 'in_executie') then raise exception 'Confirmarea se face după ce livrarea sau lucrarea a început.'; end if;
    if p_action = 'livrat_client' then if s <> 'client' then raise exception 'Doar clientul confirmă din aplicație.' using errcode = '42501'; end if;
    else
      if s <> 'provider' then raise exception 'PIN-ul îl introduce furnizorul sau șoferul.' using errcode = '42501'; end if;
      select * into pin from public.agg_order_pins where order_id = o.id for update;
      if pin.tries >= 5 then return jsonb_build_object('ok', false, 'message', 'Prea multe încercări greșite. Clientul poate confirma livrarea din aplicație.'); end if;
      if pin.pin is distinct from regexp_replace(coalesce(p->>'pin', ''), '\s', '', 'g') then update public.agg_order_pins set tries = tries + 1 where order_id = o.id; return jsonb_build_object('ok', false, 'message', 'PIN greșit. Încercări rămase: ' || (4 - pin.tries) || '.'); end if;
    end if;
    st := 'livrat'; msg := 'Livrarea a fost confirmată'; update public.agg_orders set delivered_at = now(), delivered_by = case when p_action = 'livrat_pin' then 'pin' else 'client' end where id = o.id; perform private.agg_sync_money(o.id);
  when 'plata_primita' then if s <> 'provider' or st not in ('livrat','confirmata','incarcare','in_transport','in_executie') then raise exception 'Acțiune nepermisă în acest stadiu.'; end if;
    update public.agg_payments set status = 'incasata', paid_at = now() where order_id = o.id and status = 'in_asteptare'; if not found then raise exception 'Plata este deja înregistrată.'; end if; msg := 'Furnizorul a confirmat încasarea plății';
  when 'finalizeaza' then
    if st <> 'livrat' then raise exception 'Comanda se finalizează după livrare.'; end if;
    if s = 'provider' and o.delivered_at > now() - interval '3 days' then raise exception 'Clientul are 3 zile să verifice livrarea; apoi poți finaliza tu.'; end if;
    st := 'finalizat'; msg := 'Comanda a fost finalizată'; update public.agg_orders set finalized_at = now() where id = o.id;
  when 'anuleaza' then if st not in ('oferta_acceptata','confirmata') then raise exception 'Comanda nu mai poate fi anulată. Deschide o dispută dacă este o problemă.'; end if;
    why := private.agg_txt(p, 'reason', 'motivul anulării', 500, true); st := 'anulat'; msg := 'Comanda a fost anulată';
    update public.agg_orders set cancel_reason = why, cancelled_by = s where id = o.id; update public.agg_payments set status = 'anulata' where order_id = o.id and status = 'in_asteptare';
    update public.agg_offers set status = case when s = 'provider' then 'retrasa' else 'respinsa' end where id = o.offer_id;
    -- renunțarea furnizorului redeschide cererea, dacă termenul nu a trecut; ofertele neacceptate redevin active
    if s = 'provider' then update public.agg_orders set status = 'anulat' where id = o.id; update public.agg_requests set status = 'oferte_primite' where id = o.request_id; update public.agg_offers set status = 'activa' where request_id = o.request_id and status = 'neacceptata' and covers <@ private.agg_open_needs(o.request_id);
    else update public.agg_requests set status = case when exists (select 1 from public.agg_orders z where z.request_id = o.request_id and z.id <> o.id and z.status <> 'anulat') then 'oferte_primite' else 'anulata' end where id = o.request_id; end if;
  when 'disputa' then if st not in ('confirmata','incarcare','in_transport','in_executie','livrat') then raise exception 'Nu poți deschide o dispută în acest stadiu.'; end if;
    why := private.agg_txt(p, 'reason', 'motivul disputei', 1000, true); st := 'in_disputa'; msg := 'S-a deschis o dispută pe comandă'; update public.agg_orders set dispute_reason = why, status_before = o.status where id = o.id;
    perform private.agg_notify(a.id, 'admin', 'Dispută nouă: comanda ' || o.number, why, '#/admin/comenzi') from public.profiles a where a.is_admin;
  else raise exception 'Acțiune necunoscută.'; end case;
  if st <> o.status then update public.agg_orders set status = st where id = o.id; end if;
  t := case when st <> o.status then st else p_action end; perform private.agg_event(o.id, t, s, why);
  perform private.agg_notify(tgt, case when st in ('livrat','finalizat') and st <> o.status then 'livrare' else 'comanda' end, msg, 'Comanda ' || o.number || coalesce(' · ' || why, ''), '#/comanda/' || o.id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.agg_admin_stats(p_days int default 90) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 3650)));
begin
  perform private.agg_assert_admin();
  return jsonb_build_object(
    'members', (select count(*) from public.agg_members), 'suppliers', (select count(*) from public.agg_providers where active and is_supplier), 'services', (select count(*) from public.agg_providers where active and services <> '{}'), 'plants', (select count(*) from public.agg_plants), 'transporters', (select count(*) from public.agg_providers where active and is_transporter),
    'to_verify', (select count(*) from public.agg_providers where active and (is_supplier and not supplier_verified or is_transporter and not transporter_verified or services <> '{}' and not services_verified)),
    'requests', (select count(*) from public.agg_requests where created_at > since), 'offers', (select count(*) from public.agg_offers where created_at > since),
    'orders', (select count(*) from public.agg_orders where created_at > since and status <> 'anulat'), 'disputes', (select count(*) from public.agg_orders where status = 'in_disputa'), 'flags', (select count(*) from public.agg_flags where not resolved),
    'trash', (select count(*) from public.agg_file_trash),
    'value_ron', (select coalesce(sum(coalesce(total_final_ron, total_est_ron)), 0) from public.agg_orders where created_at > since and status in ('livrat','finalizat')),
    'commission_ron', (select coalesce(sum(commission_ron), 0) from public.agg_orders where created_at > since and status = 'finalizat'),
    'materials', (select coalesce(jsonb_agg(x order by x.name, x.unit), '[]') from (select c.name, o.qty_unit as unit, sum(coalesce(o.qty_delivered, o.qty_est)) as qty, count(*) as orders from public.agg_orders o join public.agg_requests r on r.id = o.request_id join public.agg_categories c on c.slug = r.category
        where o.created_at > since and o.status in ('livrat','finalizat') and o.terms->>'material_unit_ron' is not null group by 1, 2) x),
    'places', (select coalesce(jsonb_agg(x order by x.requests desc, x.county), '[]') from (select r.county, r.locality, count(*) as requests, count(o.id) as orders, coalesce(sum(coalesce(o.total_final_ron, o.total_est_ron)) filter (where o.status in ('livrat','finalizat')), 0) as value_ron
        from public.agg_requests r left join public.agg_orders o on o.request_id = r.id and o.status <> 'anulat' where r.created_at > since group by 1, 2 order by 3 desc limit 300) x));
end $$;

create or replace function public.agg_admin_list(p_kind text, p_q text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || replace(replace(coalesce(btrim(p_q), ''), '%', ''), '_', '') || '%';
begin
  perform private.agg_assert_admin();
  return coalesce(case p_kind
    when 'firme' then (select jsonb_agg(x order by x.todo desc, x.created_at desc) from (select v.id, v.user_id, v.name, v.cui, v.reg_com, v.county, v.locality, v.phone, v.is_supplier, v.is_transporter, v.own_transport, v.supplier_kinds, v.supplier_verified, v.transporter_verified, v.services, v.services_verified, (select coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name, 'certificates', s.certificates, 'docs', s.docs)), '[]') from public.agg_plants s where s.provider_id = v.id) as plants, v.verification_note, v.subscription_until, v.created_at, m.suspended,
        (v.is_supplier and not v.supplier_verified or v.is_transporter and not v.transporter_verified or v.services <> '{}' and not v.services_verified) as todo, (select c.cui_verified from public.companies c where c.id = v.company_id) as cui_verified from public.agg_providers v left join public.agg_members m on m.user_id = v.user_id where v.active and (v.name ilike q or v.cui ilike q or v.locality ilike q) limit 200) x)
    when 'utilizatori' then (select jsonb_agg(x order by x.created_at desc) from (select m.user_id as id, u.email, m.contact_name, m.phone, m.company_name, m.is_client_pf, m.is_client_pj, m.suspended, m.suspended_reason, m.created_at, v.name as provider, (select count(*) from public.agg_requests r where r.client_id = m.user_id) as requests
        from public.agg_members m join auth.users u on u.id = m.user_id left join public.agg_providers v on v.user_id = m.user_id where u.email ilike q or m.contact_name ilike q or v.name ilike q or m.company_name ilike q order by m.created_at desc limit 200) x)
    when 'cereri' then (select jsonb_agg(x.j order by x.created_at desc) from (select private.agg_request_json(r) || jsonb_build_object('offers', (select count(*) from public.agg_offers o where o.request_id = r.id)) as j, r.created_at from public.agg_requests r where r.locality ilike q or r.category ilike q order by r.created_at desc limit 200) x)
    when 'comenzi' then (select jsonb_agg(x order by x.status = 'in_disputa' desc, x.created_at desc) from (select o.id, o.number, o.status, o.dispute_reason, o.created_at, coalesce(o.total_final_ron, o.total_est_ron) as total_ron, o.commission_ron, v.name as provider, r.locality, r.county, r.category from public.agg_orders o join public.agg_providers v on v.id = o.provider_id join public.agg_requests r on r.id = o.request_id
        where v.name ilike q or r.locality ilike q or o.number::text ilike q order by o.status = 'in_disputa' desc, o.created_at desc limit 200) x)
    when 'recenzii' then (select jsonb_agg(x order by x.at desc) from (select w.id, w.rating, w.comment, w.hidden, w.at, v.name as provider from public.agg_reviews w join public.agg_providers v on v.id = w.provider_id where v.name ilike q or w.comment ilike q or q = '%%' order by w.at desc limit 200) x)
    when 'semnale' then (select jsonb_agg(x order by x.at desc) from (select f.id, f.kind, f.details, f.at, v.name as provider, o.request_id from public.agg_flags f left join public.agg_providers v on v.id = f.provider_id left join public.agg_offers o on o.id = f.offer_id where not f.resolved limit 200) x)
    when 'setari' then jsonb_build_object('config', (select to_jsonb(c) - 'id' from public.agg_config c), 'payments', (select jsonb_agg(to_jsonb(m) order by m.sort) from public.agg_payment_methods m), 'categories', (select jsonb_agg(to_jsonb(c) order by c.sort) from public.agg_categories c), 'granulations', (select jsonb_agg(to_jsonb(g) order by g.category nulls first, g.sort) from public.agg_granulations g))
    when 'fisiere' then (select jsonb_agg(jsonb_build_object('path', path, 'bucket', bucket)) from (select * from public.agg_file_trash order by at limit 500) z)
  end, '[]');
end $$;

create or replace function public.agg_admin_set(p_kind text, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare t uuid; o public.agg_orders; st text; note text; n int;
begin
  perform private.agg_assert_admin();
  case p_kind
  when 'verifica' then   -- rol: furnizor | transportator | servicii
    update public.agg_providers set supplier_verified = case when p->>'role' = 'furnizor' then is_supplier and (p->>'ok')::boolean else supplier_verified end, transporter_verified = case when p->>'role' = 'transportator' then is_transporter and (p->>'ok')::boolean else transporter_verified end, services_verified = case when p->>'role' = 'servicii' then services <> '{}' and (p->>'ok')::boolean else services_verified end,
      verified_at = now(), verification_note = private.agg_txt(p, 'note', 'notă', 500) where id = (p->>'id')::uuid returning user_id into t;
    perform private.agg_notify(t, 'comanda', case when (p->>'ok')::boolean then 'Firma ta a fost verificată' else 'Verificarea firmei a fost respinsă' end, p->>'note', '#/firma-mea');
  when 'abonament' then update public.agg_providers set subscription_until = nullif(p->>'until', '')::date where id = (p->>'id')::uuid;
  when 'suspenda' then
    if exists (select 1 from public.profiles where id = (p->>'id')::uuid and is_admin) then raise exception 'Nu poți suspenda un administrator.'; end if;
    update public.agg_members set suspended = (p->>'on')::boolean, suspended_reason = case when (p->>'on')::boolean then private.agg_txt(p, 'reason', 'motiv', 300, true) end where user_id = (p->>'id')::uuid;
    if (p->>'on')::boolean then
      update public.agg_offers f set status = 'retrasa' from public.agg_providers v where v.id = f.provider_id and v.user_id = (p->>'id')::uuid and f.status = 'activa';
      update public.agg_requests set status = 'anulata' where client_id = (p->>'id')::uuid and status in ('publicata','oferte_primite'); end if;
  when 'cerere_anuleaza' then update public.agg_requests set status = 'anulata' where id = (p->>'id')::uuid and status in ('publicata','oferte_primite'); update public.agg_offers set status = 'neacceptata' where request_id = (p->>'id')::uuid and status = 'activa';
  when 'disputa' then
    select * into o from public.agg_orders where id = (p->>'id')::uuid for update; if o.status is distinct from 'in_disputa' then raise exception 'Comanda nu este în dispută.'; end if;
    st := private.agg_pick(p, 'status', 'rezoluție', array['reia','finalizat','anulat']); note := private.agg_txt(p, 'note', 'explicația deciziei', 1000, true); if st = 'reia' then st := o.status_before; end if;
    update public.agg_orders set status = st, finalized_at = case when st = 'finalizat' then now() end, delivered_by = case when st = 'finalizat' then coalesce(delivered_by, 'admin') else delivered_by end where id = o.id;
    if st = 'anulat' then update public.agg_payments set status = 'anulata' where order_id = o.id and status = 'in_asteptare'; update public.agg_requests set status = case when exists (select 1 from public.agg_orders z where z.request_id = o.request_id and z.id <> o.id and z.status <> 'anulat') then 'acceptata' else 'anulata' end where id = o.request_id; end if;
    perform private.agg_event(o.id, st, 'admin', note); perform private.agg_notify(x, 'comanda', 'Disputa a fost soluționată', note, '#/comanda/' || o.id) from unnest(array[o.client_id, (select user_id from public.agg_providers where id = o.provider_id)]) x where x is not null;
  when 'recenzie' then update public.agg_reviews set hidden = (p->>'hidden')::boolean where id = (p->>'id')::uuid;
  when 'semnal' then update public.agg_flags set resolved = true where id = (p->>'id')::bigint;
  when 'config' then update public.agg_config set commission_mode = private.agg_pick(p, 'commission_mode', 'tip comision', array['procent','fix','abonament']), commission_pct = private.agg_num(p, 'commission_pct', 'comision procentual', 0, 30, true), commission_fixed_ron = private.agg_num(p, 'commission_fixed_ron', 'comision fix', 0, 10000, true),
      subscription_ron = private.agg_num(p, 'subscription_ron', 'abonament', 0, 100000, true), vat_rate = private.agg_num(p, 'vat_rate', 'cota TVA', 0, 40, true), require_verified = coalesce((p->>'require_verified')::boolean, false), road_factor = coalesce(private.agg_num(p, 'road_factor', 'factor de drum', 1, 3), road_factor), truck_speed_kmh = coalesce(private.agg_num(p, 'truck_speed_kmh', 'viteză medie', 10, 90), truck_speed_kmh), updated_at = now();
  when 'plata' then
    if (p->>'enabled')::boolean and (select needs_processor from public.agg_payment_methods where code = p->>'code') then raise exception 'Metoda cere integrarea unui procesator de plăți autorizat și nu poate fi activată încă.'; end if;
    update public.agg_payment_methods set enabled = (p->>'enabled')::boolean, max_pf_ron = private.agg_num(p, 'max_pf_ron', 'plafon persoane fizice', 0, 9999999), max_pj_ron = private.agg_num(p, 'max_pj_ron', 'plafon firme', 0, 9999999) where code = p->>'code';
  when 'categorie' then
    if coalesce(p->>'slug', '') !~ '^[a-z0-9-]{2,60}$' then raise exception 'Denumire invalidă.' using errcode = '22023'; end if;
    insert into public.agg_categories(slug, name, description, active, section, density, time_critical) values (p->>'slug', private.agg_txt(p, 'name', 'denumire', 80, true), private.agg_txt(p, 'description', 'descriere', 300), coalesce((p->>'active')::boolean, true), private.agg_pick(p, 'section', 'secțiune', array['agregate','beton','asfalt','utilaje'], 'agregate'), private.agg_num(p, 'density', 'densitate', 0.1, 5), coalesce((p->>'time_critical')::boolean, false))
      on conflict (slug) do update set density = case when p ? 'density' then excluded.density else public.agg_categories.density end, time_critical = case when p ? 'time_critical' then excluded.time_critical else public.agg_categories.time_critical end, name = excluded.name, description = coalesce(excluded.description, public.agg_categories.description), active = excluded.active;
  when 'granulatie' then
    if nullif(p->>'id', '') is not null then update public.agg_granulations set active = coalesce((p->>'active')::boolean, active), density = case when p ? 'density' then private.agg_num(p, 'density', 'densitate', 0.1, 5) else density end where id = (p->>'id')::bigint;
    else insert into public.agg_granulations(category, label, density) values (nullif(p->>'category', ''), private.agg_txt(p, 'label', 'denumire', 40, true), private.agg_num(p, 'density', 'densitate', 0.1, 5)) on conflict do nothing; end if;
  when 'fisiere_sterse' then delete from public.agg_file_trash where path in (select jsonb_array_elements_text(p->'paths'));
  else raise exception 'Operație necunoscută.'; end case;
  insert into public.audit_log(actor, op, tbl, row_id, new_data) values (auth.uid(), 'UPDATE', 'agg_admin:' || p_kind, coalesce(p->>'id', p->>'code', p->>'slug'), p - 'reason' - 'note' - 'paths');
end $$;

create or replace function private.agg_on_user_delete() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  select * into v from public.agg_providers where user_id = old.id;
  insert into public.agg_file_trash(path, bucket) select f.path, 'agg-files' from public.agg_order_files f where split_part(f.path, '/', 1) = old.id::text
    union select x, 'agg-files' from public.agg_request_private q join public.agg_requests r on r.id = q.request_id, unnest(q.photos) x where r.client_id = old.id
    union select x, 'agg-files' from public.agg_offers o, unnest(o.docs) x where o.provider_id = v.id union select x, 'agg-files' from public.agg_plants s, unnest(s.docs) x where s.provider_id = v.id union select x, 'agg-public' from unnest(coalesce(v.photos, '{}')) x on conflict do nothing;
  update public.agg_request_private q set address = 'șters', pickup_address = null, contact_name = 'Cont șters', phone = '-', photos = '{}', lat = r.lat_approx, lng = r.lng_approx from public.agg_requests r where r.id = q.request_id and r.client_id = old.id;
  update public.agg_requests set notes = null, unload_conditions = null, status = case when status in ('publicata','oferte_primite') then 'anulata' else status end where client_id = old.id;
  delete from public.agg_messages m using public.agg_requests r where r.id = m.request_id and (r.client_id = old.id and m.from_client or m.provider_id = v.id and not m.from_client);
  update public.agg_reviews set comment = null where client_id = old.id;
  delete from public.agg_order_files where split_part(path, '/', 1) = old.id::text;
  if v.id is not null then
    update public.agg_offers set status = 'retrasa' where provider_id = v.id and status = 'activa'; update public.agg_offers set docs = '{}', notes = null where provider_id = v.id;
    update public.agg_offers set tech_notes = null where provider_id = v.id; delete from public.agg_plants where provider_id = v.id;
    delete from public.agg_products where provider_id = v.id; delete from public.agg_vehicles where provider_id = v.id;
    update public.agg_providers set active = false, name = 'Cont șters', cui = null, reg_com = null, address = null, phone = '000000', contact_name = null, description = null, schedule = null, photos = '{}', verification_note = null, supplier_verified = false, services_verified = false, transporter_verified = false where id = v.id;
  end if;
  return old;
end $$;

-- ---------- drepturi ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'agg\_%' and n.nspname in ('public','private') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.nspname = 'public' and f.proname in ('agg_meta','agg_list_requests','agg_list_providers','agg_get_provider','agg_market','agg_get_request','agg_map','agg_count_eligible') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
  grant execute on function private.agg_can_read_file(text) to authenticated;
end $$;
