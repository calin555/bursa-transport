-- Agregate: al patrulea rol, „Utilaje și servicii” (EQUIPMENT), separat de transportatori.
-- * utilaje noi (miniexcavator, buldoexcavator, buldozer, încărcător frontal, macara) și câmpuri pe tip (agg_vehicles.specs),
--   cost de mobilizare, rază de lucru, locul utilajului, disponibil de la; tarif pe oră / zi / m² / m³ / lucrare;
-- * categoriile de cerere din secțiunea „utilaje” se împart în închiriere și lucrări (agg_categories.service);
-- * rolul: CARRIER = transportator; EQUIPMENT = firmă cu servicii (utilaje, pompare, asfaltare). Aceeași firmă (același CUI
--   verificat) poate avea toate rolurile; agg_add_role adaugă un rol firmei existente, fără cont nou;
-- * notificări și filtre geografice după utilajele potrivite și raza lor (private.agg_reach_km).
-- Datele existente rămân: utilajele înscrise la transportatori nu se mută și nu se șterg; se reclasifică la cerere.

alter table public.agg_categories add column if not exists service text check (service in ('inchiriere','lucrare'));
update public.agg_categories set service = 'inchiriere' where section = 'utilaje' and service is null;
insert into public.agg_categories(slug, name, sort, section, density, time_critical, description, service) values
  ('miniexcavator','Miniexcavator',432,'utilaje',null,false,'Săpături în curți, spații înguste și șanțuri.','inchiriere'),
  ('buldoexcavator','Buldoexcavator',434,'utilaje',null,false,'Săpat, încărcat și nivelat cu un singur utilaj.','inchiriere'),
  ('buldozer','Buldozer',436,'utilaje',null,false,'Împingerea și nivelarea pământului pe suprafețe mari.','inchiriere'),
  ('incarcator-frontal','Încărcător frontal',438,'utilaje',null,false,'Încărcarea materialelor în vrac, manipulare pe șantier.','inchiriere'),
  ('macara','Macara',440,'utilaje',null,false,'Ridicarea și montarea elementelor grele.','inchiriere'),
  ('sapaturi','Săpături și fundații',500,'utilaje',null,false,'Fundații, șanțuri, bazine, gropi pentru fose.','lucrare'),
  ('terasamente','Terasamente și nivelări',510,'utilaje',null,false,'Decopertare, nivelare, umpluturi compactate.','lucrare'),
  ('demolari','Demolări',520,'utilaje',null,false,'Demolarea construcțiilor și încărcarea molozului.','lucrare'),
  ('drumuri-platforme','Drumuri și platforme',530,'utilaje',null,false,'Drumuri de acces, parcări și platforme din piatră sau asfalt.','lucrare'),
  ('alte-lucrari','Alte lucrări cu utilaje',540,'utilaje',null,false,'Descrie lucrarea, iar prestatorii îți spun ce utilaj trebuie.','lucrare')
on conflict (slug) do nothing;

alter table public.agg_vehicles drop constraint agg_vehicles_kind_check, add constraint agg_vehicles_kind_check check (kind in ('basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera',
    'pompa','finisor','compactor','excavator','miniexcavator','buldoexcavator','buldozer','incarcator','macara')),
  drop constraint agg_vehicles_rate_basis_check, add constraint agg_vehicles_rate_basis_check check (rate_basis in ('cursa','km','tona','mc','ora','zi','m2','lucrare')),
  add column if not exists specs jsonb not null default '{}' check (jsonb_typeof(specs) = 'object'),
  add column if not exists mobilization_ron numeric(10,2) check (mobilization_ron >= 0 and mobilization_ron <= 999999),
  add column if not exists radius_km int check (radius_km between 1 and 500),
  add column if not exists lat double precision check (lat between 43.5 and 48.4), add column if not exists lng double precision check (lng between 20.1 and 29.9),
  add column if not exists available_from date;
alter table public.agg_requests drop constraint agg_requests_unit_check, add constraint agg_requests_unit_check check (unit in ('t','m3','curse','ore','zile','m2','lucrare'));

