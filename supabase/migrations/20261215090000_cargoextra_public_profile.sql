-- CargoExtra: profil public de șofer/client (limbi vorbite, cod, rating), mesaje către șoferi cu traseu activ, repostare colet.
-- Fără tabele noi (RLS neschimbat). Idempotent.

-- ---------- 1. limbi vorbite ----------
create or replace function private.extra_langs_ok(p text[]) returns boolean language sql immutable set search_path = '' as $$
  select p is not null
     and coalesce(cardinality(p), 0) <= 8
     and not exists (
       select 1 from unnest(p) as x
       where x is null or x <> all (array['ro','en','de','it','es','fr','hu','pl','bg','uk','ru','pt','nl','tr','el','cs','sk','sr','hr','sv','da','no','fi'])) $$;

alter table public.extra_profiles add column if not exists languages text[] not null default '{}';
alter table public.extra_profiles drop constraint if exists extra_profiles_languages_chk;
alter table public.extra_profiles add constraint extra_profiles_languages_chk check (private.extra_langs_ok(languages));

create or replace function public.extra_set_languages(p_langs text[]) returns public.extra_profiles
language plpgsql security definer set search_path = public, private as $$
declare pr extra_profiles; l text[];
begin
  pr := private.extra_guard();
  if p_langs is null then raise exception 'Lista de limbi lipsește' using errcode = '22023'; end if;
  select coalesce(array_agg(c order by o), '{}') into l
    from (select lower(btrim(x)) as c, min(ord) as o from unnest(p_langs) with ordinality as t(x, ord) group by lower(btrim(x))) d;
  if not private.extra_langs_ok(l) then
    raise exception 'Limbi nevalide (cel mult 8 coduri dintre: ro, en, de, it, es, fr, hu, pl, bg, uk, ru, pt, nl, tr, el, cs, sk, sr, hr, sv, da, no, fi)' using errcode = '22023';
  end if;
  update extra_profiles set languages = l, updated_at = now() where user_id = auth.uid() returning * into pr;
  return pr;
end $$;

