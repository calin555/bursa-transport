-- =====================================================================================================
-- CargoExtra – corecții (review + audit de securitate). Migrația 20261214090000 e comisă și rămâne neschimbată.
--  1 tarife în formatul clientului · 2 incident pe comenzi livrate · 3 livrare cu incident deschis · 4 contor PIN resetat după preluare
--  + admin_extra_reset_pin · 5 detaliu colet (driver_verified, coloane explicite) · 6 coada admin include ascunse · 7 extra_track
--  (evenimente, expirare 30 zile) · 8 GDPR: ștergerea contului · 9 retenție 90 zile · 10 waypoints reconstruite pe server ·
--  11 view-uri pentru anon + nume afișat · 12 extra_ratings fără acces direct · 13 coordonate la nivel de localitate ·
--  14 oferte doar de la șoferi verificați · 15 validare promo · 16 reverificare la schimbarea numelui · 17 ordine blocări.
-- =====================================================================================================

-- ---------- 1. tarife: formatul folosit de client (doar dacă valoarea e încă seed-ul vechi) ----------
update private.app_settings set value =
  '{"documente":[5,10],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":60,"peste_30kg_pe_kg":1.5,"maxim":250}'::jsonb,
  updated_at = now()
where key = 'cargoextra_tariffs'
  and value = '{"documente":{"min":5,"max":10},"pana_la_5kg":{"min":10,"max":20},"5_15kg":{"min":20,"max":35},"15_30kg":{"min":35,"max":60},"biciclete":{"min":40,"max":70},"bagaje_mari":{"min":30,"max":50},"peste_30kg":{"baza":60,"eur_per_kg_peste_30":1.5,"max":250}}'::jsonb;

create or replace function private.extra_valid_tariffs(v jsonb) returns boolean language plpgsql immutable set search_path = public, private as $$
declare k text; e jsonb;
  bands text[] := array['documente','pana_5kg','intre_5_15kg','intre_15_30kg','biciclete','bagaje_mari'];
  scal text[] := array['peste_30kg_baza','peste_30kg_pe_kg','maxim'];