create or replace function private.agg_is_machine(k text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(k = any(array['pompa','finisor','compactor','excavator','miniexcavator','buldoexcavator','buldozer','incarcator','macara']), false)
$$;
-- ce utilaje acoperă o categorie de cerere (închirierea: tipul exact; lucrările: utilajele obișnuite pentru ele; altele: orice utilaj)
create or replace function private.agg_machine_kinds(p_cat text) returns text[] language sql immutable set search_path = '' as $$
  select case p_cat when 'pompa-beton' then array['pompa'] when 'finisor-asfalt' then array['finisor'] when 'compactor' then array['compactor'] when 'excavator' then array['excavator']
    when 'miniexcavator' then array['miniexcavator'] when 'buldoexcavator' then array['buldoexcavator'] when 'buldozer' then array['buldozer'] when 'incarcator-frontal' then array['incarcator'] when 'macara' then array['macara']
    when 'sapaturi' then array['excavator','miniexcavator','buldoexcavator'] when 'terasamente' then array['buldozer','incarcator','compactor','excavator','buldoexcavator']
    when 'demolari' then array['excavator','miniexcavator','buldoexcavator','incarcator'] when 'drumuri-platforme' then array['buldozer','compactor','finisor','incarcator','buldoexcavator']
    else array['pompa','finisor','compactor','excavator','miniexcavator','buldoexcavator','buldozer','incarcator','macara'] end
$$;
-- câmpurile utilajului, pe tip: doar cele cunoscute, cu limite; la utilajele noi greutatea e obligatorie la terasamente, capacitatea
-- la macarale și lățimea la finisoare. Utilajele existente (și cele reclasificate din flotă) se pot salva și fără ele, până le completezi.
create or replace function private.agg_machine_specs(k text, sp jsonb, req boolean default true) returns jsonb language plpgsql stable set search_path = '' as $$
declare dig boolean := k in ('excavator','miniexcavator','buldoexcavator');
begin
  if jsonb_typeof(sp) is distinct from 'object' then sp := '{}'; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'brand', private.agg_txt(sp, 'brand', 'marca', 40), 'model', private.agg_txt(sp, 'model', 'modelul', 60), 'year', round(private.agg_num(sp, 'year', 'anul fabricației', 1950, 2100)),
    'weight_t', private.agg_num(sp, 'weight_t', 'greutatea operațională', 0.3, 250, req and (dig or k in ('buldozer','incarcator','compactor'))),
    'bucket_m3', case when dig or k = 'incarcator' then private.agg_num(sp, 'bucket_m3', 'capacitatea cupei', 0.01, 15) end,
    'dig_depth_m', case when dig then private.agg_num(sp, 'dig_depth_m', 'adâncimea de săpare', 0.5, 30) end,
    'power_cp', case when dig or k in ('buldozer','incarcator') then round(private.agg_num(sp, 'power_cp', 'puterea', 5, 1500)) end,
    'blade_m', case when k = 'buldozer' then private.agg_num(sp, 'blade_m', 'lățimea lamei', 1, 8) end,
    'drum_m', case when k = 'compactor' then private.agg_num(sp, 'drum_m', 'lățimea cilindrului', 0.3, 3) end,
    'compactor_type', case when k = 'compactor' and nullif(sp->>'compactor_type', '') is not null then private.agg_pick(sp, 'compactor_type', 'tipul compactorului', array['cilindru','picior_oaie','pneuri','placa']) end,
    'flow_m3h', case when k = 'pompa' then private.agg_num(sp, 'flow_m3h', 'debitul pompei', 5, 300) end,
    'lift_t', case when k = 'macara' then private.agg_num(sp, 'lift_t', 'capacitatea de ridicare', 0.5, 1200, req) end,
    'reach_m', case when k = 'macara' then private.agg_num(sp, 'reach_m', 'lungimea brațului', 3, 150) end,
    'width_m', case when k = 'finisor' then private.agg_num(sp, 'width_m', 'lățimea de așternere', 0.5, 18, req) end));
end $$;
-- distanța (km) până la firmă, dacă cererea e în raza ei; null = în afara razei.
-- utilaje: dacă firma și-a înscris utilajele, contează doar cele disponibile, de tipul potrivit, din raza lor de lucru
-- (raza clientului, dacă e mai mică); fără utilaje înscrise, sediul și raza de notificare, ca până acum.
create or replace function private.agg_reach_km(v public.agg_providers, p_cat text, p_section text, la double precision, ln double precision, p_radius numeric, p_notify int) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_section = 'utilaje' and exists (select 1 from public.agg_vehicles h where h.provider_id = v.id and private.agg_is_machine(h.kind)) then
      (select min(z.km) from (select private.agg_km(coalesce(h.lat, v.lat), coalesce(h.lng, v.lng), la, ln) as km, h.radius_km from public.agg_vehicles h
        where h.provider_id = v.id and h.available and h.kind = any(private.agg_machine_kinds(p_cat))) z
       where z.km <= case when z.radius_km is null then coalesce(p_radius, p_notify) else least(z.radius_km, coalesce(p_radius, z.radius_km)) end)
    else (select z.km from (select private.agg_near_km(v, p_section, la, ln) as km) z where z.km <= coalesce(p_radius, p_notify)) end
