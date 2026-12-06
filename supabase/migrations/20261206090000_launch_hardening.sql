-- Pregătire lansare: date de contact ascunse în textele libere, notificări Realtime private,
-- favorite pe server, jurnal de erori din browser, protecție la înregistrări în masă.

-- ---------- 1. Date de contact în textele libere ----------
-- Contactul se pune în câmpul dedicat (vizibil doar firmelor activate). În textele vizibile tuturor
-- (observații la anunțuri, textul sursă, întrebările publice de pe curse) telefoanele, emailurile și
-- linkurile de chat se înlocuiesc cu „[contact ascuns]”.
create or replace function private.mask_contacts(t text) returns text
language plpgsql immutable set search_path = pg_catalog as $$
declare r text := t; m text;
begin
  if r is null or r = '' then return r; end if;
  r := regexp_replace(r, '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}', '[contact ascuns]', 'g');
  r := regexp_replace(r, '(https?://)?(www\.)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|t\.me|m\.me|viber\.click)/[^[:space:]]*', '[contact ascuns]', 'gi');
  -- telefoane: cel puțin 9 cifre, cu spații / puncte / cratime / paranteze între ele; datele calendaristice rămân
  for m in select x[1] from regexp_matches(r, '((?:\+|00)?[0-9](?:[ .()-]{0,3}[0-9]){8,15})', 'g') as x loop
    if m ~ '^[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{2,4}' then continue; end if;          -- 06.12.2026 …
    if char_length(regexp_replace(m, '[^0-9]', '', 'g')) < 9 then continue; end if;
    r := replace(r, m, '[contact ascuns]');
  end loop;
  return r;
end $$;

create or replace function private.mask_listing_text() returns trigger
language plpgsql set search_path = public, private as $$
begin
  new.notes := private.mask_contacts(new.notes);
  new.source_text := private.mask_contacts(new.source_text);
  return new;
end $$;
create or replace function private.mask_message_text() returns trigger
language plpgsql set search_path = public, private as $$
begin new.body := private.mask_contacts(new.body); return new; end $$;
grant execute on function private.mask_contacts(text) to authenticated;
drop trigger if exists mask_contacts on loads;
create trigger mask_contacts before insert or update of notes, source_text on loads for each row execute function private.mask_listing_text();
drop trigger if exists mask_contacts on trucks;
create trigger mask_contacts before insert or update of notes, source_text on trucks for each row execute function private.mask_listing_text();
drop trigger if exists mask_contacts on messages;
create trigger mask_contacts before insert or update of body on messages for each row execute function private.mask_message_text();
-- datele existente (din afara datelor demo) trec prin același filtru
update loads set notes = notes, source_text = source_text where notes is distinct from private.mask_contacts(notes) or source_text is distinct from private.mask_contacts(source_text);
update trucks set notes = notes, source_text = source_text where notes is distinct from private.mask_contacts(notes) or source_text is distinct from private.mask_contacts(source_text);
update messages set body = body where body is distinct from private.mask_contacts(body);

-- ---------- 3. Favorite pe server (sincronizate între dispozitive) ----------
create table if not exists favorites (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id    text not null check (item_id ~ '^[A-Za-z0-9:_-]{1,80}$'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, item_id)
);
alter table favorites enable row level security;
drop policy if exists favorites_own_read on favorites;
create policy favorites_own_read on favorites for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists favorites_own_insert on favorites;
create policy favorites_own_insert on favorites for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists favorites_own_delete on favorites;
create policy favorites_own_delete on favorites for delete to authenticated using (user_id = (select auth.uid()));
revoke all on favorites from anon, authenticated;
grant select, insert, delete on favorites to authenticated;
create or replace function private.favorites_cap() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if (select count(*) from favorites where user_id = new.user_id) >= 500 then
    raise exception 'Ai atins limita de 500 de favorite.' using errcode = 'P0429';
  end if;
  return new;
end $$;
drop trigger if exists favorites_cap on favorites;
create trigger favorites_cap before insert on favorites for each row execute function private.favorites_cap();

-- ---------- 4. Jurnal de erori din browser (fără servicii externe) ----------
create table if not exists private.client_errors (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default clock_timestamp(),
  user_id  uuid,
  ip_hash  text,
  message  text not null,
  stack    text,
  url      text,
  ua       text,
  release  text
);
create index if not exists client_errors_at_idx on private.client_errors(at desc);
create index if not exists client_errors_ip_idx on private.client_errors(ip_hash, at);
create or replace function public.log_client_error(p_message text, p_stack text default null, p_url text default null,
  p_ua text default null, p_release text default null) returns void
language plpgsql security definer set search_path = public, private as $$
declare ip text; h text; n int;
begin
  if coalesce(btrim(p_message), '') = '' then return; end if;
  begin ip := split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1); exception when others then ip := ''; end;
  h := md5('bt-err:' || coalesce(ip, ''));
  if (select count(*) from private.client_errors where at > clock_timestamp() - interval '1 hour') >= 2000 then return; end if;  -- plafon global
  select count(*) into n from private.client_errors where ip_hash = h and at > clock_timestamp() - interval '10 minutes';
  if n >= 20 then return; end if;                                                                                              -- plafon per IP
  insert into private.client_errors(user_id, ip_hash, message, stack, url, ua, release)
  values (auth.uid(), h, left(p_message, 500), left(p_stack, 4000), left(regexp_replace(coalesce(p_url, ''), '[?].*$', ''), 300), left(p_ua, 300), left(p_release, 40));
end $$;
revoke all on function public.log_client_error(text, text, text, text, text) from public;
grant execute on function public.log_client_error(text, text, text, text, text) to anon, authenticated;
create or replace function public.admin_client_errors(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) - 'ip_hash' order by e.at desc) from (select * from private.client_errors order by at desc limit least(greatest(p_limit, 1), 500)) e), '[]');
end $$;
revoke all on function public.admin_client_errors(int) from public, anon;
grant execute on function public.admin_client_errors(int) to authenticated;

-- ---------- 5. Protecție la înregistrări în masă ----------
create or replace function private.signup_guard() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null or new.is_demo then return new; end if;
  if (select count(*) from companies where not is_demo and created_at > clock_timestamp() - interval '1 hour') >= 200 then
    raise exception 'Prea multe înregistrări în acest moment. Încearcă din nou peste câteva minute.' using errcode = 'P0429';
  end if;
  return new;
end $$;
drop trigger if exists signup_guard on companies;
create trigger signup_guard before insert on companies for each row execute function private.signup_guard();
create index if not exists companies_created_idx on companies(created_at);
create or replace function private.fingerprint_guard() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if exists (select 1 from device_fingerprints where user_id = new.user_id and fp_hash = new.fp_hash) then return new; end if;
  if (select count(distinct user_id) from device_fingerprints where fp_hash = new.fp_hash and user_id <> new.user_id
      and first_seen > clock_timestamp() - interval '1 day') >= 5 then
    raise exception 'Prea multe conturi create azi de pe acest dispozitiv. Încearcă mâine sau contactează-ne.' using errcode = 'P0429';
  end if;
  return new;
end $$;
drop trigger if exists fingerprint_guard on device_fingerprints;
create trigger fingerprint_guard before insert on device_fingerprints for each row execute function private.fingerprint_guard();

-- ---------- 7. Curățenie programată ----------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'bursa-client-errors-cleanup';
    perform cron.schedule('bursa-client-errors-cleanup', '40 3 * * *', $c$delete from private.client_errors where at < now() - interval '30 days'$c$);
  end if;
end $$;
