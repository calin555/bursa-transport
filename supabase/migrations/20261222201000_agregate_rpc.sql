-- =====================================================================
-- CargoBursa Agregate (2/2): funcțiile RPC (singura cale de acces la tabelele agg_*)
-- Reguli: prețurile se calculează pe server; ofertele le vede doar autorul lor și clientul; adresa exactă, telefonul și numele
-- clientului ajung doar la ofertantul ales; vizitatorii văd localitatea, niciodată adresa.
-- =====================================================================

-- ---------- utilitare ----------
create or replace function private.agg_km(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision) returns int
language sql immutable set search_path = '' as $$
  select round(2 * 6371 * asin(least(1, sqrt(power(sin(radians(b_lat - a_lat) / 2), 2) + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)))))::int
$$;
create or replace function private.agg_txt(p jsonb, k text, label text, maxlen int, req boolean default false) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(p->>k), '');
begin
  if v is null and req then raise exception 'Completează câmpul „%”.', label using errcode = '22023'; end if;
  perform private.assert_clean(v, label, maxlen);
  return v;
end $$;
create or replace function private.agg_num(p jsonb, k text, label text, lo numeric, hi numeric, req boolean default false) returns numeric
language plpgsql immutable set search_path = '' as $$
declare s text := nullif(btrim(p->>k), ''); v numeric;
begin
  if s is null then if req then raise exception 'Completează câmpul „%”.', label using errcode = '22023'; end if; return null; end if;
  if s !~ '^-?[0-9]{1,12}(\.[0-9]{1,16})?$' then raise exception 'Valoare invalidă la „%”.', label using errcode = '22023'; end if;
  v := s::numeric;
  if v < lo or v > hi then raise exception '„%” trebuie să fie între % și %.', label, lo, hi using errcode = '22023'; end if;
  return v;
end $$;
create or replace function private.agg_date(p jsonb, k text, label text, max_days int) returns date
language plpgsql stable set search_path = '' as $$
declare v date; today date := (now() at time zone 'Europe/Bucharest')::date;
begin
  begin v := nullif(p->>k, '')::date; exception when others then raise exception 'Dată invalidă la „%”.', label using errcode = '22023'; end;
  if v is null then raise exception 'Completează câmpul „%”.', label using errcode = '22023'; end if;
  if v < today or v > today + max_days then raise exception '„%” trebuie să fie între azi și % zile de acum.', label, max_days using errcode = '22023'; end if;
  return v;
end $$;
create or replace function private.agg_pick(p jsonb, k text, label text, allowed text[], dflt text default null) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := coalesce(nullif(p->>k, ''), dflt);
begin
  if v is null or not (v = any(allowed)) then raise exception 'Alege o valoare pentru „%”.', label using errcode = '22023'; end if;
  return v;
end $$;
-- căile fișierelor: doar din dosarul propriu, maximum n
create or replace function private.agg_paths(p jsonb, k text, n int) returns text[]
language plpgsql stable set search_path = '' as $$
declare v text[];
begin
  if jsonb_typeof(p->k) is distinct from 'array' then return '{}'; end if;
  select coalesce(array_agg(x), '{}') into v from jsonb_array_elements_text(p->k) x;
  if cardinality(v) > n then raise exception 'Poți atașa cel mult % fișiere.', n using errcode = '22023'; end if;
  if exists (select 1 from unnest(v) x where x !~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]{5,120}$')) then raise exception 'Fișier invalid.' using errcode = '42501'; end if;
  return v;
end $$;

-- contul curent: autentificat, înscris în modul, nesuspendat, firma neblocată
create or replace function private.agg_uid(need_member boolean default true) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); m public.agg_members;
begin
  if u is null then raise exception 'Intră în cont ca să continui.' using errcode = '28000'; end if;
  if exists (select 1 from public.profiles p join public.companies c on c.id = p.company_id where p.id = u and c.blocked) then
    raise exception 'Firma ta este blocată de administrator.' using errcode = '42501'; end if;
  select * into m from public.agg_members where user_id = u;
  if m.suspended then raise exception 'Contul tău este suspendat în modulul Agregate%.', coalesce(': ' || m.suspended_reason, '') using errcode = '42501'; end if;
  if m.user_id is null and need_member then raise exception 'Completează mai întâi datele contului.' using errcode = 'P0001'; end if;
  return u;
end $$;
create or replace function private.agg_my_provider() returns public.agg_providers
language plpgsql stable security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  select * into v from public.agg_providers where user_id = private.agg_uid() and active;
  if v.id is null then raise exception 'Activează mai întâi rolul de furnizor sau transportator.' using errcode = '42501'; end if;
  return v;
end $$;
create or replace function private.agg_assert_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not private.is_admin() then raise exception 'Doar administratorii.' using errcode = '42501'; end if; end $$;

create or replace function private.agg_notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.agg_members; mail text; prov jsonb;
begin
  select * into m from public.agg_members where user_id = p_user;
  if p_user is null or (m.user_id is null and p_kind <> 'admin') or m.notify->>p_kind = 'false' then return; end if;
  insert into public.agg_notifications(user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);
  if coalesce(m.notify_email, true) and p_kind <> 'mesaj' then      -- prin coada de emailuri existentă a platformei
    select u.email into mail from auth.users u join public.profiles pr on pr.id = u.id where u.id = p_user and coalesce(pr.email_notifications, true);
    prov := private.setting('email_provider');
    if mail is not null then
      insert into public.email_outbox(user_id, to_email, subject, body, status)
      values (p_user, mail, 'CargoBursa Agregate: ' || p_title, coalesce(p_body, '') || E'\n\nDetalii: https://cargobursa.ro/agregate/' || coalesce(p_link, ''),
              case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
  end if;
end $$;

-- ---------- forme JSON ----------
create or replace function private.agg_rating(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('avg', round(avg(rating), 1), 'count', count(*)) from public.agg_reviews where provider_id = p and not hidden
$$;
create or replace function private.agg_provider_card(p public.agg_providers) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'county', p.county, 'locality', p.locality, 'is_supplier', p.is_supplier, 'supplier_kinds', p.supplier_kinds,
    'own_transport', p.own_transport, 'is_transporter', p.is_transporter, 'radius_km', p.radius_km,
    'verified', (p.supplier_verified or not p.is_supplier) and (p.transporter_verified or not p.is_transporter), 'supplier_verified', p.supplier_verified, 'transporter_verified', p.transporter_verified,
    'photo', p.photos[1], 'rating', private.agg_rating(p.id), 'done', (select count(*) from public.agg_orders o where o.provider_id = p.id and o.status = 'finalizat'))
$$;
-- doar câmpuri publice: fără client_id, adresă, telefon, coordonate
create or replace function private.agg_request_json(r public.agg_requests) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'client_kind', r.client_kind, 'mode', r.mode, 'category', r.category, 'category_name', c.name, 'granulation', r.granulation, 'qty', r.qty, 'unit', r.unit,
    'county', r.county, 'locality', r.locality, 'pickup_county', r.pickup_county, 'pickup_locality', r.pickup_locality, 'delivery_date', r.delivery_date, 'urgent', r.urgent,
    'truck_access', r.truck_access, 'unload_conditions', r.unload_conditions, 'notes', r.notes, 'expires_at', r.expires_at, 'created_at', r.created_at,
    'status', case when r.status in ('publicata','oferte_primite') and r.expires_at < now() then 'expirata' else r.status end)
  from public.agg_categories c where c.slug = r.category
$$;
create or replace function private.agg_offer_json(o public.agg_offers) returns jsonb language sql immutable set search_path = '' as $$
  select to_jsonb(o) - 'created_at'
$$;

