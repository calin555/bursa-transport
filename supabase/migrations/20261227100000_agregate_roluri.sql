-- Agregate: trei roluri explicite (BUYER, SUPPLIER, CARRIER), calculate din datele existente, fără coloane noi
-- și fără a muta datele. Un cont poate avea mai multe roluri. Rolul activ din interfață e doar context de afișare;
-- drepturile sunt verificate pe server prin rolurile deținute (cereri: BUYER; catalog: SUPPLIER; flotă: CARRIER;
-- ofertele: componentele acoperite de rolurile firmei, regula existentă din agg_submit_offer).

create or replace function private.agg_roles(u uuid) returns text[] language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when exists (select 1 from public.agg_members m where m.user_id = u and not m.suspended and (m.is_client_pf or m.is_client_pj)) then 'BUYER' end,
    case when v.active and v.is_supplier then 'SUPPLIER' end,
    case when v.active and (v.is_transporter or cardinality(v.services) > 0) then 'CARRIER' end], null)
  from (select 1) d left join lateral (
    select p.* from public.agg_providers p where p.user_id = u
    union all select p.* from public.agg_providers p join public.agg_provider_users pu on pu.provider_id = p.id where pu.user_id = u and pu.status = 'aprobat'
    limit 1) v on true
$$;
revoke all on function private.agg_roles(uuid) from public, anon, authenticated;

create or replace function public.agg_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); m public.agg_members; v public.agg_providers;
begin
  if u is null then return null; end if;
  select * into m from public.agg_members where user_id = u;
  select * into v from public.agg_providers where user_id = u;
  if v.id is null then select p.* into v from public.agg_providers p join public.agg_provider_users pu on pu.provider_id = p.id where pu.user_id = u and pu.status = 'aprobat'; end if;
  return jsonb_build_object(
    'member', case when m.user_id is not null then to_jsonb(m) - 'user_id' end,
    'provider', case when v.id is not null then to_jsonb(v) - 'user_id' || jsonb_build_object('rating', private.agg_rating(v.id)) end,
    'company', (select jsonb_build_object('name', c.name, 'cui', c.cui, 'phone', c.phone, 'contact', c.contact_name) from public.profiles p join public.companies c on c.id = p.company_id where p.id = u),
    'provider_role', case when v.id is null then null when v.user_id = u then 'titular' else 'autorizat' end,
    'access_request', (select jsonb_build_object('id', pu.id, 'status', pu.status, 'note', pu.note, 'provider', x.name, 'role', pu.role) from public.agg_provider_users pu join public.agg_providers x on x.id = pu.provider_id where pu.user_id = u and pu.status <> 'aprobat'),
    'verification', (select jsonb_build_object('email', pr.email_verified_at is not null, 'phone', pr.phone_verified_at is not null,
       'sms_enabled', coalesce(private.setting('sms_enabled'), 'false'::jsonb) = 'true'::jsonb, 'anaf_required', coalesce(private.setting('agg_anaf_required'), 'false'::jsonb) = 'true'::jsonb)
       from public.profiles pr where pr.id = u),
    'roles', to_jsonb(private.agg_roles(u)),
    'is_admin', private.is_admin(),
    'unread', (select count(*) from public.agg_notifications where user_id = u and read_at is null),
    'unread_messages', (select count(*) from public.agg_messages g join public.agg_threads t using (request_id, provider_id) join public.agg_requests r on r.id = g.request_id
       where (r.client_id = u and not g.from_client and g.at > t.client_read_at) or (t.provider_id = v.id and g.from_client and g.at > t.provider_read_at)));
end $$;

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
        and (nullif(p->>'section', '') is null or r.category in (select slug from public.agg_categories where section = p->>'section')) and (nullif(p->>'mode', '') is null or r.mode = p->>'mode') and (coalesce(p->>'urgent', '') <> 'true' or r.urgent)
        and (jsonb_typeof(p->'needs_any') is distinct from 'array' or r.needs && array(select jsonb_array_elements_text(p->'needs_any')))) x
    where rad is null or x.km is null or x.km <= rad) y);
end $$;

create or replace function public.agg_save_vehicle(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid;
        k text := private.agg_pick(p, 'kind', 'tip vehicul', array['basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera','pompa','finisor','compactor','excavator']); pay numeric;
begin
  -- flota: transportatori și prestatori de servicii, furnizori cu transport propriu, stații (autobetoniere, pompe, finisoare)
  if v.id is null or not ('CARRIER' = any(private.agg_roles(auth.uid())) or v.own_transport or v.supplier_kinds && array['statie_betoane','statie_asfalt']) then raise exception 'Activează întâi rolul de transportator sau transportul propriu la datele firmei.' using errcode = '42501'; end if;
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

-- Cumpărător: toate ofertele primite la cererile mele, într-o singură listă
create or replace function public.agg_received_offers() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.agg_offer_json(o) || jsonb_build_object('request', private.agg_request_json(r),
      'provider', jsonb_build_object('id', v.id, 'name', v.name, 'anaf', v.anaf_status, 'verified', v.supplier_verified or v.transporter_verified or v.services_verified))
    order by (o.status = 'activa') desc, o.updated_at desc), '[]')
  from public.agg_offers o join public.agg_requests r on r.id = o.request_id join public.agg_providers v on v.id = o.provider_id
  where r.client_id = auth.uid() and o.status <> 'retrasa'
$$;
revoke all on function public.agg_received_offers() from public, anon;
grant execute on function public.agg_received_offers() to authenticated;
