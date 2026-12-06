-- Actul de identitate al reprezentantului nu poate fi trimis la verificare dacă data de expirare declarată e în trecut
-- (clientul avertizează și blochează; aici e verificarea de pe server). Restul funcției rămâne neschimbat.
create or replace function public.request_verification(p_kind verification_kind, p_data jsonb) returns company_verifications
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company(); v company_verifications; k text; vu date;
begin
  perform private.rate_limit('verification_request', 20, interval '1 day');
  if p_kind in ('cui_anaf','vies') then raise exception 'CUI și VIES se verifică automat (butonul „Verifică la ANAF / VIES”)'; end if;
  if p_kind = 'iban_holder' then raise exception 'Titularul contului bancar se verifică doar printr-un serviciu autorizat (încă neconfigurat).'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Date lipsă'; end if;
  for k in select jsonb_object_keys(p_data) loop perform private.assert_clean(p_data->>k, k, 300); end loop;
  vu := nullif(p_data->>'valid_until','')::date;
  if p_kind = 'representative_id' and vu is not null and vu < (now() at time zone 'Europe/Bucharest')::date then
    raise exception 'Actul a expirat la %. Încarcă un act valabil.', to_char(vu, 'DD.MM.YYYY');
  end if;
  insert into company_verifications(company_id, kind, status, method, source, submitted, requested_by, valid_until, limit_eur)
    values (me, p_kind, 'manual_review', 'manual', 'declarație firmă + document, în așteptarea revizuirii admin', p_data, auth.uid(),
            vu, nullif(p_data->>'limit_eur','')::numeric)
    returning * into v;
  return v;
end $$;
