-- Agregate: verificarea obligatorie a firmelor la ANAF (PlatitorTvaRest v9) și a reprezentantului.
--  • Interogarea ANAF se face DOAR pe server (funcția edge anaf-verify, cu cheia service role). Rezultatele ajung în private.anaf_cache
--    prin public.anaf_record (executabilă doar de service_role); clientul nu poate scrie nimic din ce se consideră „oficial”.
--  • agg_save_provider ia denumirea și nr. de registru din cache-ul ANAF (needitabile); CUI negăsit sau firmă radiată → înscriere blocată;
--    ANAF indisponibil → firma se salvează în „verificare în așteptare” (ciornă), fără drept de ofertare.
--  • Ofertele noi se blochează pe server (trigger pe agg_offers) dacă firma nu e verificată ANAF, e inactivă fiscal sau reprezentantul nu e aprobat.
--  • Reverificare la 7 zile (cron → anaf-verify mode=reverify, loturi de max. 100 CUI, 1 cerere/secundă), cu notificări la trecerea în inactiv.
--  • Comportamentul blocant e sub feature flag-ul private.app_settings.agg_anaf_required (implicit false).

insert into private.app_settings(key, value) values ('agg_anaf_required', 'false'::jsonb), ('anaf_reverify_url', 'null'::jsonb) on conflict (key) do nothing;

-- ---------- cache și audit ANAF (schema private: fără acces din API) ----------
create table if not exists private.anaf_cache (
  cui text primary key check (cui ~ '^[0-9]{2,10}$'),
  status text not null check (status in ('found','not_found','unavailable')),
  data jsonb, raw jsonb,
  checked_at timestamptz,                 -- ultimul răspuns valid (found / not_found)
  last_try_at timestamptz not null default now(), attempts int not null default 0, last_error text,
  next_check_at timestamptz not null default now()
);
create table if not exists private.anaf_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), cui text, source text not null, status text not null,
  http int, ms int, user_id uuid, detail text
);
create index if not exists anaf_audit_at_idx on private.anaf_audit(at);
create index if not exists anaf_audit_user_idx on private.anaf_audit(user_id, at);

-- ---------- firme: statut ANAF + reprezentant ----------
alter table public.agg_providers
  add column if not exists anaf_status text not null default 'in_asteptare' check (anaf_status in ('verificata','in_asteptare','negasita','inactiva','radiata')),
  add column if not exists anaf_data jsonb,
  add column if not exists anaf_checked_at timestamptz,
  add column if not exists anaf_source text,
  add column if not exists rep_role text check (rep_role in ('titular','administrator','imputernicit')),
  add column if not exists rep_docs text[] not null default '{}' check (cardinality(rep_docs) <= 5),
  add column if not exists rep_status text not null default 'lipsa' check (rep_status in ('lipsa','in_asteptare','verificat','respins')),
  add column if not exists rep_note text,
  add column if not exists rep_decided_at timestamptz;

-- utilizatori autorizați suplimentari ai aceleiași firme (CUI unic, mai mulți utilizatori) și cererile de acces
create table if not exists public.agg_provider_users (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.agg_providers(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('administrator','imputernicit','angajat')),
  status text not null default 'in_asteptare' check (status in ('in_asteptare','aprobat','respins')),
  docs text[] not null default '{}' check (cardinality(docs) <= 5), message text, note text,
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid
);
create index if not exists agg_provider_users_provider_idx on public.agg_provider_users(provider_id);
alter table public.agg_provider_users enable row level security;
revoke all on public.agg_provider_users from anon, authenticated;