-- ---------- citiri publice ----------
create or replace function public.agg_meta() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'description', description) order by sort, name) from public.agg_categories where active),
    'granulations', (select jsonb_agg(jsonb_build_object('category', category, 'label', label) order by sort, id) from public.agg_granulations where active),
    'payments', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'only_companies', only_companies, 'max_pf', max_pf_ron, 'max_pj', max_pj_ron, 'note', note) order by sort) from public.agg_payment_methods where enabled),
    'vat_rate', (select vat_rate from public.agg_config), 'require_verified', (select require_verified from public.agg_config))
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
        and (nullif(p->>'mode', '') is null or r.mode = p->>'mode') and (coalesce(p->>'urgent', '') <> 'true' or r.urgent)) x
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
    from (select v, case when la is not null and ln is not null then private.agg_km(la, ln, v.lat, v.lng) end as km from public.agg_providers v
      where v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
        and (nullif(p->>'county', '') is null or v.county = p->>'county')
        and (coalesce(p->>'role', '') <> 'furnizor' or v.is_supplier) and (coalesce(p->>'role', '') <> 'transportator' or v.is_transporter or v.own_transport)
        and (nullif(p->>'category', '') is null or exists (select 1 from public.agg_products g where g.provider_id = v.id and g.category = p->>'category' and g.stock <> 'epuizat'))) x
    where rad is null or x.km is null or x.km <= rad) y);
end $$;

create or replace function public.agg_get_provider(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.agg_provider_card(v) || jsonb_build_object('cui', v.cui, 'reg_com', v.reg_com, 'address', v.address, 'lat', v.lat, 'lng', v.lng, 'schedule', v.schedule, 'description', v.description, 'photos', v.photos,
    'since', v.created_at::date,
    'products', (select coalesce(jsonb_agg(to_jsonb(g) - 'provider_id' order by g.category, g.granulation), '[]') from public.agg_products g where g.provider_id = v.id),
    'vehicles', (select coalesce(jsonb_agg(to_jsonb(h) - 'provider_id' order by h.payload_t), '[]') from public.agg_vehicles h where h.provider_id = v.id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', w.rating, 'comment', w.comment, 'at', w.at, 'category', c.name, 'county', r.county) order by w.at desc), '[]')
       from public.agg_reviews w join public.agg_orders o on o.id = w.order_id join public.agg_requests r on r.id = o.request_id join public.agg_categories c on c.slug = r.category where w.provider_id = v.id and not w.hidden))
  from public.agg_providers v where v.id = p_id and v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
$$;

-- cifre reale pentru paginile locale: furnizori care livrează la punctul dat, prețuri publicate de ei (cu TVA), cereri deschise
create or replace function public.agg_market(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare la double precision := private.agg_num(p, 'lat', 'latitudine', 40, 50); ln double precision := private.agg_num(p, 'lng', 'longitudine', 15, 35);
  cat text := nullif(p->>'category', ''); vat numeric := (select vat_rate from public.agg_config);
begin
  return (with pr as (
    select v.* from public.agg_providers v where v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
      and (la is null or ln is null or private.agg_km(la, ln, v.lat, v.lng) <= v.radius_km)
  ), g as (
    select g.category, g.unit, g.price_ron * case when g.vat_included then 1 else 1 + vat / 100 end as price from public.agg_products g join pr on pr.id = g.provider_id
    where g.price_ron is not null and g.stock <> 'epuizat' and (cat is null or g.category = cat)
  ) select jsonb_build_object(
    'suppliers', (select count(*) from pr where is_supplier and (cat is null or exists (select 1 from public.agg_products x where x.provider_id = pr.id and x.category = cat))),
    'transporters', (select count(*) from pr where is_transporter or own_transport),
    'requests', (select count(*) from public.agg_requests r where r.status in ('publicata','oferte_primite') and r.expires_at > now() and (cat is null or r.category = cat) and (la is null or ln is null or private.agg_km(la, ln, r.lat_approx, r.lng_approx) <= 50)),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'unit', unit, 'min', round(mn, 2), 'max', round(mx, 2), 'count', n) order by category, unit), '[]') from (select category, unit, min(price) mn, max(price) mx, count(*) n from g group by category, unit) q)));
end $$;

-- ---------- contul meu ----------
create or replace function public.agg_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); m public.agg_members; v public.agg_providers;
begin
  if u is null then return null; end if;
  select * into m from public.agg_members where user_id = u;
  select * into v from public.agg_providers where user_id = u;
  return jsonb_build_object(
    'member', case when m.user_id is not null then to_jsonb(m) - 'user_id' end,
    'provider', case when v.id is not null then to_jsonb(v) - 'user_id' || jsonb_build_object('rating', private.agg_rating(v.id)) end,
    'company', (select jsonb_build_object('name', c.name, 'cui', c.cui, 'phone', c.phone, 'contact', c.contact_name) from public.profiles p join public.companies c on c.id = p.company_id where p.id = u),
    'is_admin', private.is_admin(),
    'unread', (select count(*) from public.agg_notifications where user_id = u and read_at is null),
    'unread_messages', (select count(*) from public.agg_messages g join public.agg_threads t using (request_id, provider_id) join public.agg_requests r on r.id = g.request_id
       where (r.client_id = u and not g.from_client and g.at > t.client_read_at) or (t.provider_id = v.id and g.from_client and g.at > t.provider_read_at)));
end $$;