begin
  if jsonb_typeof(v) <> 'object' then return false; end if;
  for k, e in select key, value from jsonb_each(v) loop
    if k = any (bands) then
      if jsonb_typeof(e) <> 'array' then return false; end if;
      if jsonb_array_length(e) <> 2 then return false; end if;
      if jsonb_typeof(e -> 0) <> 'number' or jsonb_typeof(e -> 1) <> 'number' then return false; end if;
      if (e ->> 0)::numeric < 0 or (e ->> 0)::numeric > (e ->> 1)::numeric then return false; end if;
    elsif k = any (scal) then
      if jsonb_typeof(e) <> 'number' then return false; end if;
      if (e #>> '{}')::numeric < 0 then return false; end if;
    else
      return false;
    end if;
  end loop;
  return (select count(*) from jsonb_object_keys(v)) = array_length(bands, 1) + array_length(scal, 1);
exception when others then return false;
end $$;

-- 15. dată calendaristică reală (nu doar formă): '2026-02-31' e respinsă
create or replace function private.extra_valid_date(v jsonb) returns boolean language plpgsql immutable set search_path = public, private as $$
declare d date;
begin
  if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  d := (v #>> '{}')::date;
  return d is not null and to_char(d, 'YYYY-MM-DD') = (v #>> '{}');
exception when others then return false;
end $$;

-- ---------- 10. waypoints reconstruite pe server (doar name, country, lat, lon) ----------
create or replace function private.extra_clean_waypoints(p_wp jsonb) returns jsonb language plpgsql immutable set search_path = public, private as $$
declare e jsonb; res jsonb := '[]'::jsonb; nm text; co text; la float8; lo float8;
begin
  if p_wp is null or jsonb_typeof(p_wp) <> 'array' or jsonb_array_length(p_wp) not between 2 and 12 then
    raise exception 'Localitățile intermediare trebuie să fie între 2 și 12' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_wp) loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'name') is distinct from 'string' or jsonb_typeof(e -> 'country') is distinct from 'string'
       or jsonb_typeof(e -> 'lat') is distinct from 'number' or jsonb_typeof(e -> 'lon') is distinct from 'number' then
      raise exception 'Localitate intermediară invalidă (cere name, country, lat, lon)' using errcode = '22023'; end if;
    nm := btrim(e ->> 'name'); co := upper(btrim(e ->> 'country')); la := (e ->> 'lat')::float8; lo := (e ->> 'lon')::float8;
    if char_length(nm) not between 1 and 80 or co !~ '^[A-Z]{2}$' or la not between -90 and 90 or lo not between -180 and 180 then
      raise exception 'Localitate intermediară invalidă (nume 1–80 caractere, țară de 2 litere, coordonate în interval)' using errcode = '22023'; end if;
    perform private.assert_clean(nm, 'localitate', 80);
    res := res || jsonb_build_array(jsonb_build_object('name', nm, 'country', co, 'lat', la, 'lon', lo));
  end loop;
  return res;
end $$;

-- ---------- 8. GDPR: ștergerea contului nu mai e blocată de CargoExtra ----------
-- referințele către auth.users devin ON DELETE SET NULL (comenzile, ofertele, mesajele, recenziile rămân ca înregistrări anonime)
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype = 'a'
      and (c.conrelid::regclass::text, a.attname) in (
        ('extra_routes','driver_user'), ('extra_parcels','sender_user'), ('extra_offers','driver_user'), ('extra_offers','sender_user'),
        ('extra_orders','driver_user'), ('extra_orders','sender_user'), ('extra_messages','driver_user'), ('extra_messages','author_user'),
        ('extra_ratings','rater_user'), ('extra_ratings','ratee_user'), ('extra_incidents','reporter_user'))
  loop
    execute format('alter table %s alter column %I drop not null', r.tbl, r.col);
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references auth.users(id) on delete set null', r.tbl, r.conname, r.col);
  end loop;
end $$;

-- evenimentele rămân imuabile, cu excepția: ștergerii în cascadă (comanda nu mai există) și anonimizării actorului dispărut
create or replace function private.extra_events_guard() returns trigger language plpgsql set search_path = public, private, auth as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.extra_orders o where o.id = old.order_id) then return old; end if;
  if tg_op = 'UPDATE' and new.actor_user is null and old.actor_user is not null and not exists (select 1 from auth.users u where u.id = old.actor_user)
     and new.id = old.id and new.order_id = old.order_id and new.at = old.at and new.actor_role = old.actor_role and new.event = old.event
     and new.from_status is not distinct from old.from_status and new.to_status is not distinct from old.to_status and new.details = old.details then
    return new;
  end if;
  raise exception 'Înregistrare imuabilă (%): nu poate fi modificată sau ștearsă', tg_table_name using errcode = '42501';
end $$;
drop trigger if exists extra_order_events_immutable on public.extra_order_events;
create trigger extra_order_events_immutable before update or delete on public.extra_order_events for each row execute function private.extra_events_guard();

-- mesajele rămân imuabile; singura modificare permisă (în afara read_at) e anonimizarea unui autor/șofer a cărui cont a fost șters
create or replace function private.extra_messages_guard() returns trigger language plpgsql set search_path = public, private, auth as $$
begin
  if new.id is distinct from old.id or new.parcel_id is distinct from old.parcel_id or new.body is distinct from old.body or new.created_at is distinct from old.created_at
     or (new.driver_user is distinct from old.driver_user and not (new.driver_user is null and not exists (select 1 from auth.users u where u.id = old.driver_user)))
     or (new.author_user is distinct from old.author_user and not (new.author_user is null and not exists (select 1 from auth.users u where u.id = old.author_user))) then
    raise exception 'Mesajele sunt imuabile (se poate marca doar citirea)' using errcode = '42501';
  end if;
  return new;
end $$;

-- datele personale ale expeditorului dispar la ștergerea contului; actorul din evenimente se anonimizează
create or replace function private.extra_user_wipe() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  update extra_parcel_private set pickup_address = null, delivery_address = null, recipient_name = null, recipient_phone = null, photos = '{}'
   where parcel_id in (select id from extra_parcels where sender_user = old.id);
  return old;