-- ---------- interpretarea răspunsului ANAF v9 (un element din „found”) ----------
create or replace function private.anaf_parse(item jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare g jsonb := coalesce(item->'date_generale', '{}'); a jsonb := coalesce(item->'adresa_sediu_social', '{}'); si jsonb := coalesce(item->'stare_inactiv', '{}');
  st text := upper(coalesce(g->>'stare_inregistrare', '')); struck boolean; inactive boolean; susp boolean; state text;
  c text[];
begin
  struck := nullif(btrim(coalesce(si->>'dataRadiere', '')), '') is not null or st like 'RADIERE%';
  inactive := coalesce((si->>'statusInactivi')::boolean, false);
  susp := st like 'SUSPENDARE%';
  state := case when struck then 'radiata' when inactive or susp then 'inactiva' else 'verificata' end;
  return jsonb_strip_nulls(jsonb_build_object(
    'state', state,
    'name', left(regexp_replace(g->>'denumire', '[<>]', '', 'g'), 200),
    'cui', g->>'cui',
    'reg_com', left(nullif(btrim(g->>'nrRegCom'), ''), 40),
    'address', left(regexp_replace(nullif(btrim(g->>'adresa'), ''), '[<>]', '', 'g'), 300),
    'county', left(nullif(btrim(a->>'sdenumire_Judet'), ''), 80),
    'county_code', left(nullif(btrim(a->>'scod_JudetAuto'), ''), 3),
    'city', left(nullif(btrim(a->>'sdenumire_Localitate'), ''), 100),
    'postal_code', left(nullif(btrim(coalesce(a->>'scod_Postal', g->>'codPostal')), ''), 12),
    'caen', left(nullif(btrim(g->>'cod_CAEN'), ''), 10),
    'registration', left(nullif(btrim(g->>'stare_inregistrare'), ''), 120),
    'registered_on', left(nullif(btrim(g->>'data_inregistrare'), ''), 20),
    'legal_form', left(nullif(btrim(coalesce(nullif(g->>'forma_juridica', ''), g->>'forma_organizare')), ''), 120),
    'vat_payer', coalesce((item->'inregistrare_scop_Tva'->>'scpTVA')::boolean, false),
    'e_invoice', coalesce((g->>'statusRO_e_Factura')::boolean, false),
    'inactive', inactive, 'struck_off', struck, 'suspended', susp,
    'inactive_since', nullif(btrim(coalesce(si->>'dataInactivare', '')), ''),
    'fiscal_status', case when struck then 'Radiată' when inactive then 'Inactivă fiscal' || coalesce(' din ' || nullif(btrim(si->>'dataInactivare'), ''), '')
                          when susp then 'Activitate suspendată' else 'Activă' end
  ));
end $$;

-- statutul firmelor din Agregate după un rezultat nou din cache; notifică trecerea în / din inactivitate
create or replace function private.anaf_apply_providers(p_cui text) returns void language plpgsql security definer set search_path = '' as $$
declare ac private.anaf_cache; v public.agg_providers; ns text;
begin
  select * into ac from private.anaf_cache where cui = p_cui;
  if ac.cui is null or ac.status = 'unavailable' then return; end if;
  for v in select * from public.agg_providers where cui = p_cui and active loop
    ns := case when ac.status = 'not_found' then 'negasita' else ac.data->>'state' end;
    update public.agg_providers set anaf_status = ns, anaf_data = case when ac.status = 'found' then ac.data else anaf_data end,
           anaf_checked_at = ac.checked_at, anaf_source = 'ANAF – PlatitorTvaRest v9' where id = v.id;
    if v.anaf_status = 'verificata' and ns <> 'verificata' then
      insert into private.anaf_audit(cui, source, status, detail) values (p_cui, 'tranzitie', ns, 'verificata → ' || ns);
      perform private.agg_notify(a.id, 'admin', 'Firmă devenită ' || case ns when 'inactiva' then 'inactivă fiscal' when 'radiata' then 'radiată' else 'negăsită' end || ' la ANAF',
        v.name || ' · CUI ' || p_cui || '. Ofertele noi sunt blocate automat; comenzile existente rămân.', '#/admin/firme') from public.profiles a where a.is_admin;
      perform private.agg_notify(u, 'cont', 'Firma ta apare ' || case ns when 'inactiva' then 'inactivă fiscal' when 'radiata' then 'radiată' else 'negăsită' end || ' la ANAF',
        'Nu mai poți trimite oferte noi până la reactivarea firmei la ANAF. Comenzile și istoricul rămân neschimbate.', '#/firma-mea')
        from (select v.user_id as u union select pu.user_id from public.agg_provider_users pu where pu.provider_id = v.id and pu.status = 'aprobat') x where u is not null;
    elsif v.anaf_status in ('inactiva','radiata','negasita') and ns = 'verificata' then
      insert into private.anaf_audit(cui, source, status, detail) values (p_cui, 'tranzitie', ns, v.anaf_status || ' → verificata');
      perform private.agg_notify(v.user_id, 'cont', 'Firma ta este din nou activă la ANAF', 'Poți trimite din nou oferte.', '#/firma-mea');
    end if;
  end loop;
end $$;

-- înregistrează rezultatele unei interogări ANAF (apelată DOAR de funcția edge, cu service role)
-- p = {source, user, results: [{cui, http, ms, error, item (element din found) | not_found: true}]}
create or replace function public.anaf_record(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; c text; st text; out jsonb := '{}'; ac private.anaf_cache; src text := left(coalesce(p->>'source', 'necunoscut'), 20); usr uuid := nullif(p->>'user', '')::uuid;
begin
  for r in select * from jsonb_array_elements(coalesce(p->'results', '[]')) loop
    c := regexp_replace(coalesce(r->>'cui', ''), '\D', '', 'g');
    if c !~ '^[0-9]{2,10}$' then continue; end if;
    st := case when jsonb_typeof(r->'item') = 'object' then 'found' when coalesce((r->>'not_found')::boolean, false) then 'not_found' else 'unavailable' end;
    if st = 'unavailable' then
      insert into private.anaf_cache as k (cui, status, last_try_at, attempts, last_error, next_check_at)
        values (c, 'unavailable', now(), 1, left(r->>'error', 300), now() + interval '15 minutes')
      on conflict (cui) do update set last_try_at = now(), attempts = k.attempts + 1, last_error = left(r->>'error', 300),
        next_check_at = now() + least(interval '12 hours', interval '15 minutes' * power(2, least(k.attempts, 6)));
    else
      insert into private.anaf_cache as k (cui, status, data, raw, checked_at, last_try_at, attempts, last_error, next_check_at)
        values (c, st, case when st = 'found' then private.anaf_parse(r->'item') end, r->'item', now(), now(), 0, null, now() + interval '7 days')
      on conflict (cui) do update set status = excluded.status, data = excluded.data, raw = excluded.raw, checked_at = now(), last_try_at = now(),
        attempts = 0, last_error = null, next_check_at = excluded.next_check_at;
    end if;
    insert into private.anaf_audit(cui, source, status, http, ms, user_id, detail)
      values (c, src, st, nullif(r->>'http', '')::int, nullif(r->>'ms', '')::int, usr, left(r->>'error', 300));
    perform private.anaf_apply_providers(c);
    select * into ac from private.anaf_cache where cui = c;
    out := out || jsonb_build_object(c, private.anaf_result(ac));
  end loop;
  return out;
end $$;

create or replace function private.anaf_result(ac private.anaf_cache) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('cui', ac.cui, 'status', case when ac.status = 'unavailable' and ac.checked_at is null then 'unavailable' else ac.status end,
    'available', ac.status <> 'unavailable', 'state', ac.data->>'state', 'company', ac.data, 'checked_at', ac.checked_at)
$$;

-- înainte de o interogare din formular: validare CUI, limită pe utilizator și globală, cache de 1 oră
create or replace function public.anaf_begin(p_user uuid, p_cui text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := regexp_replace(upper(coalesce(p_cui, '')), '^RO|\s', '', 'g'); ac private.anaf_cache;
begin
  if not private.ro_cui_valid(c) then return jsonb_build_object('ok', false, 'status', 'invalid', 'reason', 'CUI invalid: cifra de control nu se potrivește.'); end if;
  if (select count(*) from private.anaf_audit where user_id = p_user and source in ('lookup','cache') and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited', 'reason', 'Prea multe verificări. Încearcă din nou peste câteva minute.'); end if;
  if (select count(*) from private.anaf_audit where source = 'lookup' and at > now() - interval '10 minutes') >= 300 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited', 'reason', 'Verificarea ANAF este foarte solicitată acum. Încearcă din nou peste câteva minute.'); end if;
  select * into ac from private.anaf_cache where cui = c;
  if ac.cui is not null and ac.status <> 'unavailable' and ac.checked_at > now() - interval '1 hour' then
    insert into private.anaf_audit(cui, source, status, user_id) values (c, 'cache', ac.status, p_user);
    perform private.anaf_apply_providers(c);
    return jsonb_build_object('ok', true, 'cui', c, 'cached', true, 'result', private.anaf_result(ac));
  end if;
  return jsonb_build_object('ok', true, 'cui', c, 'cached', false);
end $$;

-- lot pentru reverificare: CUI-urile firmelor active ajunse la termen; cel mult un lot la 50 de secunde
create or replace function public.anaf_due(p_limit int default 300) returns text[] language plpgsql security definer set search_path = '' as $$
declare r text[];
begin
  if exists (select 1 from private.anaf_audit where source = 'reverify_run' and at > now() - interval '50 seconds') then return '{}'; end if;
  select coalesce(array_agg(cui order by due), '{}') into r from (select * from (
    select distinct on (v.cui) v.cui, coalesce(k.next_check_at, '-infinity'::timestamptz) as due from public.agg_providers v left join private.anaf_cache k on k.cui = v.cui
    where v.active and v.cui ~ '^[0-9]{2,10}$' and (k.cui is null or k.next_check_at <= now())
    order by v.cui) y order by due limit least(greatest(coalesce(p_limit, 300), 1), 500)) x;
  insert into private.anaf_audit(source, status, detail) values ('reverify_run', 'start', cardinality(r) || ' CUI');
  return r;
end $$;

-- cron: pornește reverificarea (funcția edge face interogările ANAF)
create or replace function private.anaf_kick() returns int language plpgsql security definer set search_path = '' as $$
declare url text := private.setting('anaf_reverify_url') #>> '{}';
begin
  if url is null or url = '' then return 0; end if;
  perform net.http_post(url := url, body := '{"mode":"reverify"}'::jsonb, params := '{}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 120000);
  delete from private.anaf_audit where at < now() - interval '400 days';
  return 1;
exception when others then return 0;
end $$;

create or replace function private.agg_my_provider() returns public.agg_providers
language plpgsql stable security definer set search_path = '' as $$
declare v public.agg_providers; u uuid := private.agg_uid();
begin
  select * into v from public.agg_providers where user_id = u and active;
  if v.id is null then
    select p.* into v from public.agg_providers p join public.agg_provider_users pu on pu.provider_id = p.id where pu.user_id = u and pu.status = 'aprobat' and p.active;
  end if;
  if v.id is null then raise exception 'Activează mai întâi rolul de furnizor sau transportator.' using errcode = '42501'; end if;
  return v;
end $$;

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
    'is_admin', private.is_admin(),
    'unread', (select count(*) from public.agg_notifications where user_id = u and read_at is null),
    'unread_messages', (select count(*) from public.agg_messages g join public.agg_threads t using (request_id, provider_id) join public.agg_requests r on r.id = g.request_id
       where (r.client_id = u and not g.from_client and g.at > t.client_read_at) or (t.provider_id = v.id and g.from_client and g.at > t.provider_read_at)));
end $$;

create or replace function private.agg_provider_card(p public.agg_providers) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'county', p.county, 'locality', p.locality, 'is_supplier', p.is_supplier, 'supplier_kinds', p.supplier_kinds,
    'own_transport', p.own_transport, 'services', p.services, 'plants', (select count(*) from public.agg_plants s where s.provider_id = p.id), 'is_transporter', p.is_transporter, 'radius_km', p.radius_km,
    'verified', (p.supplier_verified or not p.is_supplier) and (p.transporter_verified or not p.is_transporter) and (p.services_verified or p.services = '{}'), 'services_verified', p.services_verified, 'supplier_verified', p.supplier_verified, 'transporter_verified', p.transporter_verified,
    'photo', p.photos[1], 'anaf', p.anaf_status, 'rep_ok', p.rep_status = 'verificat', 'rating', private.agg_rating(p.id), 'done', (select count(*) from public.agg_orders o where o.provider_id = p.id and o.status = 'finalizat'))
$$;

create or replace function public.agg_my_orders() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'covers', o.covers, 'flow', o.flow, 'role', case when o.client_id = auth.uid() then 'client' else 'provider' end, 'provider', v.name, 'provider_anaf', v.anaf_status, 'total_ron', coalesce(o.total_final_ron, o.total_est_ron), 'created_at', o.created_at, 'request', private.agg_request_json(r), 'reviewed', exists (select 1 from public.agg_reviews w where w.order_id = o.id)) order by o.created_at desc), '[]')
  from public.agg_orders o join public.agg_providers v on v.id = o.provider_id join public.agg_requests r on r.id = o.request_id where auth.uid() in (o.client_id, v.user_id)
