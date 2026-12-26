-- Agregate: orice firmă înscrisă (furnizor, transportator sau servicii) poate trimite certificări și documente
-- la nivel de firmă (nu doar stațiile de betoane / asfalt). Documentele se văd de utilizatorii autentificați,
-- ca certificările stațiilor; administratorii primesc notificare când o firmă înscrisă adaugă documente noi.

alter table public.agg_providers
  add column if not exists certificates text check (char_length(certificates) <= 1000),
  add column if not exists docs text[] not null default '{}' check (cardinality(docs) <= 8),
  add column if not exists docs_updated_at timestamptz;

create or replace function private.agg_can_read_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or private.is_admin()
    or exists (select 1 from public.agg_plants s where p_name = any(s.docs))      -- certificările stațiilor: orice utilizator autentificat
    or exists (select 1 from public.agg_providers v where p_name = any(v.docs) and v.active)  -- certificările firmei: orice utilizator autentificat
    or exists (select 1 from public.agg_order_files f join public.agg_orders o on o.id = f.order_id left join public.agg_providers p on p.id = o.provider_id
               where f.path = p_name and auth.uid() in (o.client_id, p.user_id))
    or exists (select 1 from public.agg_offers f join public.agg_requests r on r.id = f.request_id where p_name = any(f.docs) and r.client_id = auth.uid())
    or exists (select 1 from public.agg_request_private rp join public.agg_requests r on r.id = rp.request_id
               join public.agg_providers p on p.user_id = auth.uid() and p.active join public.agg_members m on m.user_id = p.user_id and not m.suspended
               where p_name = any(rp.photos) and ((r.status in ('publicata','oferte_primite') and r.expires_at > now())
                 or exists (select 1 from public.agg_orders o where o.request_id = r.id and o.provider_id = p.id)))
  )
$$;