create or replace function public.agg_save_member(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(false); old public.agg_members; pf boolean; pj boolean; v_cui text; ntf jsonb;
begin
  perform private.rate_limit('agg_cont', 30, interval '1 hour');
  select * into old from public.agg_members where user_id = u;
  if old.user_id is null and coalesce((p->>'terms')::boolean, false) = false then raise exception 'Acceptă termenii ca să continui.' using errcode = '22023'; end if;
  pf := coalesce((p->>'is_client_pf')::boolean, old.is_client_pf, false); pj := coalesce((p->>'is_client_pj')::boolean, old.is_client_pj, false);
  if p ? 'cui' then v_cui := upper(regexp_replace(coalesce(p->>'cui', ''), '\s|^RO', '', 'gi')); else v_cui := old.cui; end if;
  if pj and (nullif(v_cui, '') is null or not private.ro_cui_valid(v_cui)) then raise exception 'Completează un CUI valid pentru firmă.' using errcode = '22023'; end if;
  if pj and coalesce(private.agg_txt(p, 'company_name', 'denumire firmă', 160), old.company_name) is null then raise exception 'Completează denumirea firmei.' using errcode = '22023'; end if;
  if nullif(p->>'phone', '') is not null and p->>'phone' !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Telefon invalid.' using errcode = '22023'; end if;
  -- păstrăm doar tipurile cunoscute, oprite explicit
  select coalesce(jsonb_object_agg(k, false), '{}') into ntf from unnest(array['cerere_noua','cerere_urgenta','oferta_primita','oferta_acceptata','mesaj','comanda','livrare']) k where p->'notify'->>k = 'false';
  insert into public.agg_members as m (user_id, is_client_pf, is_client_pj, contact_name, phone, company_name, cui, notify_radius_km, notify, notify_email)
  values (u, pf, pj, private.agg_txt(p, 'contact_name', 'nume', 120), nullif(p->>'phone', ''), private.agg_txt(p, 'company_name', 'denumire firmă', 160), nullif(v_cui, ''),
    coalesce(private.agg_num(p, 'notify_radius_km', 'raza notificărilor', 1, 500), 50), ntf, coalesce((p->>'notify_email')::boolean, true))
  on conflict (user_id) do update set is_client_pf = pf, is_client_pj = pj,
    contact_name = coalesce(excluded.contact_name, m.contact_name), phone = coalesce(excluded.phone, m.phone), company_name = coalesce(excluded.company_name, m.company_name), cui = excluded.cui,
    notify_radius_km = case when p ? 'notify_radius_km' then excluded.notify_radius_km else m.notify_radius_km end,
    notify = case when jsonb_typeof(p->'notify') = 'object' then excluded.notify else m.notify end,
    notify_email = case when p ? 'notify_email' then excluded.notify_email else m.notify_email end;
  return public.agg_me();
end $$;

create or replace function public.agg_save_provider(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); old public.agg_providers; co public.companies; v_cui text; v_name text; kinds text[]; sup boolean; tra boolean; la double precision; ln double precision; r_id uuid;
begin
  perform private.rate_limit('agg_firma', 20, interval '1 hour');
  select * into old from public.agg_providers where user_id = u;
  select c.* into co from public.profiles pr join public.companies c on c.id = pr.company_id where pr.id = u;
  sup := coalesce((p->>'is_supplier')::boolean, false); tra := coalesce((p->>'is_transporter')::boolean, false);
  if not sup and not tra then raise exception 'Alege cel puțin un rol: furnizor sau transportator.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into kinds from jsonb_array_elements_text(case when jsonb_typeof(p->'supplier_kinds') = 'array' then p->'supplier_kinds' else '[]' end) x where x in ('balastiera','cariera','depozit');
  if sup and cardinality(kinds) = 0 then raise exception 'Alege tipul punctului de încărcare: balastieră, carieră sau depozit.' using errcode = '22023'; end if;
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
  insert into public.agg_providers as v (user_id, company_id, is_supplier, supplier_kinds, own_transport, is_transporter, name, cui, reg_com, county, locality, address, lat, lng, radius_km, schedule, description, phone, contact_name, photos)
  values (u, co.id, sup, case when sup then kinds else '{}' end, sup and coalesce((p->>'own_transport')::boolean, false), tra, v_name, v_cui, private.agg_txt(p, 'reg_com', 'nr. registrul comerțului', 40),
    p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true), private.agg_txt(p, 'address', 'adresă', 200), la, ln, coalesce(private.agg_num(p, 'radius_km', 'raza de livrare', 1, 500), 50),
    private.agg_txt(p, 'schedule', 'program', 200), private.agg_txt(p, 'description', 'descriere', 1500), p->>'phone', private.agg_txt(p, 'contact_name', 'persoană de contact', 120), private.agg_paths(p, 'photos', 8))
  on conflict (user_id) do update set company_id = excluded.company_id, is_supplier = excluded.is_supplier, supplier_kinds = excluded.supplier_kinds, own_transport = excluded.own_transport, is_transporter = excluded.is_transporter,
    name = excluded.name, cui = excluded.cui, reg_com = excluded.reg_com, county = excluded.county, locality = excluded.locality, address = excluded.address, lat = excluded.lat, lng = excluded.lng, radius_km = excluded.radius_km,
    schedule = excluded.schedule, description = excluded.description, phone = excluded.phone, contact_name = excluded.contact_name, photos = excluded.photos, active = true, updated_at = now(),
    -- schimbarea identității firmei sau a rolului anulează verificarea
    supplier_verified = v.supplier_verified and excluded.is_supplier and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    transporter_verified = v.transporter_verified and excluded.is_transporter and v.cui is not distinct from excluded.cui and v.name = excluded.name
  returning id into r_id;
  if old.id is null then
    perform private.agg_notify(a.id, 'admin', 'Furnizor / transportator nou de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  return public.agg_me();
end $$;

create or replace function public.agg_save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid; cat text := p->>'category';
begin
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not v.is_supplier then raise exception 'Doar furnizorii au catalog de materiale.' using errcode = '42501'; end if;
  if not exists (select 1 from public.agg_categories where slug = cat and active) then raise exception 'Alege materialul.' using errcode = '22023'; end if;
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
        k text := private.agg_pick(p, 'kind', 'tip vehicul', array['basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt']); pay numeric := private.agg_num(p, 'payload_t', 'sarcina utilă', 0.1, 60, true);
begin
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul vehiculului.' using errcode = '22023'; end if;
  if r is null then
    if (select count(*) from public.agg_vehicles where provider_id = v.id) >= 100 then raise exception 'Poți avea cel mult 100 de vehicule.'; end if;
    insert into public.agg_vehicles(provider_id, kind, payload_t, county, locality) values (v.id, k, pay, p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true)) returning id into r;
  end if;
  update public.agg_vehicles set kind = k, label = private.agg_txt(p, 'label', 'denumire', 80), payload_t = pay, volume_m3 = private.agg_num(p, 'volume_m3', 'volumul benei', 0.1, 80), county = p->>'county', locality = private.agg_txt(p, 'locality', 'localitate', 80, true),
    available = coalesce((p->>'available')::boolean, true), rate_ron = private.agg_num(p, 'rate_ron', 'tarif', 0.01, 99999), rate_basis = private.agg_pick(p, 'rate_basis', 'mod de tarifare', array['cursa','km','tona','ora'], 'cursa'), updated_at = now()
    where id = r and provider_id = v.id;
  if not found then raise exception 'Vehiculul nu există.'; end if;
  return r;