$$;
revoke all on function private.agg_is_machine(text), private.agg_machine_kinds(text), private.agg_machine_specs(text, jsonb, boolean), private.agg_reach_km(public.agg_providers, text, text, double precision, double precision, numeric, int) from public, anon, authenticated;

create or replace function private.agg_roles(u uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when exists (select 1 from public.agg_members m where m.user_id = u and not m.suspended and (m.is_client_pf or m.is_client_pj)) then 'BUYER' end,
    case when v.active and v.is_supplier then 'SUPPLIER' end,
    case when v.active and v.is_transporter then 'CARRIER' end,
    case when v.active and cardinality(v.services) > 0 then 'EQUIPMENT' end], null)
  from (select 1) d left join lateral (
    select p.* from public.agg_providers p where p.user_id = u
    union all select p.* from public.agg_providers p join public.agg_provider_users pu on pu.provider_id = p.id where pu.user_id = u and pu.status = 'aprobat'
    limit 1) v on true
$$;
revoke all on function private.agg_roles(uuid) from public, anon, authenticated;

create or replace function public.agg_meta() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'description', description, 'section', section, 'service', service, 'time_critical', time_critical, 'density', density) order by sort, name) from public.agg_categories where active),
    'granulations', (select jsonb_agg(jsonb_build_object('category', category, 'label', label, 'density', density) order by sort, id) from public.agg_granulations where active),
    'payments', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'only_companies', only_companies, 'max_pf', max_pf_ron, 'max_pj', max_pj_ron, 'note', note) order by sort) from public.agg_payment_methods where enabled),
    'road_factor', (select road_factor from public.agg_config), 'truck_speed_kmh', (select truck_speed_kmh from public.agg_config), 'vat_rate', (select vat_rate from public.agg_config), 'require_verified', (select require_verified from public.agg_config))
$$;