create or replace function public.agg_get_provider(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.agg_provider_card(v) || jsonb_build_object('cui', v.cui, 'reg_com', v.reg_com, 'address', v.address, 'lat', v.lat, 'lng', v.lng, 'schedule', v.schedule, 'description', v.description, 'photos', v.photos, 'certificates', v.certificates, 'docs', v.docs,
    'since', v.created_at::date,
    'products', (select coalesce(jsonb_agg(to_jsonb(g) - 'provider_id' order by g.category, g.granulation), '[]') from public.agg_products g where g.provider_id = v.id),
    'plants', (select coalesce(jsonb_agg(to_jsonb(s) - 'provider_id' order by s.kind, s.name), '[]') from public.agg_plants s where s.provider_id = v.id),
    'vehicles', (select coalesce(jsonb_agg(to_jsonb(h) - 'provider_id' order by h.kind, h.payload_t), '[]') from public.agg_vehicles h where h.provider_id = v.id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', w.rating, 'comment', w.comment, 'at', w.at, 'category', c.name, 'county', r.county) order by w.at desc), '[]')
       from public.agg_reviews w join public.agg_orders o on o.id = w.order_id join public.agg_requests r on r.id = o.request_id join public.agg_categories c on c.slug = r.category where w.provider_id = v.id and not w.hidden))
  from public.agg_providers v where v.id = p_id and v.active and not exists (select 1 from public.agg_members m where m.user_id = v.user_id and m.suspended)
$$;

create or replace function public.agg_save_provider(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); old public.agg_providers; co public.companies; v_cui text; v_name text; kinds text[]; sup boolean; tra boolean; la double precision; ln double precision; r_id uuid; svc text[]; v_docs text[] := private.agg_paths(p, 'docs', 8); v_cert text := private.agg_txt(p, 'certificates', 'certificări', 1000);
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
  insert into public.agg_providers as v (user_id, company_id, is_supplier, supplier_kinds, own_transport, is_transporter, services, name, cui, reg_com, county, locality, address, lat, lng, radius_km, schedule, description, phone, contact_name, photos, certificates, docs, docs_updated_at)
  values (u, co.id, sup, case when sup then kinds else '{}' end, sup and coalesce((p->>'own_transport')::boolean, false), tra, svc, v_name, v_cui, private.agg_txt(p, 'reg_com', 'nr. registrul comerțului', 40),
    p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true), private.agg_txt(p, 'address', 'adresă', 200), la, ln, coalesce(private.agg_num(p, 'radius_km', 'raza de livrare', 1, 500), 50),
    private.agg_txt(p, 'schedule', 'program', 200), private.agg_txt(p, 'description', 'descriere', 1500), p->>'phone', private.agg_txt(p, 'contact_name', 'persoană de contact', 120), private.agg_paths(p, 'photos', 8), v_cert, v_docs, case when v_docs <> '{}' then now() end)
  on conflict (user_id) do update set company_id = excluded.company_id, is_supplier = excluded.is_supplier, supplier_kinds = excluded.supplier_kinds, own_transport = excluded.own_transport, is_transporter = excluded.is_transporter, services = excluded.services,
    name = excluded.name, cui = excluded.cui, reg_com = excluded.reg_com, county = excluded.county, locality = excluded.locality, address = excluded.address, lat = excluded.lat, lng = excluded.lng, radius_km = excluded.radius_km,
    schedule = excluded.schedule, description = excluded.description, phone = excluded.phone, contact_name = excluded.contact_name, photos = excluded.photos, active = true, updated_at = now(),
    certificates = excluded.certificates, docs = excluded.docs, docs_updated_at = case when excluded.docs <@ v.docs then v.docs_updated_at else now() end,
    -- schimbarea identității firmei sau a rolului anulează verificarea
    supplier_verified = v.supplier_verified and excluded.is_supplier and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    transporter_verified = v.transporter_verified and excluded.is_transporter and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    services_verified = v.services_verified and excluded.services <> '{}' and excluded.services <@ v.services and v.cui is not distinct from excluded.cui and v.name = excluded.name
  returning id into r_id;
  -- documentele scoase de firmă se șterg din stocare (prin coșul de fișiere, golit de admin)
  insert into public.agg_file_trash(path, bucket) select x, 'agg-files' from unnest(coalesce(old.docs, '{}')) x where not (x = any(v_docs)) on conflict do nothing;
  -- documente noi la o firmă deja înscrisă: administratorii le verifică
  if old.id is not null and exists (select 1 from unnest(v_docs) x where not (x = any(coalesce(old.docs, '{}')))) then
    perform private.agg_notify(a.id, 'admin', 'Certificări noi de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  if old.id is null then
    perform private.agg_notify(a.id, 'admin', 'Furnizor / transportator nou de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  return public.agg_me();
end $$;

create or replace function public.agg_admin_list(p_kind text, p_q text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || replace(replace(coalesce(btrim(p_q), ''), '%', ''), '_', '') || '%';
begin
  perform private.agg_assert_admin();
  return coalesce(case p_kind
    when 'firme' then (select jsonb_agg(x order by x.todo desc, x.created_at desc) from (select v.id, v.user_id, v.name, v.cui, v.reg_com, v.county, v.locality, v.phone, v.is_supplier, v.is_transporter, v.own_transport, v.supplier_kinds, v.supplier_verified, v.transporter_verified, v.services, v.services_verified, (select coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name, 'certificates', s.certificates, 'docs', s.docs)), '[]') from public.agg_plants s where s.provider_id = v.id) as plants, v.certificates, v.docs, v.docs_updated_at, v.verified_at, v.verification_note, v.subscription_until, v.created_at, m.suspended,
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

create or replace function private.agg_on_user_delete() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  select * into v from public.agg_providers where user_id = old.id;
  insert into public.agg_file_trash(path, bucket) select f.path, 'agg-files' from public.agg_order_files f where split_part(f.path, '/', 1) = old.id::text
    union select x, 'agg-files' from public.agg_request_private q join public.agg_requests r on r.id = q.request_id, unnest(q.photos) x where r.client_id = old.id
    union select x, 'agg-files' from public.agg_offers o, unnest(o.docs) x where o.provider_id = v.id union select x, 'agg-files' from public.agg_plants s, unnest(s.docs) x where s.provider_id = v.id union select x, 'agg-files' from unnest(coalesce(v.docs, '{}')) x union select x, 'agg-public' from unnest(coalesce(v.photos, '{}')) x on conflict do nothing;
  update public.agg_request_private q set address = 'șters', pickup_address = null, contact_name = 'Cont șters', phone = '-', photos = '{}', lat = r.lat_approx, lng = r.lng_approx from public.agg_requests r where r.id = q.request_id and r.client_id = old.id;
  update public.agg_requests set notes = null, unload_conditions = null, status = case when status in ('publicata','oferte_primite') then 'anulata' else status end where client_id = old.id;
  delete from public.agg_messages m using public.agg_requests r where r.id = m.request_id and (r.client_id = old.id and m.from_client or m.provider_id = v.id and not m.from_client);
  update public.agg_reviews set comment = null where client_id = old.id;
  delete from public.agg_order_files where split_part(path, '/', 1) = old.id::text;
  if v.id is not null then
    update public.agg_offers set status = 'retrasa' where provider_id = v.id and status = 'activa'; update public.agg_offers set docs = '{}', notes = null where provider_id = v.id;
    update public.agg_offers set tech_notes = null where provider_id = v.id; delete from public.agg_plants where provider_id = v.id;
    delete from public.agg_products where provider_id = v.id; delete from public.agg_vehicles where provider_id = v.id;
    update public.agg_providers set active = false, name = 'Cont șters', cui = null, reg_com = null, address = null, phone = '000000', contact_name = null, description = null, schedule = null, photos = '{}', certificates = null, docs = '{}', verification_note = null, supplier_verified = false, services_verified = false, transporter_verified = false where id = v.id;
  end if;
  return old;
end $$;