end $$;
create or replace function public.agg_delete_item(p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider();
begin
  if p_kind = 'produs' then delete from public.agg_products where id = p_id and provider_id = v.id; elsif p_kind = 'vehicul' then delete from public.agg_vehicles where id = p_id and provider_id = v.id; end if;
end $$;

-- ---------- cereri ----------
-- cine poate oferta: material → furnizor; transport → transportator sau furnizor cu transport propriu; ambele → oricare
create or replace function private.agg_eligible(v public.agg_providers, p_mode text) returns boolean language sql immutable set search_path = '' as $$
  select case p_mode when 'material' then v.is_supplier when 'transport' then v.is_transporter or v.own_transport else v.is_supplier or v.is_transporter end
$$;

create or replace function public.agg_create_request(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); m public.agg_members; r public.agg_requests; la numeric; ln numeric; k text := private.agg_pick(p, 'client_kind', 'tip client', array['pf','pj']);
        md text := private.agg_pick(p, 'mode', 'ce ai nevoie', array['material_transport','material','transport']); d date := private.agg_date(p, 'delivery_date', 'data livrării', 180); n record; loc text; what text;
begin
  perform private.rate_limit('agg_cerere_ora', 10, interval '1 hour'); perform private.rate_limit('agg_cerere_zi', 30, interval '1 day');
  select * into m from public.agg_members where user_id = u;
  if k = 'pf' and not m.is_client_pf or k = 'pj' and not m.is_client_pj then raise exception 'Activează întâi rolul de client potrivit în cont.' using errcode = '42501'; end if;
  if not exists (select 1 from public.agg_categories where slug = p->>'category' and active) then raise exception 'Alege materialul.' using errcode = '22023'; end if;
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul.' using errcode = '22023'; end if;
  if coalesce(p->>'phone', '') !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Completează un telefon valid.' using errcode = '22023'; end if;
  la := private.agg_num(p, 'lat', 'locația pe hartă', 43.5, 48.4, true); ln := private.agg_num(p, 'lng', 'locația pe hartă', 20.1, 29.9, true);
  loc := private.agg_txt(p, 'locality', 'localitate', 80, true);
  if md = 'transport' and (private.agg_txt(p, 'pickup_locality', 'localitatea de încărcare', 80) is null or not exists (select 1 from public.agg_counties where code = p->>'pickup_county')) then
    raise exception 'Completează județul și localitatea de încărcare.' using errcode = '22023'; end if;
  insert into public.agg_requests(client_id, client_kind, mode, category, granulation, qty, unit, county, locality, lat_approx, lng_approx, pickup_county, pickup_locality, delivery_date, urgent, truck_access, unload_conditions, notes, expires_at)
  values (u, k, md, p->>'category', private.agg_txt(p, 'granulation', 'granulație', 40), private.agg_num(p, 'qty', 'cantitate', 0.1, 100000, true), private.agg_pick(p, 'unit', 'unitate de măsură', array['t','m3','curse']),
    p->>'county', loc, round(la, 2), round(ln, 2), case when md = 'transport' then p->>'pickup_county' end, case when md = 'transport' then private.agg_txt(p, 'pickup_locality', 'localitatea de încărcare', 80) end,
    d, coalesce((p->>'urgent')::boolean, false), private.agg_pick(p, 'truck_access', 'acces camion', array['mare','mic']), private.agg_txt(p, 'unload_conditions', 'condiții de descărcare', 300), private.agg_txt(p, 'notes', 'observații', 1000),
    ((d + 1)::timestamp at time zone 'Europe/Bucharest')) returning * into r;
  insert into public.agg_request_private(request_id, address, lat, lng, pickup_address, contact_name, phone, photos)
  values (r.id, private.agg_txt(p, 'address', 'adresa de livrare', 250, true), la, ln, case when md = 'transport' then private.agg_txt(p, 'pickup_address', 'adresa de încărcare', 250) end,
    private.agg_txt(p, 'contact_name', 'persoană de contact', 120, true), p->>'phone', private.agg_paths(p, 'photos', 6));
  update public.agg_members set phone = coalesce(phone, p->>'phone'), contact_name = coalesce(contact_name, nullif(btrim(p->>'contact_name'), '')) where user_id = u;
  -- anunțăm ofertanții eligibili din raza lor de notificare (cei mai apropiați 200)
  what := (select name from public.agg_categories where slug = r.category) || ', ' || trim(to_char(r.qty, 'FM999999990.##'), '.') || ' ' || case r.unit when 't' then 'tone' when 'm3' then 'mc' else 'curse' end;
  for n in select v.user_id, private.agg_km(v.lat, v.lng, r.lat_approx, r.lng_approx) as km from public.agg_providers v join public.agg_members mm on mm.user_id = v.user_id
           where v.active and not mm.suspended and v.user_id <> u and private.agg_eligible(v, md) and private.agg_km(v.lat, v.lng, r.lat_approx, r.lng_approx) <= mm.notify_radius_km order by 2 limit 200 loop
    perform private.agg_notify(n.user_id, case when r.urgent then 'cerere_urgenta' else 'cerere_noua' end, case when r.urgent then 'Cerere urgentă: ' else 'Cerere nouă: ' end || what, loc || case when n.km < 1 then ' · la sub 1 km de tine' else ' · la circa ' || n.km || ' km de tine' end, '#/cerere/' || r.id);
  end loop;
  return r.id;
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
      'order_id', (select o.id from public.agg_orders o where o.request_id = r.id and o.status <> 'anulat'),
      'offers', (select coalesce(jsonb_agg(private.agg_offer_json(o) || jsonb_build_object('provider', private.agg_provider_card(x), 'expired', o.status = 'activa' and o.valid_until < (now() at time zone 'Europe/Bucharest')::date) order by o.total_ron), '[]') from public.agg_offers o join public.agg_providers x on x.id = o.provider_id where o.request_id = r.id and o.status <> 'retrasa'),
      'threads', (select coalesce(jsonb_agg(jsonb_build_object('provider_id', t.provider_id, 'name', x.name) order by t.last_at desc), '[]') from public.agg_threads t join public.agg_providers x on x.id = t.provider_id where t.request_id = r.id));
  end if;
  if v.id is not null and not sus then     -- ofertantul: propria ofertă, niciodată ofertele celorlalți
    return j || jsonb_build_object('role', 'provider', 'eligible', private.agg_eligible(v, r.mode), 'distance_km', private.agg_km(v.lat, v.lng, r.lat_approx, r.lng_approx),
      'my_offer', (select private.agg_offer_json(o) from public.agg_offers o where o.request_id = r.id and o.provider_id = v.id),
      'order_id', (select o.id from public.agg_orders o where o.request_id = r.id and o.provider_id = v.id and o.status <> 'anulat'),
      'photos', case when r.status in ('publicata','oferte_primite') and r.expires_at > now() then (select to_jsonb(q.photos) from public.agg_request_private q where q.request_id = r.id) else '[]' end);
  end if;
  if r.status not in ('publicata','oferte_primite') or r.expires_at < now() then j := j - 'notes' - 'unload_conditions'; end if;
  return j;
end $$;

create or replace function public.agg_my_requests() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.agg_request_json(r) || jsonb_build_object('offers', (select count(*) from public.agg_offers o where o.request_id = r.id and o.status in ('activa','acceptata')),
    'best_ron', (select min(o.total_ron) from public.agg_offers o where o.request_id = r.id and o.status = 'activa'), 'order_id', (select o.id from public.agg_orders o where o.request_id = r.id and o.status <> 'anulat')) order by r.created_at desc), '[]')
  from public.agg_requests r where r.client_id = auth.uid()
$$;
create or replace function public.agg_cancel_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid();
begin
  update public.agg_requests set status = 'anulata' where id = p_id and client_id = u and status in ('publicata','oferte_primite');
  if not found then raise exception 'Cererea nu mai poate fi anulată.'; end if;
  perform private.agg_notify(v.user_id, 'comanda', 'Cererea a fost anulată de client', null, '#/cerere/' || p_id) from public.agg_offers o join public.agg_providers v on v.id = o.provider_id where o.request_id = p_id and o.status = 'activa';
  update public.agg_offers set status = 'neacceptata' where request_id = p_id and status = 'activa';
end $$;

