-- Notificare pentru administratori la fiecare firmă nouă înregistrată (clopoțel + email în coada email_outbox).
-- Înainte: nu exista nicio notificare la înscriere (doar la acțiuni ale firmelor către ele însele), deci adminul nu afla de clienți noi.
-- Declanșatorul este pe profiles (când profilul primește company_id), ca emailul contului să fie deja disponibil.
-- Nu trimite nimic către firma nouă: destinatari = doar conturile cu profiles.is_admin = true. Nu blochează niciodată înscrierea.

create or replace function private.notify_admins_new_company(p_company uuid, p_user uuid) returns int
language plpgsql security definer set search_path = public, private as $$
declare
  c companies; au_email text; a record; prov jsonb := private.setting('email_provider');
  ttl text; msg text; n int := 0;
begin
  select * into c from companies where id = p_company;
  if not found or c.is_demo or c.is_test then return 0; end if;
  select email into au_email from auth.users where id = p_user;
  ttl := 'Client nou: ' || left(c.name, 120);
  msg := 'S-a înregistrat o firmă nouă pe CargoBursa.' || E'\n\n'
      || 'Firma: ' || c.name || E'\n'
      || 'CUI/cod TVA: ' || coalesce(nullif(c.cui, ''), 'nespecificat') || ' (' || coalesce(c.vat_country, c.country, '?') || ')' || E'\n'
      || 'Tip: ' || c.type::text || E'\n'
      || 'Localitate: ' || coalesce(nullif(c.city, ''), 'nespecificat') || ', ' || coalesce(c.country, '?') || E'\n'
      || 'Persoană de contact: ' || coalesce(nullif(c.contact_name, ''), 'nespecificat') || E'\n'
      || 'Telefon: ' || coalesce(nullif(c.phone, ''), 'nespecificat') || E'\n'
      || 'Email cont: ' || coalesce(au_email, 'nespecificat') || E'\n'
      || 'Scor de risc: ' || coalesce(c.risk_score::text, 'n/a') || E'\n\n'
      || 'Administrare: https://cargobursa.ro/#/admin';
  for a in
    select p.id, au.email from profiles p join auth.users au on au.id = p.id where p.is_admin
  loop
    begin
      insert into notifications(user_id, company_id, kind, title, body, link, dedupe_key)
        values (a.id, p_company, 'admin_new_company', ttl, msg, '#/admin', 'admin_new_company:' || p_company || ':' || a.id);
    exception when unique_violation then
      continue;
    end;
    if a.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (a.id, a.email, 'CargoBursa: ' || ttl, msg,
                case when prov is null or prov = 'null'::jsonb or prov = '""'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.notify_admins_new_company(uuid, uuid) from public, anon, authenticated;

create or replace function private.on_profile_company_linked() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.company_id is not null and (tg_op = 'INSERT' or old.company_id is distinct from new.company_id) then
    begin
      perform private.notify_admins_new_company(new.company_id, new.id);
    exception when others then
      raise warning 'notify_admins_new_company a eșuat: %', sqlerrm;  -- înscrierea nu trebuie blocată de o notificare
    end;
  end if;
  return new;
end $$;
revoke all on function private.on_profile_company_linked() from public, anon, authenticated;

drop trigger if exists notify_admins_new_company on profiles;
create trigger notify_admins_new_company after insert or update of company_id on profiles
  for each row execute function private.on_profile_company_linked();