end $$;
create or replace function private.extra_user_wipe_after() returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  update extra_order_events set actor_user = null where actor_user = old.id;
  return old;
end $$;
drop trigger if exists extra_user_wipe on auth.users;
create trigger extra_user_wipe before delete on auth.users for each row execute function private.extra_user_wipe();
drop trigger if exists extra_user_wipe_after on auth.users;
create trigger extra_user_wipe_after after delete on auth.users for each row execute function private.extra_user_wipe_after();

-- ---------- 9. retenție: adresele și destinatarul se șterg după 90 de zile de la încheierea coletului ----------
create or replace function private.extra_purge_private() returns int language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  with u as (
    update extra_parcel_private pp set pickup_address = null, delivery_address = null, recipient_name = null, recipient_phone = null, photos = '{}'
      from extra_parcels p
     where p.id = pp.parcel_id and p.status in ('livrat','anulat','ascuns') and p.updated_at < now() - interval '90 days'
       and (pp.pickup_address is not null or pp.delivery_address is not null or pp.recipient_name is not null or pp.recipient_phone is not null or cardinality(pp.photos) > 0)
    returning 1)
  select count(*) into n from u;
  return n;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'bursa-extra-purge';
    perform cron.schedule('bursa-extra-purge', '20 3 * * *', 'select private.extra_purge_private()');
  end if;
end $$;

-- ---------- 11 + 16. profil: nume afișat fără cifre/@/linkuri; reverificare la schimbarea numelui ----------
create or replace function public.extra_upsert_profile(p_role text, p_display_name text) returns public.extra_profiles
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; comp uuid; nm text := btrim(coalesce(p_display_name, ''));
begin
  perform private.extra_guard(false);
  perform private.rate_limit('extra_profile', 30, interval '1 day');
  perform private.extra_req(p_role in ('persoana_expeditor','firma_expeditor','sofer_independent','sofer_angajat','firma_transport','destinatar'), 'Rol invalid');
  perform private.extra_req(char_length(nm) between 2 and 40, 'Numele afișat are între 2 și 40 de caractere');
  perform private.extra_req(nm !~ '[0-9@]' and nm !~* '(http|www)', 'Numele afișat nu poate conține cifre, @ sau adrese web (folosește prenume și inițială)');
  perform private.assert_clean(nm, 'nume afișat', 40);
  if p_role in ('firma_expeditor','firma_transport') then
    comp := private.my_company_id();
    if comp is null then raise exception 'Rolul de firmă necesită o firmă înregistrată în cont' using errcode = '22023'; end if;
  end if;
  insert into extra_profiles(user_id, role, company_id, display_name) values (auth.uid(), p_role, comp, nm)
  on conflict (user_id) do update set
    verification = case when extra_profiles.role <> excluded.role or (extra_profiles.verification = 'verificat' and extra_profiles.display_name <> excluded.display_name) then 'neverificat' else extra_profiles.verification end,
    employer_authorized = case when extra_profiles.role <> excluded.role then false else extra_profiles.employer_authorized end,
    role = excluded.role, company_id = excluded.company_id, display_name = excluded.display_name
  returning * into pr;
  return pr;
end $$;