-- ---------- oferte ----------
create or replace function public.agg_submit_offer(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r public.agg_requests; cfg public.agg_config; o public.agg_offers; old public.agg_offers;
  net numeric; med numeric; n int; today date := (now() at time zone 'Europe/Bucharest')::date; need_m boolean; need_t boolean;
begin
  perform private.rate_limit('agg_oferta_ora', 60, interval '1 hour');
  select * into cfg from public.agg_config;
  select * into r from public.agg_requests where id = nullif(p->>'request_id', '')::uuid for update;
  if r.id is null or r.status not in ('publicata','oferte_primite') or r.expires_at < now() then raise exception 'Cererea nu mai primește oferte.'; end if;
  if r.client_id = v.user_id then raise exception 'Nu poți oferta la propria cerere.' using errcode = '42501'; end if;
  if not private.agg_eligible(v, r.mode) then raise exception 'Rolul tău nu se potrivește cu această cerere.' using errcode = '42501'; end if;
  if cfg.require_verified and not (v.supplier_verified or v.transporter_verified) then raise exception 'Firma ta așteaptă verificarea administratorului. Vei putea trimite oferte după aprobare.' using errcode = '42501'; end if;
  if cfg.commission_mode = 'abonament' and cfg.subscription_ron > 0 and coalesce(v.subscription_until, '-infinity') < today then raise exception 'Ai nevoie de un abonament activ ca să trimiți oferte.' using errcode = '42501'; end if;
  select * into old from public.agg_offers where request_id = r.id and provider_id = v.id;
  if old.status in ('respinsa','acceptata') then raise exception 'Oferta nu mai poate fi modificată.'; end if;
  need_m := r.mode <> 'transport'; need_t := r.mode <> 'material';
  o.request_id := r.id; o.provider_id := v.id; o.material_ron := 0; o.transport_ron := 0;
  if need_m then
    o.material_unit_ron := private.agg_num(p, 'material_unit_ron', 'preț material', 0.01, 99999, true); o.price_unit := private.agg_pick(p, 'price_unit', 'unitatea prețului', array['t','m3']);
    o.qty := case when r.unit = o.price_unit then r.qty else private.agg_num(p, 'qty', 'cantitatea ofertată', 0.1, 100000, true) end;
    o.material_ron := round(o.material_unit_ron * o.qty, 2);
  end if;
  if need_t then
    o.transport_basis := private.agg_pick(p, 'transport_basis', 'mod de tarifare transport', array['cursa','km','tona','ora']); o.transport_rate_ron := private.agg_num(p, 'transport_rate_ron', 'tarif transport', 0, 99999, true);
    o.transport_units := private.agg_num(p, 'transport_units', 'număr de unități de transport', 0.1, 100000, true); o.transport_ron := round(o.transport_rate_ron * o.transport_units, 2);
  end if;
  o.vat_mode := private.agg_pick(p, 'vat_mode', 'TVA', array['inclus','exclus','neplatitor']); o.vat_rate := case when o.vat_mode = 'neplatitor' then 0 else cfg.vat_rate end;
  net := o.material_ron + o.transport_ron; o.total_ron := round(case when o.vat_mode = 'exclus' then net * (1 + o.vat_rate / 100) else net end, 2);
  if o.total_ron <= 0 then raise exception 'Prețul total trebuie să fie mai mare decât zero.' using errcode = '22023'; end if;
  o.trips := private.agg_num(p, 'trips', 'număr de curse', 1, 5000, need_t); o.qty_available := private.agg_num(p, 'qty_available', 'cantitate disponibilă', 0, 9999999);
  o.delivery_date := private.agg_date(p, 'delivery_date', 'data livrării', 180); o.valid_until := private.agg_date(p, 'valid_until', 'valabilitatea ofertei', 60);
  o.origin := private.agg_txt(p, 'origin', 'proveniența materialului', 200, need_m); o.docs := private.agg_paths(p, 'docs', 5); o.notes := private.agg_txt(p, 'notes', 'observații', 1000);
  o.recalc_mode := private.agg_pick(p, 'recalc_mode', 'recalculare', array['real','fix'], 'real'); o.tolerance_pct := coalesce(private.agg_num(p, 'tolerance_pct', 'toleranță', 0, 30), 10);
  o.distance_km := private.agg_km(v.lat, v.lng, r.lat_approx, r.lng_approx);
  insert into public.agg_offers as x (request_id, provider_id, material_unit_ron, price_unit, qty, material_ron, transport_basis, transport_rate_ron, transport_units, transport_ron, vat_mode, vat_rate, total_ron, trips, qty_available, delivery_date, valid_until, origin, docs, notes, recalc_mode, tolerance_pct, distance_km)
  values (o.request_id, o.provider_id, o.material_unit_ron, o.price_unit, o.qty, o.material_ron, o.transport_basis, o.transport_rate_ron, o.transport_units, o.transport_ron, o.vat_mode, o.vat_rate, o.total_ron, o.trips, o.qty_available, o.delivery_date, o.valid_until, o.origin, o.docs, o.notes, o.recalc_mode, o.tolerance_pct, o.distance_km)
  on conflict (request_id, provider_id) do update set material_unit_ron = excluded.material_unit_ron, price_unit = excluded.price_unit, qty = excluded.qty, material_ron = excluded.material_ron, transport_basis = excluded.transport_basis, transport_rate_ron = excluded.transport_rate_ron,
    transport_units = excluded.transport_units, transport_ron = excluded.transport_ron, vat_mode = excluded.vat_mode, vat_rate = excluded.vat_rate, total_ron = excluded.total_ron, trips = excluded.trips, qty_available = excluded.qty_available, delivery_date = excluded.delivery_date, valid_until = excluded.valid_until,
    origin = excluded.origin, docs = excluded.docs, notes = excluded.notes, recalc_mode = excluded.recalc_mode, tolerance_pct = excluded.tolerance_pct, distance_km = excluded.distance_km, revision = x.revision + 1, status = 'activa', updated_at = now()
  returning * into o;
  insert into public.agg_offer_history(offer_id, revision, data) values (o.id, o.revision, private.agg_offer_json(o));
  insert into public.agg_threads(request_id, provider_id) values (r.id, v.id) on conflict do nothing;
  update public.agg_requests set status = 'oferte_primite' where id = r.id and status = 'publicata';
  -- semnal antifraudă: preț de material mult sub mediana ultimelor 90 de zile
  if need_m then
    select percentile_cont(0.5) within group (order by case when f.vat_mode = 'exclus' then f.material_unit_ron * (1 + f.vat_rate / 100) else f.material_unit_ron end), count(*) into med, n
      from public.agg_offers f join public.agg_requests q on q.id = f.request_id where q.category = r.category and f.price_unit = o.price_unit and f.provider_id <> v.id and f.created_at > now() - interval '90 days';
    if n >= 5 and o.material_unit_ron < med * 0.4 and not exists (select 1 from public.agg_flags where offer_id = o.id and not resolved) then
      insert into public.agg_flags(kind, provider_id, offer_id, details) values ('pret_neobisnuit', v.id, o.id, 'Preț ' || o.material_unit_ron || ' lei/' || o.price_unit || ', mediana ' || round(med, 2)); end if;
  end if;
  perform private.agg_notify(r.client_id, 'oferta_primita', case when o.revision > 1 then 'Ofertă actualizată de la ' else 'Ofertă nouă de la ' end || v.name, 'Total ' || o.total_ron || ' lei', '#/cerere/' || r.id);
  return o.id;
end $$;

create or replace function public.agg_my_offers() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.agg_offer_json(o) || jsonb_build_object('request', private.agg_request_json(r), 'order_id', (select x.id from public.agg_orders x where x.offer_id = o.id and x.status <> 'anulat')) order by o.updated_at desc), '[]')
  from public.agg_offers o join public.agg_providers v on v.id = o.provider_id join public.agg_requests r on r.id = o.request_id where v.user_id = auth.uid()
$$;
create or replace function public.agg_close_offer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o record;
begin
  select f.id, f.status, f.request_id, v.user_id as pu, v.name, r.client_id as cu into o from public.agg_offers f join public.agg_providers v on v.id = f.provider_id join public.agg_requests r on r.id = f.request_id where f.id = p_id for update of f;
  if o.id is null or u is distinct from o.pu and u is distinct from o.cu then raise exception 'Oferta nu există.' using errcode = '42501'; end if;
  if o.status <> 'activa' then raise exception 'Oferta nu mai este activă.'; end if;
  if u = o.pu then update public.agg_offers set status = 'retrasa', updated_at = now() where id = p_id; perform private.agg_notify(o.cu, 'oferta_primita', o.name || ' și-a retras oferta', null, '#/cerere/' || o.request_id);
  else update public.agg_offers set status = 'respinsa', updated_at = now() where id = p_id; perform private.agg_notify(o.pu, 'comanda', 'Oferta ta a fost respinsă', null, '#/cerere/' || o.request_id); end if;
end $$;

create or replace function private.agg_commission(p_mode text, p_value numeric, p_total numeric) returns numeric language sql immutable set search_path = '' as $$
  select round(case p_mode when 'procent' then p_total * p_value / 100 when 'fix' then least(p_value, p_total) else 0 end, 2)
$$;
create or replace function private.agg_event(p_order uuid, p_event text, p_role text, p_note text default null) returns void language sql security definer set search_path = '' as $$
  insert into public.agg_order_events(order_id, event, by_role, note) values (p_order, p_event, p_role, p_note)
$$;