create or replace function public.agg_save_vehicle(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid;
        k text := private.agg_pick(p, 'kind', 'tip vehicul', array['basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera','pompa','finisor','compactor','excavator','miniexcavator','buldoexcavator','buldozer','incarcator','macara']); pay numeric;
        mach boolean; rl text[] := private.agg_roles(auth.uid()); sp jsonb := '{}';
begin
  mach := private.agg_is_machine(k);
  -- utilajele țin de rolul „Utilaje și servicii” (și de stațiile care își declară pompele / finisoarele);
  -- vehiculele de transport, de transportatori, de furnizorii cu transport propriu și de stații (autobetoniere)
  if mach and not ('EQUIPMENT' = any(rl) or (k = 'pompa' and 'statie_betoane' = any(v.supplier_kinds)) or (k in ('finisor','compactor') and 'statie_asfalt' = any(v.supplier_kinds))) then
    raise exception 'Activează întâi rolul „Utilaje și servicii” pentru firmă.' using errcode = '42501';
  elsif not mach and not ('CARRIER' = any(rl) or v.own_transport or v.supplier_kinds && array['statie_betoane','statie_asfalt']) then
    raise exception 'Activează întâi rolul de transportator sau transportul propriu la datele firmei.' using errcode = '42501'; end if;
  -- sarcina utilă e obligatorie la camioane, volumul la autobetoniere, brațul la pompe; la utilaje, câmpurile tipului
  pay := private.agg_num(p, 'payload_t', 'sarcina utilă', 0.1, 60, not mach and k <> 'autobetoniera');
  if mach then sp := private.agg_machine_specs(k, p->'specs', r is null); end if;
  perform private.agg_num(p, 'volume_m3', 'volumul tobei', 0.1, 80, k = 'autobetoniera'); perform private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80, k = 'pompa');
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul vehiculului.' using errcode = '22023'; end if;
  if r is null then
    if (select count(*) from public.agg_vehicles where provider_id = v.id) >= 150 then raise exception 'Poți avea cel mult 150 de vehicule și utilaje.'; end if;
    insert into public.agg_vehicles(provider_id, kind, payload_t, county, locality) values (v.id, k, pay, p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true)) returning id into r;
  end if;
  update public.agg_vehicles set kind = k, label = private.agg_txt(p, 'label', 'denumire', 80),
    -- la reclasificarea în utilaj, sarcina și volumul rămân salvate (nu se pierde nimic dacă vehiculul revine la transport)
    payload_t = case when mach then payload_t else pay end, volume_m3 = case when mach then volume_m3 else private.agg_num(p, 'volume_m3', 'volumul benei', 0.1, 80) end,
    boom_m = case when k = 'pompa' then private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80) when mach then boom_m end, county = p->>'county', locality = private.agg_txt(p, 'locality', 'localitate', 80, true),
    available = coalesce((p->>'available')::boolean, true), rate_ron = private.agg_num(p, 'rate_ron', 'tarif', 0.01, 99999), rate_basis = case when mach then private.agg_pick(p, 'rate_basis', 'mod de tarifare', array['ora','zi','m2','mc','lucrare'], 'ora') else private.agg_pick(p, 'rate_basis', 'mod de tarifare', array['cursa','km','tona','mc','ora','zi'], 'cursa') end,
    photos = case when p ? 'photos' then private.agg_paths(p, 'photos', 6) else photos end,
    operator_included = case when p ? 'operator_included' then (p->>'operator_included')::boolean else operator_included end,
    fuel_included = case when p ? 'fuel_included' then (p->>'fuel_included')::boolean else fuel_included end,
    specs = case when mach then sp else specs end,
    mobilization_ron = case when p ? 'mobilization_ron' then private.agg_num(p, 'mobilization_ron', 'costul de mobilizare', 0, 999999) else mobilization_ron end,
    radius_km = case when p ? 'radius_km' then round(private.agg_num(p, 'radius_km', 'raza de lucru', 1, 500)) else radius_km end,
    lat = case when p ? 'lat' then private.agg_num(p, 'lat', 'latitudine', 43.5, 48.4) else lat end, lng = case when p ? 'lng' then private.agg_num(p, 'lng', 'longitudine', 20.1, 29.9) else lng end,
    available_from = case when not p ? 'available_from' then available_from when nullif(p->>'available_from', '') is null then null else private.agg_date(p, 'available_from', 'disponibil de la', 366) end, updated_at = now()
    where id = r and provider_id = v.id;
  if not found then raise exception 'Vehiculul nu există.'; end if;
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
    -- închiriere (ore / zile) sau executare de lucrare (paușal, m², m³, ore, zile); la lucrare descrierea e obligatorie
    sx := jsonb_build_object('service', coalesce(cat.service, 'inchiriere'), 'boom_m', private.agg_num(sp, 'boom_m', 'lungimea brațului', 5, 80), 'volume_m3', private.agg_num(sp, 'volume_m3', 'volumul de pompat', 0.5, 100000),
      'operator', coalesce((sp->>'operator')::boolean, true), 'fuel', case when jsonb_typeof(sp->'fuel') = 'boolean' then (sp->>'fuel')::boolean end, 'area_m2', private.agg_num(sp, 'area_m2', 'suprafața', 1, 1000000),
      'job', private.agg_txt(sp, 'job', 'descrierea lucrării', 500, cat.service = 'lucrare'));
    un := case when cat.service = 'lucrare' then private.agg_pick(p, 'unit', 'unitatea lucrării', array['lucrare','m2','m3','ore','zile'], 'lucrare') else private.agg_pick(p, 'unit', 'durata', array['ore','zile']) end;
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
  -- la utilaje contează utilajele potrivite și raza lor de lucru (private.agg_reach_km)
  for n in select z.user_id, z.km from (select v.user_id, private.agg_reach_km(v, cat.slug, cat.section, r.lat_approx, r.lng_approx, r.radius_km, mm.notify_radius_km) as km from public.agg_providers v join public.agg_members mm on mm.user_id = v.user_id
           where v.active and not mm.suspended and v.user_id <> u and private.agg_caps(v, cat.section, md) && r.needs) z where z.km is not null order by z.km limit 200 loop
    perform private.agg_notify(n.user_id, case when r.urgent then 'cerere_urgenta' else 'cerere_noua' end, case when r.urgent then 'Cerere urgentă: ' else 'Cerere nouă: ' end || what, loc || case when n.km < 1 then ' · la sub 1 km de tine' else ' · la circa ' || n.km || ' km de tine' end, '#/cerere/' || r.id);
  end loop;
  return r.id;
end $$;