-- ---------- 4. admin: resetare contor PIN ----------
create or replace function public.admin_extra_reset_pin(p_order uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare ord extra_orders;
begin
  perform private.extra_admin_only();
  select * into ord from extra_orders where id = p_order for update;
  if not found then raise exception 'Comanda nu există' using errcode = '22023'; end if;
  update extra_order_secrets set pin_attempts = 0 where order_id = p_order;
  update extra_orders set pin_error = null where id = p_order;   -- declanșează și jurnalul de audit (updated_at)
  perform private.extra_event(p_order, 'admin', 'pin_resetat', ord.status, ord.status, '{}');
  perform private.extra_notify(ord.driver_user, 'PIN deblocat', 'Un administrator a deblocat comanda ' || ord.ref || '.', '#/extra/comanda/' || ord.id);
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
  perform private.extra_check_geometry(p -> 'path', private.extra_clean_waypoints(p -> 'waypoints'));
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
  values (auth.uid(), pr.company_id, v_fc, v_fco, v_tc, v_tco, private.extra_clean_waypoints(p -> 'waypoints'), p -> 'path', private.extra_path_len(p -> 'path'), v_src, v_depart, v_arrive,
      v_veh, v_note, v_w, v_vol, v_l, v_wd, v_h, v_cats, v_det, v_pa, v_da, v_mp, v_min, v_rec, case when v_rec = 'weekly' then v_until end, v_fav)
  returning * into r;
  select count(*) into n from private.extra_route_candidates(r.id);
  if n > 0 then
    perform private.extra_notify(auth.uid(), 'Colete compatibile cu traseul tău', n || ' colete publicate sunt pe traseul ' || r.from_city || ' → ' || r.to_city || '.', '#/extra/traseu/' || r.id, 'extra-route:' || r.id);
  end if;
  return r;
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
  select driver_user, pr.company_id, from_city, from_country, to_city, to_country, private.extra_clean_waypoints(waypoints), path, route_km, route_source, p_depart, p_arrive,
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
    v_flat := round((p ->> 'from_lat')::numeric, 2)::float8; v_flon := round((p ->> 'from_lon')::numeric, 2)::float8; v_tlat := round((p ->> 'to_lat')::numeric, 2)::float8; v_tlon := round((p ->> 'to_lon')::numeric, 2)::float8;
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
  if private.extra_flag('cargoextra_require_verified_driver', true) and pr.verification <> 'verificat' then
    raise exception 'Profilul tău de transportator trebuie verificat de un administrator înainte de a face oferte' using errcode = '42501'; end if;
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

create or replace function public.extra_accept_offer(p_offer uuid) returns public.extra_orders
language plpgsql security definer set search_path = public, private as $$
declare o extra_offers; pc extra_parcels; rt extra_routes; dpr extra_profiles; me text; a record; b record; pk record;
  v_price numeric; v_pct numeric; v_comm numeric; v_vol numeric; promo jsonb; ord extra_orders; free_h numeric;
  d_par numeric[]; d_rt numeric[];
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_accept', 60, interval '1 day');
  select * into o from extra_offers where id = p_offer;
  if not found then raise exception 'Oferta nu există' using errcode = '22023'; end if;
  me := private.extra_party_of_offer(o);
  if me is null then raise exception 'Nu ești parte în această negociere' using errcode = '42501'; end if;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) = me then raise exception 'Nu poți accepta propria propunere' using errcode = '42501'; end if;
  if o.route_id is null then raise exception 'Oferta nu este legată de un traseu' using errcode = '22023'; end if;
  -- ordine fixă a blocărilor: colet → traseu → ofertă (apoi reverificăm oferta, care s-ar fi putut schimba între timp)
  select * into pc from extra_parcels where id = o.parcel_id for update;
  select * into rt from extra_routes where id = o.route_id for update;
  select * into o from extra_offers where id = p_offer for update;
  if o.status not in ('activa','contraoferta') then raise exception 'Oferta nu mai este deschisă' using errcode = '22023'; end if;
  if private.extra_last_proposer(o) = me then raise exception 'Nu poți accepta propria propunere' using errcode = '42501'; end if;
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
  update extra_order_secrets set pin_attempts = 0 where order_id = p_order;   -- predarea își are propriile 5 încercări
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
  if not (ord.status in ('preluat','in_tranzit','aproape_destinatie','asteapta_predarea') or (ord.status = 'incident' and ord.pickup_confirmed_at is not null)) then raise exception 'Comanda nu e pregătită pentru predare (%).', ord.status using errcode = '22023'; end if;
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
  if ord.status = 'anulat' then raise exception 'Comanda este anulată' using errcode = '22023'; end if;
  if ord.status = 'livrat' and p_kind not in ('colet_deteriorat','colet_pierdut','continut_diferit','greutate_dimensiuni_incorecte','neplata','bani_suplimentari','suspiciune_frauda') then
    raise exception 'Pentru o comandă livrată se pot raporta doar: colet deteriorat/pierdut, conținut diferit, greutate/dimensiuni incorecte, neplată, bani suplimentari, suspiciune de fraudă' using errcode = '22023'; end if;
  insert into extra_incidents(order_id, reporter_user, kind, description) values (p_order, auth.uid(), p_kind, ds) returning * into i;
  if ord.status not in ('incident','livrat') then
    update extra_orders set status = 'incident' where id = p_order;
  end if;
  perform private.extra_event(p_order, me, 'incident_raportat', ord.status, case when ord.status = 'livrat' then 'livrat' else 'incident' end, jsonb_build_object('incident', i.id, 'kind', p_kind));
  perform private.extra_notify(case when me = 'sofer' then ord.sender_user else ord.driver_user end, 'Incident raportat', 'Comanda ' || ord.ref || ': a fost raportat un incident. Poți răspunde.', '#/extra/comanda/' || ord.id, 'extra-inc:' || i.id);
  perform private.extra_notify_admins('CargoExtra: incident deschis', 'Comanda ' || ord.ref || ': ' || p_kind, '#/extra/admin', 'extra-inc-adm:' || i.id);
  return i;
