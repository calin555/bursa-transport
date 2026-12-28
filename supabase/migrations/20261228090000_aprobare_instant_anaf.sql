-- Aprobare instantanee (setare, se poate opri): auto_approve_mode
--   'full' (implicit) = aprobare automată doar când TOATE verificările obligatorii sunt confirmate (comportamentul de până acum);
--   'anaf' = aprobare imediată la cererea de activare dacă termenii sunt acceptați și CUI-ul e verificat activ la ANAF/VIES;
--            documentele (act de identitate, drept de reprezentare, licență, CMR) le verifică ulterior administratorul,
--            care poate suspenda firma oricând. Firmele blocate, cu risc mare sau cu semnale de fraudă deschise NU se aprobă.
-- Pornire: update private.app_settings set value = '"anaf"' where key = 'auto_approve_mode';
insert into private.app_settings(key, value) values ('auto_approve_mode', '"full"') on conflict (key) do nothing;

create or replace function private.try_auto_approve(p_company uuid) returns boolean language plpgsql security definer set search_path = public, private as $$
declare c companies; s text; maxrisk int := coalesce((private.setting('auto_approve_max_risk'))::text::int, 60);
  mode text := coalesce(private.setting('auto_approve_mode') #>> '{}', 'full'); steps text[];
begin
  select * into c from companies where id = p_company for update;
  if not found or c.commercial_status <> 'pending' or c.blocked then return false; end if;
  steps := case when mode = 'anaf' then array['terms','registry'] else private.required_steps(p_company) end;
  foreach s in array steps loop
    if private.step_status(p_company, s) <> 'verified' then return false; end if;
  end loop;
  if c.risk_score > maxrisk then return false; end if;
  if exists (select 1 from fraud_signals where company_id = p_company and status = 'open' and severity >= 2) then return false; end if;
  update companies set commercial_status = 'approved', commercial_decided_at = clock_timestamp(), commercial_decided_by = null,
         commercial_note = case when mode = 'anaf' and exists (select 1 from unnest(private.required_steps(p_company)) r where private.step_status(p_company, r) <> 'verified')
           then 'Aprobat instant: CUI verificat la ANAF; documentele urmează să fie verificate de administrator'
           else 'Aprobat automat: toate verificările obligatorii sunt confirmate' end
   where id = p_company;
  perform private.notify_company(p_company, 'approved', 'Contul firmei a fost activat', 'Poți publica mărfuri, licita, rezerva și trimite mesaje.', '#/activare');
  return true;
end $$;

-- notificarea adminilor la activarea automată spune motivul real (toate verificările sau doar ANAF)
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
        coalesce(new.commercial_note, 'Contul comercial al firmei a fost activat automat.') || '. Poți verifica documentele și suspenda firma din Administrare.',
        'admin_auto_approved:' || new.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'));
    end if;
  exception when others then
    raise warning 'notificarea adminilor (activare) a eșuat: %', sqlerrm;
  end;
  return new;
end $$;
