-- Retrimiterea cererii de aprobare (firma e deja „în așteptare”) anunță din nou administratorii,
-- cel mult o dată la 30 de minute pe firmă (cheie de deduplicare pe intervale de 30 de minute).
create or replace function public.request_commercial_activation() returns text language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); c companies;
begin
  select * into c from companies where id = me;
  if not exists (select 1 from profiles where id = auth.uid() and terms_accepted_at is not null) then
    insert into consents(user_id, kind, version, accepted) values (auth.uid(), 'terms', private.setting('terms_version') #>> '{}', true);
    update profiles set terms_version = private.setting('terms_version') #>> '{}', terms_accepted_at = clock_timestamp() where id = auth.uid();
  end if;
  if c.commercial_status in ('none','rejected') then
    update companies set commercial_status = 'pending', commercial_requested_at = clock_timestamp(), commercial_note = null where id = me;
  end if;
  perform private.try_auto_approve(me);
  if c.commercial_status = 'pending' and (select commercial_status from companies where id = me) = 'pending' then
    begin
      perform private.notify_admins(me, auth.uid(), 'admin_activation_request', 'Cerere de aprobare (retrimisă): ' || left(c.name, 110),
        'Firma a retrimis contul spre aprobare; cererea inițială: ' || coalesce(to_char(c.commercial_requested_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI'), 'nespecificat') || '.',
        'admin_activation_resend:' || me || ':' || floor(extract(epoch from clock_timestamp()) / 1800)::bigint);
    exception when others then
      raise warning 'notificarea adminilor (retrimitere) a eșuat: %', sqlerrm;
    end;
  end if;
  return (select commercial_status from companies where id = me);
end $$;