end $$;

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
    'ratings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'order_id', r.order_id, 'rater_user', r.rater_user, 'ratee_user', r.ratee_user, 'ratee_role', r.ratee_role,
                          'stars', r.stars, 'criteria', r.criteria, 'comment', r.comment, 'disputed', r.disputed, 'dispute_status', r.dispute_status, 'created_at', r.created_at) order by r.created_at desc)
                          from extra_ratings r where r.rater_user = uid or (r.ratee_user = uid and not r.hidden)), '[]'::jsonb)
  ) into res;
  return res;
end $$;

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
      when 'cargoextra_promo_zero_until' then perform private.extra_req(v = 'null'::jsonb or private.extra_valid_date(v), k || ' trebuie să fie dată calendaristică validă (AAAA-LL-ZZ) sau null');
      when 'cargoextra_tariffs' then perform private.extra_req(private.extra_valid_tariffs(v), k || ' are format invalid (benzi [min,max], scalari ≥ 0, chei cunoscute)');
      else raise exception 'Setare necunoscută: %', k using errcode = '22023';
    end case;
  end loop;
  for k, v in select key, value from jsonb_each(p) loop
    insert into private.app_settings(key, value, updated_at) values (k, v, now()) on conflict (key) do update set value = excluded.value, updated_at = now();
  end loop;
  return public.extra_config();
end $$;


-- ---------- 7. urmărire: fără evenimente duplicate/incident; token expirat după 30 de zile ----------
create or replace function public.extra_track(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare ord extra_orders; pc extra_parcels;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select o.* into ord from extra_orders o join extra_order_secrets s on s.order_id = o.id where s.tracking_token = p_token;
  if not found then return null; end if;
  if ord.status in ('livrat','anulat') and coalesce(ord.delivered_at, ord.cancelled_at, ord.updated_at) < now() - interval '30 days' then return null; end if;
  select * into pc from extra_parcels where id = ord.parcel_id;
  return jsonb_build_object('code', pc.code, 'status', ord.status, 'from_city', pc.from_city, 'to_city', pc.to_city, 'deliver_by', pc.deliver_by,
    'delivery_pin', case when ord.status in ('anulat','livrat') then null else (select delivery_pin from extra_order_secrets where order_id = ord.id) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'to_status', e.to_status) order by e.id) from extra_order_events e
                         where e.order_id = ord.id and e.to_status is not null and e.to_status is distinct from e.from_status and e.to_status <> 'incident'
                           and e.event not like 'pin_%'), '[]'::jsonb));
end $$;

