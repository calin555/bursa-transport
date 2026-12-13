\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Tip vehicul multiplu (vehicle_types) + coduri poștale pe loads și trucks; vehicle_type rămâne = primul tip (compatibilitate)
reset role;
select t_ok(private.norm_postal('  sw1a   1aa ') = 'SW1A 1AA' and private.norm_postal('   ') is null and private.norm_postal(null) is null and private.norm_postal('405400') = '405400', 'normalizare cod poștal');
select t_ok((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'loads' and column_name in ('vehicle_types','from_postal_code','to_postal_code')) = 3
        and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'trucks' and column_name in ('vehicle_types','loc_postal_code','dest_postal_code')) = 3, 'coloanele noi există pe loads și trucks');
-- anunțurile demo existente (seed) au lista completată din vehicle_type
select t_ok(not exists (select 1 from loads where vehicle_type is not null and vehicle_types is distinct from array[vehicle_type::text]), 'anunțurile existente: vehicle_types = {vehicle_type}');
select t_ok(not exists (select 1 from trucks where vehicle_type is not null and vehicle_types is distinct from array[vehicle_type::text]), 'camioanele existente: vehicle_types = {vehicle_type}');

insert into auth.users(id, email) values ('f4000000-0000-0000-0000-000000000001','vp-ship@test.ro'), ('f4000000-0000-0000-0000-000000000002','vp-carr@test.ro');
set role authenticated;
select as_user('f4000000-0000-0000-0000-000000000001'); select register_company('VP Expeditor SRL','shipper','RO9801','Cluj','+40700920100','Ana') is not null as _r \gset
select as_user('f4000000-0000-0000-0000-000000000002'); select register_company('VP Transportator SRL','carrier','RO9802','Cluj','+40700920200','Dan') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where name like 'VP %'; set role authenticated;

-- ---------- loads: mai multe tipuri + coduri poștale ----------
select as_user('f4000000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, vehicle_types, from_postal_code, to_postal_code, weight_t, distance_km, bid_mode)
values (private.my_company_id(), auth.uid(), 'Huedin','RO','Wegberg','DE', 'duba', array['prelata','duba','prelata','autoutilitara'], ' 405400 ', '41844', 12, 1300, 'contact');
select t_ok((select vehicle_types = array['prelata','duba','autoutilitara'] and vehicle_type = 'prelata' from loads_public where created_by = auth.uid() and to_city = 'Wegberg'), 'loads: lista deduplicată, ordinea păstrată, vehicle_type = primul');
select t_ok((select from_postal_code = '405400' and to_postal_code = '41844' from loads_public where created_by = auth.uid() and to_city = 'Wegberg'), 'loads: codurile poștale se văd prin loads_public (curățate)');
select id as l1 from loads_public where created_by = auth.uid() and to_city = 'Wegberg' \gset

-- client vechi: doar vehicle_type, fără coduri poștale
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode)
values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT','frigorific', 10, 560, 'contact');
select t_ok((select vehicle_types = array['frigorific'] and from_postal_code is null and to_postal_code is null from loads_public where created_by = auth.uid() and to_city = 'Viena'), 'loads: insert vechi (doar vehicle_type) => vehicle_types = {vehicle_type}, fără coduri');
select id as l2 from loads_public where created_by = auth.uid() and to_city = 'Viena' \gset

-- update: schimbare doar vehicle_type (client vechi) / doar lista (client nou) / coduri poștale
update loads set vehicle_type = 'cisterna' where id = :'l2';
select t_ok((select vehicle_types = array['cisterna'] and vehicle_type = 'cisterna' from loads_public where id = :'l2'), 'loads: update doar vehicle_type actualizează lista');
update loads set vehicle_types = array['container','platforma'] where id = :'l2';
select t_ok((select vehicle_types = array['container','platforma'] and vehicle_type = 'container' from loads_public where id = :'l2'), 'loads: update doar vehicle_types actualizează vehicle_type = primul');
update loads set from_postal_code = 'sw1a 1aa', to_postal_code = '1011 ab' where id = :'l2';
select t_ok((select from_postal_code = 'SW1A 1AA' and to_postal_code = '1011 AB' from loads_public where id = :'l2'), 'loads: coduri poștale UK / NL acceptate și normalizate la editare');
update loads set from_postal_code = '', to_postal_code = '   ' where id = :'l2';
select t_ok((select from_postal_code is null and to_postal_code is null from loads_public where id = :'l2'), 'loads: cod poștal gol => null');