$$;

create or replace function public.agg_save_provider(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); old public.agg_providers; co public.companies; v_cui text; v_name text; kinds text[]; sup boolean; tra boolean; la double precision; ln double precision; r_id uuid; svc text[]; v_docs text[] := private.agg_paths(p, 'docs', 8); v_cert text := private.agg_txt(p, 'certificates', 'certificări', 1000);
  v_strict boolean := coalesce(private.setting('agg_anaf_required'), 'false'::jsonb) = 'true'::jsonb; ac private.anaf_cache; a_st text := 'in_asteptare'; a_data jsonb; a_at timestamptz; v_reg text;
  r_docs text[] := private.agg_paths(p, 'rep_docs', 5); r_role text := nullif(p->>'rep_role', ''); r_st text; co_ok boolean;
begin
  perform private.rate_limit('agg_firma', 20, interval '1 hour');
  select * into old from public.agg_providers where user_id = u;
  select c.* into co from public.profiles pr join public.companies c on c.id = pr.company_id where pr.id = u;
  if old.id is null and exists (select 1 from public.agg_provider_users where user_id = u and status = 'aprobat') then
    raise exception 'Ești utilizator autorizat al unei firme; datele firmei le modifică titularul contului.' using errcode = '42501'; end if;
  if r_role is not null and r_role not in ('titular','administrator','imputernicit') then raise exception 'Alege calitatea în care reprezinți firma.' using errcode = '22023'; end if;
  sup := coalesce((p->>'is_supplier')::boolean, false); tra := coalesce((p->>'is_transporter')::boolean, false);
  select coalesce(array_agg(distinct x), '{}') into svc from jsonb_array_elements_text(case when jsonb_typeof(p->'services') = 'array' then p->'services' else '[]' end) x where x in ('pompare','asfaltare','utilaje');
  if not sup and not tra and svc = '{}' then raise exception 'Alege cel puțin un rol: furnizor, transportator sau servicii.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into kinds from jsonb_array_elements_text(case when jsonb_typeof(p->'supplier_kinds') = 'array' then p->'supplier_kinds' else '[]' end) x where x in ('balastiera','cariera','depozit','statie_betoane','statie_asfalt');
  if sup and cardinality(kinds) = 0 then raise exception 'Alege ce fel de furnizor ești: balastieră, carieră, depozit, stație de betoane sau stație de asfalt.' using errcode = '22023'; end if;
  -- identitatea firmei: din contul CargoBursa, dacă există; altfel CUI valid, neînregistrat de altcineva
  if co.id is not null and co.cui is not null then v_cui := upper(regexp_replace(co.cui, '\s|^RO', '', 'gi')); v_name := co.name;
  else
    v_cui := upper(regexp_replace(coalesce(p->>'cui', ''), '\s|^RO', '', 'gi')); v_name := private.agg_txt(p, 'name', 'denumire firmă', 160);
    if not private.ro_cui_valid(v_cui) then raise exception 'CUI invalid (verificăm cifra de control).' using errcode = '22023'; end if;
    if exists (select 1 from public.companies c where upper(regexp_replace(c.cui, '\s|^RO', '', 'gi')) = v_cui and c.id is distinct from co.id) then
      raise exception 'Firma cu acest CUI are deja cont pe CargoBursa. Folosește contul firmei sau scrie-ne la contact.' using errcode = '23505'; end if;
  end if;
  if exists (select 1 from public.agg_providers x where x.cui = v_cui and x.user_id is distinct from u) then
    raise exception 'Firma cu acest CUI este deja înscrisă în Agregate. Solicită acces la contul firmei.' using errcode = '23505'; end if;
  -- datele oficiale: DOAR din cache-ul ANAF scris pe server; fără rezultat recent, firma rămâne „în așteptare” (ciornă)
  v_reg := private.agg_txt(p, 'reg_com', 'nr. registrul comerțului', 40);
  select * into ac from private.anaf_cache where cui = v_cui;
  if ac.status = 'not_found' and ac.checked_at > now() - interval '1 day' then
    if v_strict then raise exception 'Firma cu CUI % nu a fost găsită în baza ANAF. Verifică CUI-ul.', v_cui using errcode = '22023'; end if;
    a_st := 'negasita';
  elsif ac.status = 'found' and ac.checked_at > now() - interval '8 days' then
    a_st := ac.data->>'state'; a_data := ac.data; a_at := ac.checked_at;
    if v_strict and a_st = 'radiata' then raise exception 'Firma apare radiată la ANAF și nu poate fi înscrisă.' using errcode = '22023'; end if;
    if v_strict then
      if co.id is null or co.cui is null then v_name := coalesce(nullif(ac.data->>'name', ''), v_name); end if;
      v_reg := coalesce(ac.data->>'reg_com', v_reg);
    end if;
  end if;
  if v_name is null then raise exception 'Completează câmpul „denumire firmă”.' using errcode = '22023'; end if;
  -- reprezentantul: aprobat deja în CargoBursa (firmă activată comercial) sau documente noi de verificat de admin
  co_ok := co.id is not null and co.commercial_status = 'approved' and upper(regexp_replace(coalesce(co.cui, ''), '\s|^RO', '', 'gi')) = v_cui;
  r_st := case when co_ok then 'verificat'
    when old.id is not null and old.cui is not distinct from v_cui and old.rep_docs = r_docs and old.rep_status in ('verificat','respins','in_asteptare') then old.rep_status
    when r_docs <> '{}' then 'in_asteptare' else 'lipsa' end;
  if coalesce(p->>'phone', '') !~ '^[+0-9 ()./-]{6,25}$' then raise exception 'Completează un telefon valid.' using errcode = '22023'; end if;
  la := private.agg_num(p, 'lat', 'punctul pe hartă', 43.5, 48.4, true); ln := private.agg_num(p, 'lng', 'punctul pe hartă', 20.1, 29.9, true);
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul.' using errcode = '22023'; end if;
  insert into public.agg_providers as v (user_id, company_id, is_supplier, supplier_kinds, own_transport, is_transporter, services, name, cui, reg_com, county, locality, address, lat, lng, radius_km, schedule, description, phone, contact_name, photos, certificates, docs, docs_updated_at, anaf_status, anaf_data, anaf_checked_at, anaf_source, rep_role, rep_docs, rep_status)
  values (u, co.id, sup, case when sup then kinds else '{}' end, sup and coalesce((p->>'own_transport')::boolean, false), tra, svc, v_name, v_cui, v_reg,
    p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true), private.agg_txt(p, 'address', 'adresă', 200), la, ln, coalesce(private.agg_num(p, 'radius_km', 'raza de livrare', 1, 500), 50),
    private.agg_txt(p, 'schedule', 'program', 200), private.agg_txt(p, 'description', 'descriere', 1500), p->>'phone', private.agg_txt(p, 'contact_name', 'persoană de contact', 120), private.agg_paths(p, 'photos', 8), v_cert, v_docs, case when v_docs <> '{}' then now() end, a_st, a_data, a_at, case when a_at is not null then 'ANAF – PlatitorTvaRest v9' end, r_role, r_docs, r_st)
  on conflict (user_id) do update set company_id = excluded.company_id, is_supplier = excluded.is_supplier, supplier_kinds = excluded.supplier_kinds, own_transport = excluded.own_transport, is_transporter = excluded.is_transporter, services = excluded.services,
    name = excluded.name, cui = excluded.cui, reg_com = excluded.reg_com, county = excluded.county, locality = excluded.locality, address = excluded.address, lat = excluded.lat, lng = excluded.lng, radius_km = excluded.radius_km,
    schedule = excluded.schedule, description = excluded.description, phone = excluded.phone, contact_name = excluded.contact_name, photos = excluded.photos, active = true, updated_at = now(),
    anaf_status = excluded.anaf_status, anaf_data = excluded.anaf_data, anaf_checked_at = excluded.anaf_checked_at, anaf_source = excluded.anaf_source,
    rep_role = excluded.rep_role, rep_docs = excluded.rep_docs, rep_status = excluded.rep_status, rep_note = case when excluded.rep_status = v.rep_status then v.rep_note end,
    certificates = excluded.certificates, docs = excluded.docs, docs_updated_at = case when excluded.docs <@ v.docs then v.docs_updated_at else now() end,
    -- schimbarea identității firmei sau a rolului anulează verificarea
    supplier_verified = v.supplier_verified and excluded.is_supplier and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    transporter_verified = v.transporter_verified and excluded.is_transporter and v.cui is not distinct from excluded.cui and v.name = excluded.name,
    services_verified = v.services_verified and excluded.services <> '{}' and excluded.services <@ v.services and v.cui is not distinct from excluded.cui and v.name = excluded.name
  returning id into r_id;
  -- documentele scoase de firmă se șterg din stocare (prin coșul de fișiere, golit de admin)
  insert into public.agg_file_trash(path, bucket) select x, 'agg-files' from unnest(coalesce(old.docs, '{}')) x where not (x = any(v_docs)) on conflict do nothing;
  insert into public.agg_file_trash(path, bucket) select x, 'agg-files' from unnest(coalesce(old.rep_docs, '{}')) x where not (x = any(r_docs)) on conflict do nothing;
  if r_st = 'in_asteptare' and (old.id is null or old.rep_status is distinct from 'in_asteptare' or old.rep_docs <> r_docs) then
    perform private.agg_notify(a.id, 'admin', 'Reprezentant de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  -- documente noi la o firmă deja înscrisă: administratorii le verifică
  if old.id is not null and exists (select 1 from unnest(v_docs) x where not (x = any(coalesce(old.docs, '{}')))) then
    perform private.agg_notify(a.id, 'admin', 'Certificări noi de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  if old.id is null then
    perform private.agg_notify(a.id, 'admin', 'Furnizor / transportator nou de verificat', v_name || ' · CUI ' || v_cui, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  end if;
  return public.agg_me();
end $$;


-- cerere de acces la o firmă deja înscrisă (în loc de firmă duplicată)
create or replace function public.agg_request_access(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.agg_uid(); v public.agg_providers; c text := upper(regexp_replace(coalesce(p->>'cui', ''), '\s|^RO', '', 'gi')); r public.agg_provider_users;
begin
  perform private.rate_limit('agg_acces', 5, interval '1 day');
  if not private.ro_cui_valid(c) then raise exception 'CUI invalid.' using errcode = '22023'; end if;
  select * into v from public.agg_providers where cui = c and active;
  if v.id is null then raise exception 'Firma nu este înscrisă încă. Înscrie-o tu.' using errcode = '22023'; end if;
  if v.user_id = u then raise exception 'Ești deja titularul contului acestei firme.'; end if;
  if exists (select 1 from public.agg_providers where user_id = u and active) then raise exception 'Contul tău are deja o firmă înscrisă.' using errcode = '42501'; end if;
  insert into public.agg_provider_users as x (provider_id, user_id, role, docs, message)
  values (v.id, u, private.agg_pick(p, 'role', 'calitatea', array['administrator','imputernicit','angajat']), private.agg_paths(p, 'docs', 5), private.agg_txt(p, 'message', 'mesaj', 500))
  on conflict (user_id) do update set provider_id = excluded.provider_id, role = excluded.role, docs = excluded.docs, message = excluded.message, status = 'in_asteptare', note = null, decided_at = null, decided_by = null, created_at = now()
    where x.status <> 'aprobat'
  returning * into r;
  if r.id is null then raise exception 'Ai deja acces la o firmă.'; end if;
  perform private.agg_notify(a.id, 'admin', 'Cerere de acces la firmă', v.name || ' · CUI ' || c, '#/admin/firme') from public.profiles a where a.is_admin and a.id <> u;
  perform private.agg_notify(v.user_id, 'cont', 'Cerere de acces la contul firmei', 'Un utilizator a cerut acces la contul firmei. Administratorul platformei verifică documentele.', '#/firma-mea');
  return public.agg_me();
end $$;

create or replace function public.agg_admin_access(p_id uuid, p_ok boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.agg_provider_users;
begin
  perform private.agg_assert_admin(); perform private.assert_clean(p_note, 'notă', 500);
  update public.agg_provider_users set status = case when p_ok then 'aprobat' else 'respins' end, note = p_note, decided_at = now(), decided_by = auth.uid()
   where id = p_id and status = 'in_asteptare' returning * into r;
  if r.id is null then raise exception 'Cererea nu mai este în așteptare.'; end if;
  perform private.agg_notify(r.user_id, 'cont', case when p_ok then 'Accesul la firmă a fost aprobat' else 'Cererea de acces a fost respinsă' end, coalesce(p_note, ''), '#/firma-mea');
end $$;

create or replace function public.agg_admin_rep(p_provider uuid, p_ok boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  perform private.agg_assert_admin(); perform private.assert_clean(p_note, 'notă', 500);
  if not p_ok and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'Scrie motivul respingerii.' using errcode = '22023'; end if;
  update public.agg_providers set rep_status = case when p_ok then 'verificat' else 'respins' end, rep_note = p_note, rep_decided_at = now()
   where id = p_provider and (rep_docs <> '{}' or not p_ok) returning * into v;
  if v.id is null then raise exception 'Firma nu are documente de reprezentare încărcate.'; end if;
  perform private.agg_notify(v.user_id, 'cont', case when p_ok then 'Reprezentantul firmei a fost aprobat' else 'Documentele de reprezentare au fost respinse' end, coalesce(p_note, ''), '#/firma-mea');
end $$;

-- blocarea ofertelor noi pe server (inclusiv apel direct la API): firmă verificată ANAF, activă fiscal, reprezentant aprobat
create or replace function private.agg_offer_gate() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  if auth.uid() is null or coalesce(private.setting('agg_anaf_required'), 'false'::jsonb) <> 'true'::jsonb then return new; end if;
  select * into v from public.agg_providers where id = new.provider_id;
  if v.anaf_status = 'inactiva' then raise exception 'Firma apare inactivă fiscal la ANAF. Nu poți trimite oferte noi până la reactivare.' using errcode = '42501'; end if;
  if v.anaf_status = 'radiata' then raise exception 'Firma apare radiată la ANAF. Nu poți trimite oferte.' using errcode = '42501'; end if;
  if v.anaf_status <> 'verificata' then raise exception 'Firma nu este încă verificată la ANAF. Deschide datele firmei și apasă „Verifică firma la ANAF”.' using errcode = '42501'; end if;
  if v.rep_status <> 'verificat' then raise exception 'Reprezentantul firmei nu este încă aprobat. Încarcă documentele de reprezentare în datele firmei.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists agg_offer_gate on public.agg_offers;
create trigger agg_offer_gate before insert on public.agg_offers for each row execute function private.agg_offer_gate();

create or replace function public.agg_admin_list(p_kind text, p_q text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || replace(replace(coalesce(btrim(p_q), ''), '%', ''), '_', '') || '%';
begin
  perform private.agg_assert_admin();
  return coalesce(case p_kind
    when 'firme' then (select jsonb_agg(x order by x.todo desc, x.created_at desc) from (select v.id, v.user_id, v.name, v.cui, v.reg_com, v.county, v.locality, v.phone, v.is_supplier, v.is_transporter, v.own_transport, v.supplier_kinds, v.supplier_verified, v.transporter_verified, v.services, v.services_verified, (select coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name, 'certificates', s.certificates, 'docs', s.docs)), '[]') from public.agg_plants s where s.provider_id = v.id) as plants, v.certificates, v.docs, v.docs_updated_at, v.anaf_status, v.anaf_data, v.anaf_checked_at, v.rep_role, v.rep_docs, v.rep_status, v.rep_note,
        (select coalesce(jsonb_agg(jsonb_build_object('id', pu.id, 'role', pu.role, 'status', pu.status, 'docs', pu.docs, 'message', pu.message, 'email', au.email, 'at', pu.created_at) order by pu.created_at desc), '[]') from public.agg_provider_users pu join auth.users au on au.id = pu.user_id where pu.provider_id = v.id) as access, v.verified_at, v.verification_note, v.subscription_until, v.created_at, m.suspended,
        (v.is_supplier and not v.supplier_verified or v.is_transporter and not v.transporter_verified or v.services <> '{}' and not v.services_verified or v.rep_status = 'in_asteptare' or exists (select 1 from public.agg_provider_users pu where pu.provider_id = v.id and pu.status = 'in_asteptare')) as todo, (select c.cui_verified from public.companies c where c.id = v.company_id) as cui_verified from public.agg_providers v left join public.agg_members m on m.user_id = v.user_id where v.active and (v.name ilike q or v.cui ilike q or v.locality ilike q) limit 200) x)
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
    union select x, 'agg-files' from public.agg_offers o, unnest(o.docs) x where o.provider_id = v.id union select x, 'agg-files' from public.agg_plants s, unnest(s.docs) x where s.provider_id = v.id union select x, 'agg-files' from unnest(coalesce(v.docs, '{}')) x union select x, 'agg-files' from unnest(coalesce(v.rep_docs, '{}')) x union select x, 'agg-files' from public.agg_provider_users pu, unnest(pu.docs) x where pu.user_id = old.id union select x, 'agg-public' from unnest(coalesce(v.photos, '{}')) x on conflict do nothing;
  update public.agg_request_private q set address = 'șters', pickup_address = null, contact_name = 'Cont șters', phone = '-', photos = '{}', lat = r.lat_approx, lng = r.lng_approx from public.agg_requests r where r.id = q.request_id and r.client_id = old.id;
  update public.agg_requests set notes = null, unload_conditions = null, status = case when status in ('publicata','oferte_primite') then 'anulata' else status end where client_id = old.id;
  delete from public.agg_messages m using public.agg_requests r where r.id = m.request_id and (r.client_id = old.id and m.from_client or m.provider_id = v.id and not m.from_client);
  update public.agg_reviews set comment = null where client_id = old.id;
  delete from public.agg_order_files where split_part(path, '/', 1) = old.id::text;
  if v.id is not null then
    update public.agg_offers set status = 'retrasa' where provider_id = v.id and status = 'activa'; update public.agg_offers set docs = '{}', notes = null where provider_id = v.id;
    update public.agg_offers set tech_notes = null where provider_id = v.id; delete from public.agg_plants where provider_id = v.id;
    delete from public.agg_products where provider_id = v.id; delete from public.agg_vehicles where provider_id = v.id;
    update public.agg_providers set active = false, name = 'Cont șters', cui = null, reg_com = null, address = null, phone = '000000', contact_name = null, description = null, schedule = null, photos = '{}', certificates = null, docs = '{}', rep_docs = '{}', rep_note = null, verification_note = null, supplier_verified = false, services_verified = false, transporter_verified = false where id = v.id;
  end if;
  return old;
end $$;

-- drepturi: funcțiile ANAF doar pentru service_role; cele de utilizator doar pentru autentificați
revoke all on function public.anaf_record(jsonb), public.anaf_begin(uuid, text), public.anaf_due(int) from public, anon, authenticated;
grant execute on function public.anaf_record(jsonb), public.anaf_begin(uuid, text), public.anaf_due(int) to service_role;
revoke all on function private.anaf_parse(jsonb), private.anaf_apply_providers(text), private.anaf_result(private.anaf_cache), private.anaf_kick(), private.agg_offer_gate() from public, anon, authenticated;
revoke all on function public.agg_request_access(jsonb), public.agg_admin_access(uuid, boolean, text), public.agg_admin_rep(uuid, boolean, text) from public, anon;
grant execute on function public.agg_request_access(jsonb), public.agg_admin_access(uuid, boolean, text), public.agg_admin_rep(uuid, boolean, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'agg-anaf-reverify') then perform cron.unschedule('agg-anaf-reverify'); end if;
    perform cron.schedule('agg-anaf-reverify', '*/30 * * * *', 'select private.anaf_kick()');
  end if;
end $$;