-- ---------- 2. profil public (fără date de contact, CUI, note de verificare, adrese) ----------
create or replace function public.extra_public_profile(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare pr extra_profiles;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat' using errcode = '42501'; end if;
  if not private.extra_flag('cargoextra_enabled', false) and not private.is_admin() then
    raise exception 'CargoExtra nu este activ încă' using errcode = '42501';
  end if;
  select * into pr from extra_profiles where user_id = p_user;
  if not found then return null; end if;
  return jsonb_build_object(
    'user_id', pr.user_id,
    'display_name', pr.display_name,
    'role', pr.role,
    'kind', case when pr.role in ('firma_expeditor','firma_transport') or pr.company_id is not null then 'firma' else 'persoana' end,
    'member_since', extract(year from pr.created_at)::int,
    'verified', pr.verification = 'verificat',
    'languages', to_jsonb(pr.languages),
    'code', 'CX-' || upper(substr(replace(pr.user_id::text, '-', ''), 1, 6)),
    'rating_avg', (select round(avg(stars)::numeric, 2) from extra_ratings where ratee_user = p_user and not hidden),
    'rating_count', (select count(*)::int from extra_ratings where ratee_user = p_user and not hidden),
    'delivered_as_driver', (select count(*)::int from extra_orders where status = 'livrat' and driver_user = p_user),
    'active_routes', (select count(*)::int from extra_routes where status = 'activ' and driver_user = p_user));
end $$;

-- ---------- 3. mesaje: expeditorul poate porni o discuție cu un șofer care are traseu activ ----------
create or replace function public.extra_send_message(p_parcel uuid, p_driver uuid, p_body text) returns public.extra_messages
language plpgsql security definer set search_path = public, private as $$
declare pc extra_parcels; m extra_messages; body text := btrim(coalesce(p_body, '')); recipient uuid; dpr extra_profiles;
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_msg', 60, interval '1 hour');
  perform private.extra_req(char_length(body) between 1 and 2000, 'Mesajul are între 1 și 2000 de caractere');
  perform private.assert_clean(body, 'mesaj', 2000);
  select * into pc from extra_parcels where id = p_parcel;
  if not found then raise exception 'Coletul nu există' using errcode = '22023'; end if;
  if auth.uid() = pc.sender_user then
    if not exists (select 1 from extra_offers where parcel_id = p_parcel and driver_user = p_driver) and not exists (select 1 from extra_messages where parcel_id = p_parcel and driver_user = p_driver) then
      -- discuție nouă: doar cu un șofer care are cel puțin un traseu activ, pe un colet încă deschis
      if p_driver is null or p_driver = pc.sender_user
         or not exists (select 1 from extra_routes where driver_user = p_driver and status = 'activ') then
        raise exception 'Nu există o discuție cu acest transportator pentru coletul tău' using errcode = '22023'; end if;
      if pc.status not in ('publicat','oferta_primita') then
        raise exception 'Coletul nu mai este disponibil pentru discuții noi' using errcode = '22023'; end if;
    end if;
    recipient := p_driver;
  elsif auth.uid() = p_driver then
    select * into dpr from extra_profiles where user_id = auth.uid();
    if not private.extra_is_driver_role(dpr.role) then raise exception 'Doar transportatorii pot deschide discuții' using errcode = '42501'; end if;
    if pc.status not in ('publicat','oferta_primita') and not exists (select 1 from extra_offers where parcel_id = p_parcel and driver_user = p_driver) then
      raise exception 'Coletul nu mai este disponibil' using errcode = '22023'; end if;
    recipient := pc.sender_user;
  else
    raise exception 'Nu participi la această discuție' using errcode = '42501';
  end if;
  insert into extra_messages(parcel_id, driver_user, author_user, body) values (p_parcel, p_driver, auth.uid(), body) returning * into m;
  perform private.extra_notify(recipient, 'Mesaj nou – colet ' || pc.code, left(body, 80), '#/extra/colet/' || pc.id,
                               'extra-msg:' || p_parcel || ':' || p_driver || ':' || recipient || ':' || to_char(now(), 'YYYYMMDDHH24'));
  return m;
end $$;

-- ---------- 4. repostare colet (noi date, ofertele rămân) ----------
create or replace function public.extra_repost_parcel(p_parcel uuid, p_available_from date, p_deliver_by date) returns public.extra_parcels
language plpgsql security definer set search_path = public, private as $$
declare pc extra_parcels;
begin
  perform private.extra_guard();
  perform private.rate_limit('extra_repost', 30, interval '1 day');
  select * into pc from extra_parcels where id = p_parcel for update;
  if not found or pc.sender_user is distinct from auth.uid() then raise exception 'Coletul nu există sau nu îți aparține' using errcode = '42501'; end if;
  if pc.status not in ('publicat','oferta_primita') then raise exception 'Coletul nu mai poate fi repostat' using errcode = '22023'; end if;
  perform private.extra_req(p_available_from is not null and p_deliver_by is not null, 'Datele sunt obligatorii');
  perform private.extra_req(p_available_from >= current_date, 'Data de preluare nu poate fi în trecut');
  perform private.extra_req(p_deliver_by >= p_available_from, 'Termenul de livrare nu poate fi înainte de data de preluare');
  perform private.extra_req(p_deliver_by <= current_date + 120, 'Termenul de livrare poate fi cel mult peste 120 de zile');
  update extra_parcels set available_from = p_available_from, deliver_by = p_deliver_by, updated_at = now() where id = p_parcel returning * into pc;
  return pc;
end $$;

-- ---------- drepturi de execuție ----------
revoke all on function private.extra_langs_ok(text[]) from public, anon, authenticated;
revoke all on function public.extra_set_languages(text[]) from public, anon, authenticated;
revoke all on function public.extra_public_profile(uuid) from public, anon, authenticated;
revoke all on function public.extra_repost_parcel(uuid, date, date) from public, anon, authenticated;
revoke all on function public.extra_send_message(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.extra_set_languages(text[]) to authenticated;
grant execute on function public.extra_public_profile(uuid) to authenticated;
grant execute on function public.extra_repost_parcel(uuid, date, date) to authenticated;
grant execute on function public.extra_send_message(uuid, uuid, text) to authenticated;
