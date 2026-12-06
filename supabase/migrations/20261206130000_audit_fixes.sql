-- Remedieri din auditul din 6 decembrie 2026 (docs/AUDIT-2026-12-06.md)
--   C-1  source_url: doar linkuri https://…facebook.com/ (blochează XSS stocat prin javascript:/data:)
--   M-1  IP-ul clientului din antetul pus de Cloudflare (cf-connecting-ip), nu din X-Forwarded-For (falsificabil)
--   M-2  limită de înregistrări per IP, înaintea plafonului global (un singur atacator nu mai blochează înregistrările tuturor)
--   M-4  licența / asigurarea CMR verificate nu se mai pot modifica din client (insigna ar fi rămas pe alte date)

-- ---------- C-1. source_url ----------
create or replace function private.is_fb_url(u text) returns boolean
language sql immutable set search_path = public, private as $$
  select u is null or u ~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com)(/[^[:space:]<>"''`]*)?$'
$$;
grant execute on function private.is_fb_url(text) to anon, authenticated;

-- rândurile vechi cu linkuri nepermise își pierd linkul (nu se șterg anunțurile)
update loads  set source_url = null where not private.is_fb_url(source_url);
update trucks set source_url = null where not private.is_fb_url(source_url);
alter table loads  drop constraint if exists loads_source_url_fb;
alter table loads  add  constraint loads_source_url_fb  check (private.is_fb_url(source_url));
alter table trucks drop constraint if exists trucks_source_url_fb;
alter table trucks add  constraint trucks_source_url_fb check (private.is_fb_url(source_url));

-- ---------- M-1. IP-ul clientului ----------
-- Supabase rulează în spatele Cloudflare: cf-connecting-ip e setat de Cloudflare și suprascrie ce trimite clientul.
-- X-Forwarded-For poate fi completat de client, deci e folosit doar ca ultimă variantă (ultimul hop, pus de proxy).
create or replace function private.client_ip() returns text
language plpgsql stable set search_path = public, private as $$
declare h json; v text;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then return ''; end;
  if h is null then return ''; end if;
  v := nullif(btrim(h->>'cf-connecting-ip'), '');
  if v is null then v := nullif(btrim(h->>'x-real-ip'), ''); end if;
  if v is null then v := nullif(btrim(reverse(split_part(reverse(coalesce(h->>'x-forwarded-for', '')), ',', 1))), ''); end if;
  return left(coalesce(v, ''), 64);
end $$;
revoke all on function private.client_ip() from public;
grant execute on function private.client_ip() to anon, authenticated;

create or replace function public.log_client_error(p_message text, p_stack text default null, p_url text default null,
  p_ua text default null, p_release text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare h text; n int;
begin
  if coalesce(btrim(p_message), '') = '' then return; end if;
  h := md5('bt-err:' || private.client_ip());
  if (select count(*) from private.client_errors where at > clock_timestamp() - interval '1 hour') >= 2000 then return; end if;  -- plafon global
  select count(*) into n from private.client_errors where ip_hash = h and at > clock_timestamp() - interval '10 minutes';
  if n >= 20 then return; end if;                                                                                              -- plafon per IP
  insert into private.client_errors(user_id, ip_hash, message, stack, url, ua, release)
  values (auth.uid(), h, left(p_message, 500), left(p_stack, 4000), left(regexp_replace(coalesce(p_url, ''), '[?].*$', ''), 300), left(p_ua, 300), left(p_release, 40));
end $$;
revoke all on function public.log_client_error(text, text, text, text, text) from public;
grant execute on function public.log_client_error(text, text, text, text, text) to anon, authenticated;

-- ---------- M-2. Înregistrări: limită per IP, apoi plafon global ----------
create table if not exists private.signup_events (
  id      bigint generated always as identity primary key,
  ip_hash text not null,
  at      timestamptz not null default clock_timestamp()
);
create index if not exists signup_events_ip_idx on private.signup_events(ip_hash, at);
revoke all on private.signup_events from public, anon, authenticated;

create or replace function private.signup_guard() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare ip text := private.client_ip(); h text;
begin
  if auth.uid() is null or new.is_demo then return new; end if;
  if ip <> '' then
    h := md5('bt-signup:' || ip);
    if (select count(*) from private.signup_events where ip_hash = h and at > clock_timestamp() - interval '1 hour') >= 5 then
      raise exception 'Prea multe firme înregistrate de pe această conexiune. Încearcă din nou peste o oră.' using errcode = 'P0429';
    end if;
    insert into private.signup_events(ip_hash) values (h);
    delete from private.signup_events where at < clock_timestamp() - interval '1 day';
  end if;
  if (select count(*) from companies where not is_demo and created_at > clock_timestamp() - interval '1 hour') >= 200 then
    raise exception 'Prea multe înregistrări în acest moment. Încearcă din nou peste câteva minute.' using errcode = 'P0429';
  end if;
  return new;
end $$;

-- ---------- M-4. Câmpurile verificate rămân legate de verificare ----------
create or replace function private.guard_company_write() returns trigger language plpgsql set search_path = public, private as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.name is distinct from old.name and (old.cui_verified or old.vies_verified) then
    raise exception 'Denumirea nu se poate schimba după verificarea oficială. Contactează administratorul.' using errcode = '42501';
  end if;
  if new.transport_license is distinct from old.transport_license and old.license_verified then
    raise exception 'Licența de transport e verificată și nu se mai poate modifica. Trimite o licență nouă spre verificare sau contactează administratorul.' using errcode = '42501';
  end if;
  if (new.cmr_insurance_eur, new.cmr_insurance_valid_until) is distinct from (old.cmr_insurance_eur, old.cmr_insurance_valid_until) and old.cmr_verified then
    raise exception 'Asigurarea CMR e verificată și se actualizează doar dintr-o poliță nouă trimisă spre verificare.' using errcode = '42501';
  end if;
  if (new.name, new.phone, new.country, new.contact_name) is distinct from (old.name, old.phone, old.country, old.contact_name) then
    perform private.assert_recent_auth(15);
  end if;
  return new;
end $$;

-- plafonul global din Edge Function company-lookup numără căutările din ultimele 10 minute
create index if not exists lookup_at_idx on lookup_events(at);
