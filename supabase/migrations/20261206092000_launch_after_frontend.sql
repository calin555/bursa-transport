-- Se aplică DUPĂ publicarea frontend-ului nou (canal privat + contact cerut doar autentificat).

-- notificările de mesaje: DOAR pe canalul privat
create or replace function private.notify_conversation() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare c record;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return null; end if;
  for c in select company_id from conversation_participants where conversation_id = new.conversation_id loop
    perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id, 'table', 'conversation_messages'),
                          'change', 'company:' || c.company_id, true);
  end loop;
  return null;
exception when others then return null;
end $$;

-- ---------- 6. Contactul încărcărilor: doar pentru utilizatori autentificați ----------
revoke execute on function public.load_contact(uuid) from anon, public;
grant execute on function public.load_contact(uuid) to authenticated;


-- ---------- scorul de risc: doar pentru administratori (prin admin_company_risk) ----------
drop view if exists companies_public;
create view companies_public with (security_invoker = true) as
select c.id, c.name, c.official_name, c.type, c.city, c.country, c.vat_country, c.cui, c.cui_verified, c.vies_verified,
       c.transport_license, c.license_verified, c.cmr_insurance_eur, c.cmr_insurance_valid_until, c.cmr_verified,
       c.iban_verified, c.representative_verified, c.fleet_size, c.days_to_pay_avg, c.on_time_pct, c.credit_score,
       c.completed_count as completed, c.member_since, c.is_demo, c.blocked, c.created_at,
       (select round(avg(r.stars)::numeric, 1) from ratings r where r.company_id = c.id) as rating_avg,
       (select count(*) from ratings r where r.company_id = c.id) as rating_count
from companies c;
revoke all on companies_public from anon, authenticated;
grant select on companies_public to anon, authenticated;
revoke select (risk_score) on companies from anon, authenticated;