create or replace function public.agg_accept_offer(p_id uuid, p_payment text, p_total numeric, p_terms boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_offers; r public.agg_requests; v public.agg_providers; pm public.agg_payment_methods; cfg public.agg_config; ord uuid; pay uuid; lim numeric; val numeric; com numeric; n record;
begin
  select q.* into r from public.agg_requests q join public.agg_offers f on f.request_id = q.id where f.id = p_id for update of q;   -- blocarea cererii: o singură ofertă acceptată
  if r.id is null or r.client_id is distinct from u then raise exception 'Oferta nu există.' using errcode = '42501'; end if;
  if r.status not in ('publicata','oferte_primite') then raise exception 'Ai acceptat deja o ofertă pentru această cerere.'; end if;
  select * into o from public.agg_offers where id = p_id for update; select * into v from public.agg_providers where id = o.provider_id;
  if o.status <> 'activa' then raise exception 'Oferta nu mai este activă.'; end if;
  if o.valid_until < (now() at time zone 'Europe/Bucharest')::date then raise exception 'Oferta a expirat. Cere furnizorului să o actualizeze.'; end if;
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
  insert into public.agg_orders(request_id, offer_id, client_id, provider_id, terms, qty_est, qty_unit, total_est_ron, payment_method, commission_mode, commission_value, commission_ron)
  values (r.id, o.id, u, v.id, private.agg_offer_json(o), coalesce(o.qty, o.transport_units), coalesce(o.price_unit, o.transport_basis), o.total_ron, pm.code, cfg.commission_mode, val, com) returning id into ord;
  insert into public.agg_order_pins(order_id, pin) values (ord, lpad(((('x' || substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0'));
  insert into public.agg_payments(order_id, method, amount_ron) values (ord, pm.code, o.total_ron) returning id into pay;
  insert into public.agg_payment_splits(payment_id, beneficiary, provider_id, amount_ron) values (pay, 'furnizor', v.id, o.total_ron - com), (pay, 'platforma', null, com);
  update public.agg_requests set status = 'acceptata' where id = r.id; update public.agg_offers set status = 'acceptata' where id = o.id;
  for n in update public.agg_offers f set status = 'neacceptata' from public.agg_providers x where f.request_id = r.id and f.id <> o.id and f.status = 'activa' and x.id = f.provider_id returning x.user_id loop
    perform private.agg_notify(n.user_id, 'comanda', 'Clientul a ales altă ofertă', null, '#/cerere/' || r.id); end loop;
  perform private.agg_event(ord, 'oferta_acceptata', 'client');
  perform private.agg_notify(v.user_id, 'oferta_acceptata', 'Oferta ta a fost acceptată', 'Total ' || o.total_ron || ' lei · confirmă comanda', '#/comanda/' || ord);
  return ord;
end $$;

-- ---------- mesaje ----------
create or replace function private.agg_side(p_request uuid, p_provider uuid) returns text language sql stable security definer set search_path = '' as $$
  select case when (select client_id from public.agg_requests where id = p_request) = auth.uid() then 'client' when (select user_id from public.agg_providers where id = p_provider and active) = auth.uid() then 'provider' end
$$;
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
    if not private.agg_eligible((select v from public.agg_providers v where v.id = p_provider), r.mode) then raise exception 'Rolul tău nu se potrivește cu această cerere.' using errcode = '42501'; end if;
    insert into public.agg_threads(request_id, provider_id) values (p_request, p_provider);
  end if;
  insert into public.agg_messages(request_id, provider_id, from_client, body, at) values (p_request, p_provider, s = 'client', b, clock_timestamp());
  update public.agg_threads set last_at = clock_timestamp(), client_read_at = case when s = 'client' then clock_timestamp() else client_read_at end, provider_read_at = case when s = 'provider' then clock_timestamp() else provider_read_at end where request_id = p_request and provider_id = p_provider;
  tgt := case when s = 'client' then (select user_id from public.agg_providers where id = p_provider) else r.client_id end;
  if not exists (select 1 from public.agg_notifications where user_id = tgt and kind = 'mesaj' and read_at is null and link = '#/mesaje/' || p_request || '/' || p_provider) then
    perform private.agg_notify(tgt, 'mesaj', 'Mesaj nou de la ' || case when s = 'client' then 'client' else (select name from public.agg_providers where id = p_provider) end, left(b, 120), '#/mesaje/' || p_request || '/' || p_provider); end if;
end $$;
create or replace function public.agg_get_messages(p_request uuid, p_provider uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s text := private.agg_side(p_request, p_provider);
begin
  if s is null then raise exception 'Nu ai acces la această conversație.' using errcode = '42501'; end if;
  update public.agg_threads set client_read_at = case when s = 'client' then clock_timestamp() else client_read_at end, provider_read_at = case when s = 'provider' then clock_timestamp() else provider_read_at end where request_id = p_request and provider_id = p_provider;
  update public.agg_notifications set read_at = now() where user_id = auth.uid() and read_at is null and link = '#/mesaje/' || p_request || '/' || p_provider;
  return jsonb_build_object('side', s, 'with', case when s = 'client' then (select name from public.agg_providers where id = p_provider) else 'Client' end,
    'request', (select private.agg_request_json(r) from public.agg_requests r where r.id = p_request),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.from_client = (s = 'client'), 'body', m.body, 'at', m.at) order by m.id), '[]') from (select * from public.agg_messages where request_id = p_request and provider_id = p_provider order by id desc limit 200) m));
end $$;
create or replace function public.agg_my_threads() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('request_id', t.request_id, 'provider_id', t.provider_id, 'with', case when r.client_id = auth.uid() then v.name else 'Client din ' || r.locality end, 'title', c.name || ' · ' || r.locality, 'last', l.body, 'at', t.last_at,
      'unread', (select count(*) from public.agg_messages m where m.request_id = t.request_id and m.provider_id = t.provider_id and case when r.client_id = auth.uid() then not m.from_client and m.at > t.client_read_at else m.from_client and m.at > t.provider_read_at end)) order by t.last_at desc), '[]')
  from public.agg_threads t join public.agg_requests r on r.id = t.request_id join public.agg_providers v on v.id = t.provider_id join public.agg_categories c on c.slug = r.category
  join lateral (select body from public.agg_messages m where m.request_id = t.request_id and m.provider_id = t.provider_id order by m.id desc limit 1) l on true
  where auth.uid() in (r.client_id, v.user_id)
$$;

-- ---------- comenzi ----------
create or replace function private.agg_order_role(o public.agg_orders) returns text language sql stable security definer set search_path = '' as $$
  select case when o.client_id = auth.uid() then 'client' when (select user_id from public.agg_providers where id = o.provider_id) = auth.uid() then 'provider' when private.is_admin() then 'admin' end
$$;
-- recalcularea după cantitatea cântărită, exact după condițiile acceptate; peste toleranță se plătește doar cu acordul clientului
create or replace function private.agg_recalc(o public.agg_orders) returns numeric language plpgsql immutable set search_path = '' as $$
declare t jsonb := o.terms; q numeric; net numeric; mat numeric := (t->>'material_ron')::numeric; tr numeric := (t->>'transport_ron')::numeric;
begin
  if t->>'recalc_mode' = 'fix' or o.qty_delivered is null then return o.total_est_ron; end if;
  q := o.qty_delivered;
  if q > o.qty_est * (1 + (t->>'tolerance_pct')::numeric / 100) and not o.qty_over_ok then q := round(o.qty_est * (1 + (t->>'tolerance_pct')::numeric / 100), 2); end if;
  if t->>'material_unit_ron' is not null then mat := round((t->>'material_unit_ron')::numeric * q, 2); end if;
  if t->>'transport_basis' = 'tona' and coalesce(t->>'price_unit', 't') = 't' then tr := round((t->>'transport_rate_ron')::numeric * q, 2); end if;
  net := mat + tr;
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
    'files', (select coalesce(jsonb_agg(jsonb_build_object('kind', f.kind, 'path', f.path, 'name', f.name, 'by', f.by_role, 'at', f.at) order by f.id), '[]') from public.agg_order_files f where f.order_id = o.id),
    'review', (select jsonb_build_object('rating', w.rating, 'comment', w.comment) from public.agg_reviews w where w.order_id = o.id));
end $$;
create or replace function public.agg_my_orders() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'role', case when o.client_id = auth.uid() then 'client' else 'provider' end, 'provider', v.name, 'total_ron', coalesce(o.total_final_ron, o.total_est_ron), 'created_at', o.created_at, 'request', private.agg_request_json(r), 'reviewed', exists (select 1 from public.agg_reviews w where w.order_id = o.id)) order by o.created_at desc), '[]')
  from public.agg_orders o join public.agg_providers v on v.id = o.provider_id join public.agg_requests r on r.id = o.request_id where auth.uid() in (o.client_id, v.user_id)
$$;

