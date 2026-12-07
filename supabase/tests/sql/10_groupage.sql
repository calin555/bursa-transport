\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Grupaj: tip încărcătură, metri de podea, spațiu liber la camioane
reset role;
insert into auth.users(id, email) values ('9a0a0000-0000-0000-0000-000000000001','gr-ship@test.ro'), ('9a0a0000-0000-0000-0000-000000000002','gr-carr@test.ro');
set role authenticated;
select as_user('9a0a0000-0000-0000-0000-000000000001');
select (register_company('GR Expeditor SRL','shipper','RO6601','Cluj','+40700660100','Ana')).id is not null as r \gset
select as_user('9a0a0000-0000-0000-0000-000000000002');
select (register_company('GR Trans SRL','carrier','RO6602','Cluj','+40700660200','Dan')).id is not null as r \gset
reset role; update companies set commercial_status = 'approved' where name like 'GR %'; set role authenticated;

select as_user('9a0a0000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, pallets, distance_km, bid_mode)
values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT','prelata',22,33,900,'contact');
select t_ok((select load_type from loads_public where created_by = auth.uid()) = 'complet', 'implicit: încărcătură completă');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, pallets, distance_km, bid_mode, load_type, ldm)
values (private.my_company_id(), auth.uid(), 'Timișoara','RO','Iași','RO','prelata',1.2,2,620,'contact','grupaj',0.8);
select t_ok((select count(*) from loads_public where created_by = auth.uid() and load_type = 'grupaj' and ldm = 0.8) = 1, 'grupaj cu metri de podea acceptat');
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, load_type)
  values (private.my_company_id(), auth.uid(), 'Arad','RO','Viena','AT','prelata',1,500,'contact','partial');
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok tip necunoscut respins'; end $$;
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, load_type, ldm)
  values (private.my_company_id(), auth.uid(), 'Arad','RO','Viena','AT','prelata',1,500,'contact','grupaj',14);
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok peste 13,6 m de podea respins'; end $$;
update loads set load_type = 'complet' where id in (select id from loads_public where created_by = auth.uid() and load_type = 'grupaj');
select t_ok((select count(*) from loads_public where created_by = auth.uid() and load_type = 'complet') = 2, 'tipul se poate schimba înainte de oferte');
update loads set load_type = 'grupaj' where id in (select id from loads_public where created_by = auth.uid() and to_city = 'Iași');

-- după o ofertă, tipul nu se mai poate schimba
reset role;
update loads set bid_count = 1 where to_city = 'Iași' and created_by = '9a0a0000-0000-0000-0000-000000000001';
set role authenticated;
select as_user('9a0a0000-0000-0000-0000-000000000001');
do $$ begin
  update loads set load_type = 'complet' where id in (select id from loads_public where created_by = auth.uid() and to_city = 'Iași');
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok tipul blocat după oferte'; end $$;

-- anonimii văd tipul și metrii (coloane publice)
set role anon;
select as_claims('{}'::jsonb);
select t_ok((select count(*) from loads where load_type = 'grupaj' and ldm = 0.8) >= 1, 'anon vede load_type și ldm');
set role authenticated;

select as_user('9a0a0000-0000-0000-0000-000000000002');
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, capacity_t, free_pallets, free_ldm)
values (private.my_company_id(), auth.uid(), 'Timișoara','RO','prelata', 24, 10, 4.2);
select t_ok((select free_pallets from trucks where created_by = auth.uid()) = 10, 'camion cu spațiu liber acceptat');
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, capacity_t, free_pallets)
  values (private.my_company_id(), auth.uid(), 'Arad','RO','prelata', 24, 0);
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok 0 paleți liberi respins'; end $$;

-- tariful mediu pe rută ignoră grupajele
reset role;
update loads set status = 'atribuit', final_price_eur = 150, updated_at = now() where to_city = 'Iași' and created_by = '9a0a0000-0000-0000-0000-000000000001';
select t_ok(not exists (select 1 from lane_rates where from_country = 'RO' and to_country = 'RO' and vehicle_type = 'prelata' and min_eur_km < 0.3), 'lane_rates nu include grupajele');
