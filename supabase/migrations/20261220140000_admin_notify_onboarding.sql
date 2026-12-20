-- Notificări pentru administratori (în aplicație + email) pe parcursul activării unei firme:
--  • cerere de aprobare a contului comercial (sau activare automată);
--  • document încărcat pentru verificare (buletin reprezentant, drept de reprezentare, licență, CMR etc.);
--  • email confirmat prin link / cod.
-- Ca la „Client nou”: firmele demo și de test nu generează notificări; o notificare nu blochează niciodată acțiunea utilizatorului.

create or replace function private.notify_admins(p_company uuid, p_user uuid, p_kind text, p_title text, p_body text, p_dedupe text) returns int
language plpgsql security definer set search_path = public, private as $$
declare
  c companies; au_email text; a record; prov jsonb := private.setting('email_provider'); msg text; n int := 0;
begin
  select * into c from companies where id = p_company;
  if not found or c.is_demo or c.is_test then return 0; end if;
  if p_user is not null then select email into au_email from auth.users where id = p_user; end if;
  msg := p_body || E'\n\n'
      || 'Firma: ' || c.name || E'\n'
      || 'CUI/cod TVA: ' || coalesce(nullif(c.cui, ''), 'nespecificat') || ' (' || coalesce(c.vat_country, c.country, '?') || ')' || E'\n'
      || 'Tip: ' || c.type::text || E'\n'
      || 'Persoană de contact: ' || coalesce(nullif(c.contact_name, ''), 'nespecificat') || E'\n'
      || 'Telefon: ' || coalesce(nullif(c.phone, ''), 'nespecificat') || E'\n'
      || 'Email cont: ' || coalesce(au_email, 'nespecificat') || E'\n\n'
      || 'Administrare: https://cargobursa.ro/#/admin';
  for a in select p.id, au.email from profiles p join auth.users au on au.id = p.id where p.is_admin loop
    begin
      insert into notifications(user_id, company_id, kind, title, body, link, dedupe_key)
        values (a.id, p_company, p_kind, left(p_title, 200), msg, '#/admin', p_dedupe || ':' || a.id);
    exception when unique_violation then
      continue;
    end;
    if a.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (a.id, a.email, 'CargoBursa: ' || left(p_title, 180), msg,
                case when prov is null or prov = 'null'::jsonb or prov = '""'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.notify_admins(uuid, uuid, text, text, text, text) from public, anon, authenticated;

-- 1) cerere de aprobare / activare automată
create or replace function private.on_company_commercial_change() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  begin
    if new.commercial_status = 'pending' and old.commercial_status is distinct from 'pending' then
      perform private.notify_admins(new.id, auth.uid(), 'admin_activation_request', 'Cerere de aprobare: ' || left(new.name, 120),
        'O firmă a trimis contul spre aprobare (activare comercială).',
        'admin_activation_request:' || new.id || ':' || to_char(coalesce(new.commercial_requested_at, clock_timestamp()), 'YYYYMMDDHH24MISS'));
    elsif new.commercial_status = 'approved' and old.commercial_status is distinct from 'approved' and new.commercial_decided_by is null then
      perform private.notify_admins(new.id, auth.uid(), 'admin_auto_approved', 'Activat automat: ' || left(new.name, 120),
        'Contul comercial al firmei a fost activat automat (toate verificările obligatorii sunt complete).',
        'admin_auto_approved:' || new.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'));
    end if;
  exception when others then
    raise warning 'notificarea adminilor (activare) a eșuat: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists notify_admins_commercial on companies;
create trigger notify_admins_commercial after update of commercial_status on companies
  for each row execute function private.on_company_commercial_change();

-- 2) document încărcat pentru verificare
create or replace function private.on_company_document_added() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare lbl text;
begin
  lbl := case new.kind::text
    when 'representative_id' then 'act de identitate al reprezentantului (buletin)'
    when 'representation_right' then 'dovada dreptului de reprezentare'
    when 'arr_license' then 'licență de transport / expediție'
    when 'cmr_insurance' then 'poliță de asigurare CMR'
    else new.kind::text end;
  begin
    perform private.notify_admins(new.company_id, coalesce(new.uploaded_by, auth.uid()), 'admin_document_uploaded', 'Document nou de verificat: ' || lbl,
      'O firmă a încărcat un document pentru verificare: ' || lbl || '.' || E'\n' || 'Fișier: ' || coalesce(new.file_name, 'nespecificat'),
      'admin_document_uploaded:' || new.id);
  exception when others then
    raise warning 'notificarea adminilor (document) a eșuat: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists notify_admins_document on company_documents;
create trigger notify_admins_document after insert on company_documents
  for each row execute function private.on_company_document_added();

-- 3) email confirmat
create or replace function private.on_profile_email_verified() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.company_id is not null and old.email_verified_at is null and new.email_verified_at is not null then
    begin
      perform private.notify_admins(new.company_id, new.id, 'admin_email_verified', 'Email confirmat',
        'Un utilizator și-a confirmat adresa de email (prin link sau cod).',
        'admin_email_verified:' || new.id);
    exception when others then
      raise warning 'notificarea adminilor (email) a eșuat: %', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists notify_admins_email_verified on profiles;
create trigger notify_admins_email_verified after update of email_verified_at on profiles
  for each row execute function private.on_profile_email_verified();

revoke all on function private.on_company_commercial_change(), private.on_company_document_added(), private.on_profile_email_verified() from public, anon, authenticated;