create or replace function public.agg_count_eligible(p jsonb) returns int language plpgsql stable security definer set search_path = '' as $$
declare sec text := (select section from public.agg_categories where slug = p->>'category'); la double precision := round(private.agg_num(p, 'lat', 'latitudine', 40, 50, true), 2); ln double precision := round(private.agg_num(p, 'lng', 'longitudine', 15, 35, true), 2);
  rad numeric := private.agg_num(p, 'radius', 'rază', 1, 500); need text[] := private.agg_needs(p->>'mode', p->>'category', sec, coalesce((p->>'pump')::boolean, false));
begin
  return (select count(*) from public.agg_providers v join public.agg_members m on m.user_id = v.user_id where v.active and not m.suspended and v.user_id is distinct from auth.uid()
    and private.agg_caps(v, sec, p->>'mode') && need and private.agg_reach_km(v, p->>'category', sec, la, ln, rad, m.notify_radius_km) is not null);
end $$;

create or replace function public.agg_list_requests(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35);
  rad numeric := private.agg_num(p, 'radius', 'rază', 1, 1000); off int := coalesce(private.agg_num(p, 'offset', 'pagină', 0, 100000), 0);
  me public.agg_providers; nr int;
begin
  -- „doar ce pot acoperi cu utilajele mele”: tipul utilajului și raza lui de lucru
  if p->>'fit' = 'utilaje' and auth.uid() is not null then
    select v.* into me from public.agg_providers v where v.active and (v.user_id = auth.uid() or exists (select 1 from public.agg_provider_users pu where pu.provider_id = v.id and pu.user_id = auth.uid() and pu.status = 'aprobat')) limit 1;
    select notify_radius_km into nr from public.agg_members where user_id = auth.uid();
  end if;
  return (select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(j order by ord) filter (where ord > off and ord <= off + 20), '[]')) from (
    select private.agg_request_json(x.r) || jsonb_build_object('distance_km', x.km, 'offers', (select count(*) from public.agg_offers o where o.request_id = (x.r).id and o.status = 'activa')) as j,
      row_number() over (order by (x.r).urgent desc, case when p->>'sort' = 'distanta' then x.km end nulls last, (x.r).created_at desc) as ord
    from (select r, case when la is not null and ln is not null then private.agg_km(la, ln, r.lat_approx, r.lng_approx) end as km from public.agg_requests r
      where r.status in ('publicata','oferte_primite') and r.expires_at > now()
        and (nullif(p->>'category', '') is null or r.category = p->>'category') and (nullif(p->>'county', '') is null or r.county = p->>'county')
        and (nullif(p->>'section', '') is null or r.category in (select slug from public.agg_categories where section = p->>'section')) and (nullif(p->>'mode', '') is null or r.mode = p->>'mode') and (coalesce(p->>'urgent', '') <> 'true' or r.urgent)
        and (jsonb_typeof(p->'needs_any') is distinct from 'array' or r.needs && array(select jsonb_array_elements_text(p->'needs_any')))
        and (p->>'fit' is distinct from 'utilaje' or (me.id is not null and exists (select 1 from public.agg_vehicles h where h.provider_id = me.id and private.agg_is_machine(h.kind))
          and private.agg_reach_km(me, r.category, 'utilaje', r.lat_approx, r.lng_approx, null, coalesce(nr, me.radius_km)) is not null))) x
    where rad is null or x.km is null or x.km <= rad) y);
end $$;

-- adaugă un rol firmei existente (același CUI verificat, aceleași date ANAF și documente), fără cont nou; doar titularul contului firmei
create or replace function public.agg_add_role(p_role text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); v public.agg_providers;
begin
  select * into v from public.agg_providers where user_id = u and active;
  if v.id is null then raise exception 'Înscrie întâi firma.' using errcode = '42501'; end if;
  perform private.rate_limit('agg_rol', 30, interval '1 hour');
  if p_role = 'EQUIPMENT' then
    -- serviciul nou se verifică din nou de administrator, ca la salvarea datelor firmei
    update public.agg_providers set services_verified = services_verified and 'utilaje' = any(services), services = case when 'utilaje' = any(services) then services else services || 'utilaje'::text end, updated_at = now() where id = v.id;
  elsif p_role = 'CARRIER' then
    update public.agg_providers set transporter_verified = transporter_verified and is_transporter, is_transporter = true, updated_at = now() where id = v.id;
  else raise exception 'Acest rol se activează din datele firmei.' using errcode = '22023'; end if;
  return to_jsonb(private.agg_roles(u));
end $$;
revoke all on function public.agg_add_role(text) from public, anon; grant execute on function public.agg_add_role(text) to authenticated;
