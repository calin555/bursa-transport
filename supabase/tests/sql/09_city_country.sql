\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Orașul trebuie să fie în țara aleasă (trigger pe loads și trucks)
reset role;
select t_ok(private.norm_city('  IAȘI ') = 'iasi' and private.norm_city('Târgu   Mureș') = 'targu mures' and private.norm_city('Şomcuta Mare') = 'somcuta mare', 'normalizare ca norm() din JS');
select t_ok(private.city_country('Iasi') = 'RO' and private.city_country('Viena') = 'AT' and private.city_country('Oraș Inventat') is null, 'țara orașului din dicționar');
select t_ok((select relrowsecurity from pg_class where oid = 'private.city_countries'::regclass), 'RLS activ pe city_countries');

insert into auth.users(id, email) values ('c1c10000-0000-0000-0000-000000000001','cc-ship@test.ro'), ('c1c10000-0000-0000-0000-000000000002','cc-carr@test.ro');
set role authenticated;
select as_user('c1c10000-0000-0000-0000-000000000001');
select (register_company('CC Expeditor SRL','shipper','RO7701','Cluj','+40700910100','Ana')).id is not null as r \gset
select as_user('c1c10000-0000-0000-0000-000000000002');
select (register_company('CC Trans SRL','carrier','RO7702','Cluj','+40700910200','Dan')).id is not null as r \gset
reset role; update companies set commercial_status = 'approved' where name like 'CC %'; set role authenticated;

-- anon/authenticated nu citesc direct tabelul de referință
do $$ begin perform 1 from private.city_countries limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok city_countries nu e accesibil direct'; end $$;

select as_user('c1c10000-0000-0000-0000-000000000001');
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Timișoara','RO','Iași','GR','prelata',22,620,'contact');
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok încărcare Iași, Grecia respinsă';
end $$;
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode)
values (private.my_company_id(), auth.uid(), 'Timișoara','RO','Iași','RO','prelata',22,620,'contact'),
       (private.my_company_id(), auth.uid(), 'Oraș Inventat','GR','Viena','AT','prelata',10,900,'contact');
select t_ok((select count(*) from loads_public where created_by = auth.uid()) = 2, 'orașe corecte și orașe necunoscute acceptate');
do $$ begin
  update loads set to_country = 'GR' where id in (select id from loads_public where created_by = auth.uid() and to_city = 'Iași');
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok schimbarea țării în Grecia respinsă la editare';
end $$;

-- rând vechi greșit (dinaintea triggerului) nu blochează modificări care nu ating orașul/țara
reset role;
alter table loads disable trigger loads_city_country;
update loads set to_country = 'GR' where to_city = 'Iași' and created_by = 'c1c10000-0000-0000-0000-000000000001';
alter table loads enable trigger loads_city_country;
update loads set weight_t = 21 where to_city = 'Iași' and created_by = 'c1c10000-0000-0000-0000-000000000001';
select t_ok((select weight_t from loads where to_city = 'Iași' and created_by = 'c1c10000-0000-0000-0000-000000000001') = 21, 'rând vechi greșit: alte câmpuri se pot modifica');
set role authenticated;

select as_user('c1c10000-0000-0000-0000-000000000002');
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, vehicle_type, capacity_t)
  values (private.my_company_id(), auth.uid(), 'Iași','GR', null, null, 'prelata', 20);
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok camion Iași, Grecia respins';
end $$;
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, vehicle_type, capacity_t)
values (private.my_company_id(), auth.uid(), 'Iași','RO', 'Viena', 'AT', 'prelata', 20),
       (private.my_company_id(), auth.uid(), 'Iași','RO', 'Viena', null, 'prelata', 20);
select t_ok((select count(*) from trucks where created_by = auth.uid()) = 2, 'camioane corecte (și destinație fără țară) acceptate');