-- ---------- 5. detaliu colet: driver_verified la oferte, coloane explicite pentru non-participanți ----------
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
    'parcel', case when adm or is_sender then to_jsonb(pc) else jsonb_build_object(
        'id', pc.id, 'code', pc.code, 'sender_user', pc.sender_user, 'from_city', pc.from_city, 'from_country', pc.from_country, 'to_city', pc.to_city, 'to_country', pc.to_country,
        'from_lat', pc.from_lat, 'from_lon', pc.from_lon, 'to_lat', pc.to_lat, 'to_lon', pc.to_lon, 'available_from', pc.available_from, 'deliver_by', pc.deliver_by,
        'category', pc.category, 'description', pc.description, 'weight_kg', pc.weight_kg, 'length_cm', pc.length_cm, 'width_cm', pc.width_cm, 'height_cm', pc.height_cm,
        'declared_value_eur', pc.declared_value_eur, 'fragile', pc.fragile, 'budget_eur', pc.budget_eur, 'pickup_mode', pc.pickup_mode, 'delivery_mode', pc.delivery_mode,
        'meeting_flexible', pc.meeting_flexible, 'status', pc.status, 'created_at', pc.created_at) end,
    'sender_name', (select display_name from extra_profiles where user_id = pc.sender_user));
  if adm or is_sender then
    res := res || jsonb_build_object(
      'offers', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('driver_name', (select display_name from extra_profiles x where x.user_id = o.driver_user),
                                                                            'driver_verified', coalesce((select x.verification = 'verificat' from extra_profiles x where x.user_id = o.driver_user), false),
                                                                            'route', private.extra_route_brief(r)) order by o.created_at desc)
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
  end if;
  return res;
end $$;

-- ---------- 6. coada adminului include trasee/colete ascunse (pot fi re-afișate) ----------
create or replace function public.admin_extra_queue() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  perform private.extra_admin_only();
  return jsonb_build_object(
    'profiles', coalesce((select jsonb_agg(to_jsonb(p) order by p.updated_at) from extra_profiles p where verification = 'in_verificare'), '[]'::jsonb),
    'incidents', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from extra_incidents i where status in ('deschis','raspuns_primit','in_analiza')), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from extra_ratings r where dispute_status = 'deschisa' or flagged_abuse), '[]'::jsonb),
    'routes', coalesce((select jsonb_agg(to_jsonb(r) - 'path' order by r.created_at desc) from (select * from extra_routes where status in ('activ','plin','ascuns') order by (status = 'ascuns') desc, created_at desc limit 50) r), '[]'::jsonb),
    'parcels', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from (select * from extra_parcels where status in ('publicat','oferta_primita','ascuns') order by (status = 'ascuns') desc, created_at desc limit 50) p), '[]'::jsonb));
end $$;

-- ---------- 11. view-uri publice: date de identificare doar pentru autentificați; reputația șoferului ----------
create or replace view public.extra_routes_public as
select r.id, r.from_city, r.from_country, r.to_city, r.to_country, r.waypoints, r.path, r.route_km, r.route_source, r.depart_at, r.arrive_at,
       r.vehicle_type,
       case when auth.uid() is not null then r.space_note end as space_note,
       greatest(r.max_weight_kg - pk.w, 0) as free_weight_kg, greatest(r.max_volume_l - pk.v, 0) as free_volume_l,
       r.max_weight_kg, r.max_volume_l, r.max_length_cm, r.max_width_cm, r.max_height_cm,
       r.accepted_categories, r.max_detour_km, r.pickup_at_address, r.delivery_at_address, r.meet_at_parking, r.min_price_eur, r.recurrence,
       case when auth.uid() is not null then r.driver_user end as driver_user,
       case when auth.uid() is not null then pr.display_name end as driver_name,
       (pr.verification = 'verificat') as driver_verified,
       (select round(avg(x.stars)::numeric, 2) from public.extra_ratings x where x.ratee_user = r.driver_user and not x.hidden) as rating_avg,
       (select count(*)::int from public.extra_ratings x where x.ratee_user = r.driver_user and not x.hidden) as rating_count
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
       case when auth.uid() is not null then p.sender_user end as sender_user, p.status, p.created_at,
       (select count(*)::int from public.extra_offers o where o.parcel_id = p.id and o.status in ('activa','contraoferta')) as open_offers
from public.extra_parcels p
where p.status in ('publicat','oferta_primita');

-- ---------- 12. recenziile se citesc doar prin RPC (extra_my_activity, extra_user_rating) ----------
revoke all on public.extra_ratings from anon, authenticated;

-- ---------- drepturi de execuție (aceeași regulă ca în migrația inițială; idempotent) ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'extra\_%' or p.proname like 'admin\_extra\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
    if f.proname in ('extra_config','extra_track','extra_user_rating') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'private' and (p.proname like 'extra\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('extra_is_sender','extra_order_party','extra_driver_sees_private') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.proname = 'extra_range_peak' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
