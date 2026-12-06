-- Scorul de risc (anti-fraudă) devine vizibil doar administratorilor (vezi și 20261206092000, care îl scoate din citirea publică).
create or replace function public.admin_company_risk() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return coalesce((select jsonb_object_agg(id, risk_score) from companies where not is_demo), '{}');
end $$;
revoke all on function public.admin_company_risk() from public, anon;
grant execute on function public.admin_company_risk() to authenticated;
