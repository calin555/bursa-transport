-- Șterge conturile și datele de test create pentru testele live (emailuri bt-e2e-*@example.com).
-- bid_events și audit_log sunt imuabile prin design și rămân (fără FK, doar istoric).
begin;
create temp table t_co on commit drop as
  select p.company_id as id from profiles p join auth.users u on u.id = p.id where u.email like 'bt-smoke-%@example.com' and p.company_id is not null;
create temp table t_loads on commit drop as
  select id from loads where shipper_company_id in (select id from t_co)
  union select load_id from bids where carrier_company_id in (select id from t_co) and load_id in (select id from loads where not is_demo and shipper_company_id in (select id from t_co));
delete from conversations where company_low in (select id from t_co) or company_high in (select id from t_co);  -- participanți + mesaje private: cascadă
delete from ratings where company_id in (select id from t_co) or by_company_id in (select id from t_co);
delete from bookings where load_id in (select id from t_loads) or carrier_company_id in (select id from t_co) or shipper_company_id in (select id from t_co);
delete from loads where id in (select id from t_loads);
delete from bids where carrier_company_id in (select id from t_co);
delete from proxy_bids where carrier_company_id in (select id from t_co);
delete from messages where company_id in (select id from t_co);
delete from load_status_events where by_company_id in (select id from t_co);
delete from trucks where carrier_company_id in (select id from t_co);
update profiles set company_id = null where company_id in (select id from t_co);
delete from companies where id in (select id from t_co);
delete from auth.users where email like 'bt-smoke-%@example.com';
commit;
select (select count(*) from auth.users where email like 'bt-e2e-%') as users_left,
       (select count(*) from companies where name like 'Smoke %') as companies_left,
       (select count(*) from loads where from_city = 'Arad' and to_city = 'Linz') as loads_left,
       (select count(*) from conversations c where not exists (select 1 from companies x where x.id = c.company_low)) as orphan_conversations;
