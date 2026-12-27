-- Agregate se mută pe domeniul propriu constructbursa.ro: linkul și numele din emailurile de notificare devin setări.
-- agg_site_url = adresa aplicației (dev o suprascrie cu previzualizarea), agg_brand = prefixul subiectului.
insert into private.app_settings(key, value) values
  ('agg_site_url', '"https://constructbursa.ro/"'),
  ('agg_brand', '"ConstructBursa"')
on conflict (key) do nothing;

create or replace function private.agg_notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.agg_members; mail text; prov jsonb;
  site text := coalesce(private.setting('agg_site_url') #>> '{}', 'https://constructbursa.ro/');
  brand text := coalesce(private.setting('agg_brand') #>> '{}', 'ConstructBursa');
begin
  select * into m from public.agg_members where user_id = p_user;
  if p_user is null or (m.user_id is null and p_kind <> 'admin') or m.notify->>p_kind = 'false' then return; end if;
  insert into public.agg_notifications(user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);
  if coalesce(m.notify_email, true) and p_kind <> 'mesaj' then      -- prin coada de emailuri existentă a platformei
    select u.email into mail from auth.users u join public.profiles pr on pr.id = u.id where u.id = p_user and coalesce(pr.email_notifications, true);
    prov := private.setting('email_provider');
    if mail is not null then
      insert into public.email_outbox(user_id, to_email, subject, body, status)
      values (p_user, mail, brand || ': ' || p_title, coalesce(p_body, '') || E'\n\nDetalii: ' || site || coalesce(p_link, ''),
              case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
  end if;
end $$;
