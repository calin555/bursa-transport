-- 1) Contor de vizite fără cookies: agregat pe zi / pagină / sursă UTM / domeniul de proveniență.
--    Nu stochează IP, cookie, identificator de dispozitiv, user-agent sau date personale – doar numărul de vizite.
create table if not exists public.site_visits_daily (
  day           date   not null default (now() at time zone 'Europe/Bucharest')::date,
  path          text   not null,
  utm_source    text   not null default '',
  utm_campaign  text   not null default '',
  referrer_host text   not null default '',
  visits        bigint not null default 0 check (visits >= 0),
  primary key (day, path, utm_source, utm_campaign, referrer_host)
);
alter table public.site_visits_daily enable row level security;
-- fără politici: tabelul nu se citește/scrie direct; doar prin funcțiile de mai jos
revoke all on public.site_visits_daily from anon, authenticated, public;

create or replace function public.record_site_visit(p_path text, p_utm_source text default null, p_utm_campaign text default null, p_referrer_host text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Europe/Bucharest')::date;
  v_path text := lower(btrim(coalesce(p_path, '')));
  v_src text := left(regexp_replace(lower(btrim(coalesce(p_utm_source, ''))), '[^a-z0-9._~-]', '', 'g'), 60);
  v_cmp text := left(regexp_replace(lower(btrim(coalesce(p_utm_campaign, ''))), '[^a-z0-9._~-]', '', 'g'), 60);
  v_ref text := lower(btrim(coalesce(p_referrer_host, '')));
  v_ua text := '';
begin
  -- roboți (user-agentul se citește doar pentru filtrare, nu se salvează)
  begin v_ua := lower(coalesce(current_setting('request.headers', true)::json ->> 'user-agent', ''));
  exception when others then v_ua := ''; end;
  if v_ua ~ '(bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|preview|curl|wget|python|httpclient|okhttp|go-http)' then return; end if;
  -- doar căi simple ale aplicației: /, /incarcaturi, /incarcare/:id …
  if v_path = '' or length(v_path) > 80 or v_path !~ '^/[a-z0-9/:_-]*$' then return; end if;
  if v_ref !~ '^[a-z0-9.-]{1,100}$' then v_ref := ''; end if;
  -- limită simplă împotriva abuzului: maximum 3000 de combinații distincte pe zi
  if (select count(*) from public.site_visits_daily where day = v_day) >= 3000
     and not exists (select 1 from public.site_visits_daily where day = v_day and path = v_path and utm_source = v_src and utm_campaign = v_cmp and referrer_host = v_ref) then
    return;
  end if;
  insert into public.site_visits_daily as s (day, path, utm_source, utm_campaign, referrer_host, visits)
  values (v_day, v_path, v_src, v_cmp, v_ref, 1)
  on conflict (day, path, utm_source, utm_campaign, referrer_host) do update set visits = s.visits + 1;
end $$;
revoke all on function public.record_site_visit(text, text, text, text) from public;
grant execute on function public.record_site_visit(text, text, text, text) to anon, authenticated;

-- citire doar pentru administratori (panoul Administrare → Trafic site)
create or replace function public.admin_site_traffic(p_days int default 30)
returns table (day date, path text, utm_source text, utm_campaign text, referrer_host text, visits bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (select private.is_admin()) then
    raise exception 'Doar administratorii pot vedea traficul.' using errcode = '42501';
  end if;
  return query
    select v.day, v.path, v.utm_source, v.utm_campaign, v.referrer_host, v.visits
    from public.site_visits_daily v
    where v.day >= (now() at time zone 'Europe/Bucharest')::date - greatest(1, least(coalesce(p_days, 30), 366)) + 1
    order by v.day desc, v.visits desc
    limit 5000;
end $$;
revoke all on function public.admin_site_traffic(int) from public;
grant execute on function public.admin_site_traffic(int) to authenticated;

-- 2) Numele platformei în emailurile de notificare: „CargoBursa: …” în loc de „Bursa Transport: …”
--    (rescrie doar textul din funcțiile existente, fără să le schimbe logica, proprietarul sau drepturile)
do $$
declare r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prosrc like '%''Bursa Transport: ''%' loop
    execute replace(pg_get_functiondef(r.oid), '''Bursa Transport: ''', '''CargoBursa: ''');
  end loop;
end $$;
