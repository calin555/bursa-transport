-- Agregate: contul de administrator nu e blocat la oferte de verificarea ANAF / reprezentant (are toate funcțiile).
create or replace function private.agg_offer_gate() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers;
begin
  -- administratorii platformei au toate funcțiile (testare, sprijin pentru clienți): fără blocările de verificare
  if auth.uid() is null or private.is_admin() or coalesce(private.setting('agg_anaf_required'), 'false'::jsonb) <> 'true'::jsonb then return new; end if;
  select * into v from public.agg_providers where id = new.provider_id;
  if v.anaf_status = 'inactiva' then raise exception 'Firma apare inactivă fiscal la ANAF. Nu poți trimite oferte noi până la reactivare.' using errcode = '42501'; end if;
  if v.anaf_status = 'radiata' then raise exception 'Firma apare radiată la ANAF. Nu poți trimite oferte.' using errcode = '42501'; end if;
  if v.anaf_status <> 'verificata' then raise exception 'Firma nu este încă verificată la ANAF. Deschide datele firmei și apasă „Verifică firma la ANAF”.' using errcode = '42501'; end if;
  if v.rep_status <> 'verificat' then raise exception 'Reprezentantul firmei nu este încă aprobat. Încarcă documentele de reprezentare în datele firmei.' using errcode = '42501'; end if;
  return new;
end $$;