-- validări
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_types, weight_t, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT', array['prelata','nava'], 10, 'contact'); raise exception 'SHOULD FAIL';
exception when invalid_parameter_value then raise notice 'ok tip de vehicul necunoscut respins'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_types, weight_t, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT', array['prelata','frigorific','duba','cisterna','platforma','basculanta','container','autoutilitara','x'], 10, 'contact'); raise exception 'SHOULD FAIL';
exception when invalid_parameter_value or check_violation then raise notice 'ok mai mult de 8 tipuri respins'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, from_postal_code, weight_t, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT', 'prelata', '12345678901234567', 10, 'contact'); raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok cod poștal mai lung de 16 caractere respins'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, to_postal_code, weight_t, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT', 'prelata', '<script>', 10, 'contact'); raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok cod poștal cu caractere nepermise respins'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, to_postal_code, weight_t, bid_mode)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT', 'prelata', '12', 10, 'contact'); raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok cod poștal prea scurt respins'; end $$;

-- ---------- trucks ----------
select as_user('f4000000-0000-0000-0000-000000000002');
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, vehicle_type, vehicle_types, loc_postal_code, dest_postal_code, source)
values (private.my_company_id(), auth.uid(), 'Huedin','RO','Wegberg','DE','duba', array['duba','prelata'], '405400', ' 41844 ', 'platforma');
select t_ok((select vehicle_types = array['duba','prelata'] and vehicle_type = 'duba' and loc_postal_code = '405400' and dest_postal_code = '41844' from trucks where created_by = auth.uid()), 'trucks: tipuri multiple + coduri poștale, vehicle_type = primul');
select id as t1 from trucks where created_by = auth.uid() \gset
update trucks set vehicle_type = 'frigorific' where id = :'t1';
select t_ok((select vehicle_types = array['frigorific'] from trucks where id = :'t1'), 'trucks: update doar vehicle_type actualizează lista');
update trucks set vehicle_types = array['basculanta','container'], loc_postal_code = '1011 ab' where id = :'t1';
select t_ok((select vehicle_type = 'basculanta' and vehicle_types = array['basculanta','container'] and loc_postal_code = '1011 AB' from trucks where id = :'t1'), 'trucks: update lista + cod poștal');
do $$ begin insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_types, source)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO', array['nava'], 'platforma'); raise exception 'SHOULD FAIL';
exception when invalid_parameter_value then raise notice 'ok trucks: tip necunoscut respins'; end $$;
do $$ begin insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, dest_postal_code, source)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO', 'prelata', 'a;b;c', 'platforma'); raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok trucks: cod poștal cu caractere nepermise respins'; end $$;
-- camion fără tip (anunț din Facebook / date incomplete) rămâne valid
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, source) values (private.my_company_id(), auth.uid(), 'Arad','RO','platforma');
select t_ok((select vehicle_types = '{}' and vehicle_type is null from trucks where created_by = auth.uid() and loc_city = 'Arad'), 'trucks: fără tip => listă goală, vehicle_type null');

-- altă firmă nu poate edita anunțul (RLS neschimbat)
select as_user('f4000000-0000-0000-0000-000000000002');
update loads set vehicle_types = array['duba'], from_postal_code = '99999' where id = :'l1';
reset role;
select t_ok((select vehicle_types = array['prelata','duba','autoutilitara'] and from_postal_code = '405400' from loads where id = :'l1'), 'altă firmă nu poate modifica tipurile / codurile poștale ale anunțului');
-- cititorii anonimi văd coloanele noi
set role anon;
select t_ok((select vehicle_types = array['prelata','duba','autoutilitara'] and from_postal_code = '405400' from loads_public where id = :'l1'), 'anon citește vehicle_types și codurile poștale prin loads_public');
select t_ok((select count(*) from trucks where loc_postal_code = '1011 AB' and vehicle_types = array['basculanta','container']) = 1, 'anon citește coloanele noi ale camioanelor');
reset role;