create or replace function private.agg_sync_money(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.agg_orders; t numeric; c numeric;
begin
  select * into o from public.agg_orders where id = p_id; t := private.agg_recalc(o); c := private.agg_commission(o.commission_mode, o.commission_value, t);
  update public.agg_orders set total_final_ron = t, commission_ron = c where id = p_id;
  update public.agg_payments set amount_ron = t where order_id = p_id and status = 'in_asteptare';
  update public.agg_payment_splits s set amount_ron = case s.beneficiary when 'platforma' then c else t - c end from public.agg_payments y where y.id = s.payment_id and y.order_id = p_id and y.status = 'in_asteptare';
end $$;

-- întoarce jsonb: { ok } sau { ok: false, message } (PIN greșit: încercarea trebuie salvată, deci nu aruncăm eroare)
create or replace function public.agg_order_action(p_id uuid, p_action text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_orders; s text; md text; pu uuid; why text; tgt uuid; st text; msg text; pin public.agg_order_pins; q numeric; t text;
begin
  select * into o from public.agg_orders where id = p_id for update; s := private.agg_order_role(o);
  if o.id is null or s is null or s = 'admin' then raise exception 'Comanda nu există.' using errcode = '42501'; end if;
  select mode into md from public.agg_requests where id = o.request_id; select user_id into pu from public.agg_providers where id = o.provider_id;
  tgt := case when s = 'client' then pu else o.client_id end; st := o.status;
  case p_action
  when 'confirma' then if s <> 'provider' or st <> 'oferta_acceptata' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'confirmata'; msg := 'Furnizorul a confirmat comanda';
  when 'incarcare' then if s <> 'provider' or st <> 'confirmata' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'incarcare'; msg := 'Comanda ta se încarcă';
  when 'transport' then if s <> 'provider' or st <> 'incarcare' or md = 'material' then raise exception 'Acțiune nepermisă în acest stadiu.'; end if; st := 'in_transport'; msg := 'Marfa este în drum spre tine';
  when 'cantitate' then
    if s <> 'provider' or st not in ('incarcare','in_transport','livrat') or exists (select 1 from public.agg_payments where order_id = o.id and status = 'incasata') then raise exception 'Cantitatea nu mai poate fi modificată.'; end if;
    q := private.agg_num(p, 'qty', 'cantitatea livrată', 0.01, 100000, true);
    update public.agg_orders set qty_delivered = q, qty_over_ok = false, qty_over = (o.terms->>'recalc_mode') = 'real' and q > o.qty_est * (1 + (o.terms->>'tolerance_pct')::numeric / 100) where id = o.id returning * into o;
    perform private.agg_sync_money(o.id); msg := case when o.qty_over then 'Cantitatea depășește toleranța: ai nevoie să decizi' else 'Cantitatea cântărită a fost înregistrată' end; why := q || ' ' || coalesce(o.qty_unit, '');
  when 'accepta_diferenta' then if s <> 'client' or not o.qty_over or o.qty_over_ok or st in ('finalizat','anulat') then raise exception 'Nu există o diferență de aprobat.'; end if;
    update public.agg_orders set qty_over_ok = true where id = o.id; perform private.agg_sync_money(o.id); msg := 'Clientul a acceptat cantitatea suplimentară';
  when 'livrat_pin', 'livrat_client' then
    if not (st = 'in_transport' or st = 'incarcare' and md = 'material') then raise exception 'Livrarea se confirmă după ce marfa a plecat.'; end if;
    if p_action = 'livrat_client' then if s <> 'client' then raise exception 'Doar clientul confirmă din aplicație.' using errcode = '42501'; end if;
    else
      if s <> 'provider' then raise exception 'PIN-ul îl introduce furnizorul sau șoferul.' using errcode = '42501'; end if;
      select * into pin from public.agg_order_pins where order_id = o.id for update;
      if pin.tries >= 5 then return jsonb_build_object('ok', false, 'message', 'Prea multe încercări greșite. Clientul poate confirma livrarea din aplicație.'); end if;
      if pin.pin is distinct from regexp_replace(coalesce(p->>'pin', ''), '\s', '', 'g') then update public.agg_order_pins set tries = tries + 1 where order_id = o.id; return jsonb_build_object('ok', false, 'message', 'PIN greșit. Încercări rămase: ' || (4 - pin.tries) || '.'); end if;
    end if;
    st := 'livrat'; msg := 'Livrarea a fost confirmată'; update public.agg_orders set delivered_at = now(), delivered_by = case when p_action = 'livrat_pin' then 'pin' else 'client' end where id = o.id; perform private.agg_sync_money(o.id);
  when 'plata_primita' then if s <> 'provider' or st not in ('livrat','confirmata','incarcare','in_transport') then raise exception 'Acțiune nepermisă în acest stadiu.'; end if;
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
    if s = 'provider' then update public.agg_requests set status = 'oferte_primite' where id = o.request_id; update public.agg_offers set status = 'activa' where request_id = o.request_id and status = 'neacceptata';
    else update public.agg_requests set status = 'anulata' where id = o.request_id; end if;
  when 'disputa' then if st not in ('confirmata','incarcare','in_transport','livrat') then raise exception 'Nu poți deschide o dispută în acest stadiu.'; end if;
    why := private.agg_txt(p, 'reason', 'motivul disputei', 1000, true); st := 'in_disputa'; msg := 'S-a deschis o dispută pe comandă'; update public.agg_orders set dispute_reason = why, status_before = o.status where id = o.id;
    perform private.agg_notify(a.id, 'admin', 'Dispută nouă: comanda ' || o.number, why, '#/admin/comenzi') from public.profiles a where a.is_admin;
  else raise exception 'Acțiune necunoscută.'; end case;
  if st <> o.status then update public.agg_orders set status = st where id = o.id; end if;
  t := case when st <> o.status then st else p_action end; perform private.agg_event(o.id, t, s, why);
  perform private.agg_notify(tgt, case when st in ('livrat','finalizat') and st <> o.status then 'livrare' else 'comanda' end, msg, 'Comanda ' || o.number || coalesce(' · ' || why, ''), '#/comanda/' || o.id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.agg_add_order_file(p_id uuid, p_kind text, p_path text, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_orders; s text;
begin
  select * into o from public.agg_orders where id = p_id; s := private.agg_order_role(o);
  if o.id is null or s is null or s = 'admin' then raise exception 'Comanda nu există.' using errcode = '42501'; end if;
  if o.status in ('anulat','oferta_acceptata') then raise exception 'Documentele se adaugă după confirmarea comenzii.'; end if;
  if s = 'client' and p_kind <> 'foto_livrare' then raise exception 'Clientul poate adăuga doar fotografii.' using errcode = '42501'; end if;
  if (select count(*) from public.agg_order_files where order_id = o.id) >= 40 then raise exception 'Prea multe fișiere pe comandă.'; end if;
  perform private.assert_clean(p_name, 'nume fișier', 160);
  if coalesce(p_path, '') !~ ('^' || u::text || '/[A-Za-z0-9._-]{5,120}$') then raise exception 'Fișier invalid.' using errcode = '42501'; end if;
  insert into public.agg_order_files(order_id, kind, path, name, by_role) values (o.id, p_kind, p_path, left(coalesce(p_name, 'fișier'), 160), s);
  perform private.agg_event(o.id, 'document', s, p_kind);
  perform private.agg_notify(case when s = 'client' then (select user_id from public.agg_providers where id = o.provider_id) else o.client_id end, 'comanda', 'Document nou pe comandă', 'Comanda ' || o.number, '#/comanda/' || o.id);
end $$;
create or replace function public.agg_add_review(p_id uuid, p_rating int, p_comment text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); o public.agg_orders;
begin
  select * into o from public.agg_orders where id = p_id;
  if o.client_id is distinct from u then raise exception 'Doar clientul comenzii poate lăsa o recenzie.' using errcode = '42501'; end if;
  if o.status not in ('livrat','finalizat') then raise exception 'Poți lăsa o recenzie după livrare.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Alege între 1 și 5 stele.' using errcode = '22023'; end if;
  perform private.assert_clean(p_comment, 'comentariu', 800);
  begin insert into public.agg_reviews(order_id, provider_id, client_id, rating, comment) values (o.id, o.provider_id, u, p_rating, nullif(btrim(p_comment), ''));
  exception when unique_violation then raise exception 'Ai lăsat deja o recenzie pentru această comandă.'; end;
  perform private.agg_notify((select user_id from public.agg_providers where id = o.provider_id), 'livrare', 'Ai primit o recenzie: ' || p_rating || ' din 5', nullif(btrim(p_comment), ''), '#/comanda/' || o.id);
end $$;

-- ---------- notificări ----------
create or replace function public.agg_my_notifications() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'link', n.link, 'at', n.at, 'read', n.read_at is not null) order by n.id desc), '[]') from (select * from public.agg_notifications where user_id = auth.uid() order by id desc limit 60) n
$$;
create or replace function public.agg_read_notifications() returns void language sql security definer set search_path = '' as $$
  update public.agg_notifications set read_at = now() where user_id = auth.uid() and read_at is null
$$;

-- ---------- administrare ----------
create or replace function public.agg_admin_stats(p_days int default 90) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 3650)));
begin
  perform private.agg_assert_admin();
  return jsonb_build_object(
    'members', (select count(*) from public.agg_members), 'suppliers', (select count(*) from public.agg_providers where active and is_supplier), 'transporters', (select count(*) from public.agg_providers where active and is_transporter),
    'to_verify', (select count(*) from public.agg_providers where active and (is_supplier and not supplier_verified or is_transporter and not transporter_verified)),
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
    when 'firme' then (select jsonb_agg(x order by x.todo desc, x.created_at desc) from (select v.id, v.user_id, v.name, v.cui, v.reg_com, v.county, v.locality, v.phone, v.is_supplier, v.is_transporter, v.own_transport, v.supplier_kinds, v.supplier_verified, v.transporter_verified, v.verification_note, v.subscription_until, v.created_at, m.suspended,
        (v.is_supplier and not v.supplier_verified or v.is_transporter and not v.transporter_verified) as todo, (select c.cui_verified from public.companies c where c.id = v.company_id) as cui_verified from public.agg_providers v left join public.agg_members m on m.user_id = v.user_id where v.active and (v.name ilike q or v.cui ilike q or v.locality ilike q) limit 200) x)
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
  when 'verifica' then   -- rol: furnizor | transportator
    update public.agg_providers set supplier_verified = case when p->>'role' = 'furnizor' then is_supplier and (p->>'ok')::boolean else supplier_verified end, transporter_verified = case when p->>'role' = 'transportator' then is_transporter and (p->>'ok')::boolean else transporter_verified end,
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
    if st = 'anulat' then update public.agg_payments set status = 'anulata' where order_id = o.id and status = 'in_asteptare'; update public.agg_requests set status = 'anulata' where id = o.request_id; end if;
    perform private.agg_event(o.id, st, 'admin', note); perform private.agg_notify(x, 'comanda', 'Disputa a fost soluționată', note, '#/comanda/' || o.id) from unnest(array[o.client_id, (select user_id from public.agg_providers where id = o.provider_id)]) x where x is not null;
  when 'recenzie' then update public.agg_reviews set hidden = (p->>'hidden')::boolean where id = (p->>'id')::uuid;
  when 'semnal' then update public.agg_flags set resolved = true where id = (p->>'id')::bigint;
  when 'config' then update public.agg_config set commission_mode = private.agg_pick(p, 'commission_mode', 'tip comision', array['procent','fix','abonament']), commission_pct = private.agg_num(p, 'commission_pct', 'comision procentual', 0, 30, true), commission_fixed_ron = private.agg_num(p, 'commission_fixed_ron', 'comision fix', 0, 10000, true),
      subscription_ron = private.agg_num(p, 'subscription_ron', 'abonament', 0, 100000, true), vat_rate = private.agg_num(p, 'vat_rate', 'cota TVA', 0, 40, true), require_verified = coalesce((p->>'require_verified')::boolean, false), updated_at = now();
  when 'plata' then
    if (p->>'enabled')::boolean and (select needs_processor from public.agg_payment_methods where code = p->>'code') then raise exception 'Metoda cere integrarea unui procesator de plăți autorizat și nu poate fi activată încă.'; end if;
    update public.agg_payment_methods set enabled = (p->>'enabled')::boolean, max_pf_ron = private.agg_num(p, 'max_pf_ron', 'plafon persoane fizice', 0, 9999999), max_pj_ron = private.agg_num(p, 'max_pj_ron', 'plafon firme', 0, 9999999) where code = p->>'code';
  when 'categorie' then
    if coalesce(p->>'slug', '') !~ '^[a-z0-9-]{2,60}$' then raise exception 'Denumire invalidă.' using errcode = '22023'; end if;
    insert into public.agg_categories(slug, name, description, active) values (p->>'slug', private.agg_txt(p, 'name', 'denumire', 80, true), private.agg_txt(p, 'description', 'descriere', 300), coalesce((p->>'active')::boolean, true)) on conflict (slug) do update set name = excluded.name, description = coalesce(excluded.description, public.agg_categories.description), active = excluded.active;
  when 'granulatie' then
    if nullif(p->>'id', '') is not null then update public.agg_granulations set active = (p->>'active')::boolean where id = (p->>'id')::bigint;
    else insert into public.agg_granulations(category, label) values (nullif(p->>'category', ''), private.agg_txt(p, 'label', 'granulație', 40, true)) on conflict do nothing; end if;
  when 'fisiere_sterse' then delete from public.agg_file_trash where path in (select jsonb_array_elements_text(p->'paths'));
  else raise exception 'Operație necunoscută.'; end case;
  insert into public.audit_log(actor, op, tbl, row_id, new_data) values (auth.uid(), 'UPDATE', 'agg_admin:' || p_kind, coalesce(p->>'id', p->>'code', p->>'slug'), p - 'reason' - 'note' - 'paths');
end $$;

-- ---------- ștergerea contului (GDPR): se leagă de fluxul existent, care șterge rândul din auth.users ----------
create or replace function private.agg_on_user_delete() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  select * into v from public.agg_providers where user_id = old.id;
  insert into public.agg_file_trash(path, bucket) select f.path, 'agg-files' from public.agg_order_files f where split_part(f.path, '/', 1) = old.id::text
    union select x, 'agg-files' from public.agg_request_private q join public.agg_requests r on r.id = q.request_id, unnest(q.photos) x where r.client_id = old.id
    union select x, 'agg-files' from public.agg_offers o, unnest(o.docs) x where o.provider_id = v.id union select x, 'agg-public' from unnest(coalesce(v.photos, '{}')) x on conflict do nothing;
  update public.agg_request_private q set address = 'șters', pickup_address = null, contact_name = 'Cont șters', phone = '-', photos = '{}', lat = r.lat_approx, lng = r.lng_approx from public.agg_requests r where r.id = q.request_id and r.client_id = old.id;
  update public.agg_requests set notes = null, unload_conditions = null, status = case when status in ('publicata','oferte_primite') then 'anulata' else status end where client_id = old.id;
  delete from public.agg_messages m using public.agg_requests r where r.id = m.request_id and (r.client_id = old.id and m.from_client or m.provider_id = v.id and not m.from_client);
  update public.agg_reviews set comment = null where client_id = old.id;
  delete from public.agg_order_files where split_part(path, '/', 1) = old.id::text;
  if v.id is not null then
    update public.agg_offers set status = 'retrasa' where provider_id = v.id and status = 'activa'; update public.agg_offers set docs = '{}', notes = null where provider_id = v.id;
    delete from public.agg_products where provider_id = v.id; delete from public.agg_vehicles where provider_id = v.id;
    update public.agg_providers set active = false, name = 'Cont șters', cui = null, reg_com = null, address = null, phone = '000000', contact_name = null, description = null, schedule = null, photos = '{}', verification_note = null, supplier_verified = false, transporter_verified = false where id = v.id;
  end if;
  return old;
end $$;
create trigger agg_user_delete before delete on auth.users for each row execute function private.agg_on_user_delete();

-- ---------- drepturi ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'agg\_%' and n.nspname in ('public','private') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.nspname = 'public' and f.proname in ('agg_meta','agg_list_requests','agg_list_providers','agg_get_provider','agg_market','agg_get_request') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
  grant execute on function private.agg_can_read_file(text) to authenticated;
end $$;
