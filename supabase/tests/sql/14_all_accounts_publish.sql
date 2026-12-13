\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Toate conturile (expeditor, transportator, casă de expediții, administrator) pot publica ATÂT încărcări, CÂT ȘI camioane libere.
-- Rămân: proprietatea, firma blocată, activarea comercială, garda „propria încărcare", licitarea doar pentru transportatori/case de expediții/admin.
insert into auth.users(id, email) values
 ('f3000000-0000-0000-0000-000000000001','pub-ship@test.ro'), ('f3000000-0000-0000-0000-000000000002','pub-carr@test.ro'),
 ('f3000000-0000-0000-0000-000000000003','pub-fwd@test.ro'),  ('f3000000-0000-0000-0000-000000000004','pub-ship2@test.ro'),
 ('f3000000-0000-0000-0000-000000000009','pub-admin@test.ro'), ('f3000000-0000-0000-0000-000000000008','pub-admin2@test.ro');
update profiles set is_admin = true where id in ('f3000000-0000-0000-0000-000000000009','f3000000-0000-0000-0000-000000000008');
set role authenticated;
select as_user('f3000000-0000-0000-0000-000000000001'); select register_company('Pub Expeditor SRL','shipper','RO9701','Cluj','+40700910100','Ship') is not null as _r \gset
select as_user('f3000000-0000-0000-0000-000000000002'); select register_company('Pub Transportator SRL','carrier','RO9702','Cluj','+40700910200','Carr') is not null as _r \gset
select as_user('f3000000-0000-0000-0000-000000000003'); select register_company('Pub Casa SRL','forwarder','RO9703','Cluj','+40700910300','Fwd') is not null as _r \gset
select as_user('f3000000-0000-0000-0000-000000000004'); select register_company('Pub Expeditor Doi SRL','shipper','RO9704','Cluj','+40700910400','Ship2') is not null as _r \gset
select as_user('f3000000-0000-0000-0000-000000000009'); select register_company('Pub Admin Transport SRL','carrier','RO9709','Cluj','+40700910900','Adm') is not null as _r \gset
select as_user('f3000000-0000-0000-0000-000000000008'); select register_company('Pub Admin Expeditor SRL','shipper','RO9708','Cluj','+40700910800','Adm2') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where name like 'Pub %'; set role authenticated;

-- ---------- expeditor: încărcare + camion ----------
select as_user('f3000000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT','prelata',560,1000,'licitatie', now() + interval '1 hour', 'public', 10);
select t_ok((select count(*) from loads_public where created_by = auth.uid() and to_city = 'Viena') = 1, 'EXPEDITORUL publică o încărcare');
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
select t_ok((select count(*) from trucks where created_by = auth.uid()) = 1, 'EXPEDITORUL publică și un camion liber');
select id as sload from loads_public where created_by = auth.uid() and to_city = 'Viena' \gset
select id as struck from trucks where created_by = auth.uid() \gset

-- ---------- transportator: camion + încărcare ----------
select as_user('f3000000-0000-0000-0000-000000000002');
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
 values (private.my_company_id(), auth.uid(), 'Arad','RO','prelata','platforma');
select t_ok((select count(*) from trucks where created_by = auth.uid()) = 1, 'TRANSPORTATORUL publică un camion');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Arad','RO','Praga','CZ','prelata',800,1200,'licitatie', now() + interval '1 hour', 'public', 10);
select t_ok((select count(*) from loads_public where created_by = auth.uid() and to_city = 'Praga') = 1, 'TRANSPORTATORUL publică și o încărcare');
select id as cload from loads_public where created_by = auth.uid() and to_city = 'Praga' \gset

-- ---------- casă de expediții: ambele ----------
select as_user('f3000000-0000-0000-0000-000000000003');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Budapesta','HU','prelata',400,600,'licitatie', now() + interval '1 hour', 'public', 10);
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
select t_ok((select count(*) from loads_public where created_by = auth.uid()) = 1 and (select count(*) from trucks where created_by = auth.uid()) = 1, 'CASA DE EXPEDIȚII publică și încărcare, și camion');

-- ---------- administrator (firmă transportator ȘI firmă expeditor): publică tot ----------
select as_user('f3000000-0000-0000-0000-000000000009');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Roma','IT','prelata',1500,1800,'licitatie', now() + interval '1 hour', 'public', 10);
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
select t_ok((select count(*) from loads_public where created_by = auth.uid()) = 1 and (select count(*) from trucks where created_by = auth.uid()) = 1, 'ADMIN (firmă transportator) publică încărcare și camion');
select id as aload from loads_public where created_by = auth.uid() and to_city = 'Roma' \gset
select as_user('f3000000-0000-0000-0000-000000000008');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Paris','FR','prelata',1900,2000,'licitatie', now() + interval '1 hour', 'public', 10);
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
select t_ok((select count(*) from loads_public where created_by = auth.uid()) = 1 and (select count(*) from trucks where created_by = auth.uid()) = 1, 'ADMIN (firmă expeditor) publică încărcare și camion');
select id as a2load from loads_public where created_by = auth.uid() and to_city = 'Paris' \gset

select set_config('t.sload', :'sload', false), set_config('t.cload', :'cload', false), set_config('t.aload', :'aload', false), set_config('t.a2load', :'a2load', false);
-- ---------- licitare ----------
-- administratorul (inclusiv cu firmă de tip expeditor) licitează la încărcările ALTOR firme
select t_ok((place_bid(:'sload', 900)).price_eur = 900, 'ADMIN cu firmă de tip expeditor licitează la încărcarea altei firme');
select t_ok((place_bid(:'cload', 1100)).price_eur = 1100, 'ADMIN licitează și la încărcarea unui transportator');
-- garda „propria încărcare": nici administratorul nu poate licita la a lui
do $$ begin perform place_bid(current_setting('t.a2load')::uuid, 1900); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok administratorul nu poate licita la propria încărcare'; end $$;
select as_user('f3000000-0000-0000-0000-000000000009');
do $$ begin perform place_bid(current_setting('t.aload')::uuid, 1700); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok administratorul transportator nu poate licita la propria încărcare'; end $$;
select t_ok((place_bid(:'sload', 890)).price_eur = 890, 'ADMIN transportator licitează la încărcarea expeditorului');
-- transportatorul nu poate licita la propria încărcare, dar poate la a altora
select as_user('f3000000-0000-0000-0000-000000000002');
do $$ begin perform place_bid(current_setting('t.cload')::uuid, 1000); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok transportatorul nu poate licita la propria încărcare'; end $$;
select t_ok((place_bid(:'sload', 880)).price_eur = 880, 'transportatorul licitează la încărcarea altei firme');
-- expeditorul obișnuit (nu administrator) nu licitează: licitarea rămâne pentru transportatori / case de expediții / admin
select as_user('f3000000-0000-0000-0000-000000000004');
do $$ begin perform place_bid(current_setting('t.sload')::uuid, 800); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok expeditorul obișnuit nu licitează'; end $$;

-- ---------- proprietatea: nimeni nu editează / șterge anunțurile altei firme ----------
select as_user('f3000000-0000-0000-0000-000000000002');
update trucks set loc_city = 'Hack' where id = :'struck';
delete from trucks where id = :'struck';
select as_user('f3000000-0000-0000-0000-000000000004');
update loads set budget_eur = 1 where id = :'cload';
delete from loads where id = :'cload';
select as_user('f3000000-0000-0000-0000-000000000009');
update loads set budget_eur = 1 where id = :'cload';   -- administratorul NU primește drepturi de editare pe anunțurile altora prin RLS
delete from trucks where id = :'struck';
reset role;
select t_ok((select budget_eur = 1200 from loads where id = :'cload'), 'încărcarea unei firme nu poate fi modificată de altă firmă (nici de administrator, prin RLS)');
select t_ok((select count(*) from loads where id = :'cload') = 1, 'încărcarea altei firme nu poate fi ștearsă');
select t_ok((select loc_city = 'Cluj-Napoca' from trucks where id = :'struck'), 'camionul altei firme nu poate fi modificat');
select t_ok((select count(*) from trucks where id = :'struck') = 1, 'camionul altei firme nu poate fi șters');
set role authenticated;
-- proprietarul își poate modifica camionul și (fără oferte) încărcarea
select as_user('f3000000-0000-0000-0000-000000000001');
update trucks set loc_city = 'Oradea' where id = :'struck';
select t_ok((select loc_city = 'Oradea' from trucks where id = :'struck'), 'proprietarul își modifică camionul');
-- nu se poate publica în numele altei firme
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline)
  values ((select id from companies where name = 'Pub Transportator SRL'), auth.uid(), 'Cluj-Napoca','RO','Roma','IT','prelata',1500,1800,'licitatie', now() + interval '1 hour');
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok nu se poate publica încărcare în numele altei firme'; end $$;
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
  values ((select id from companies where name = 'Pub Transportator SRL'), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok nu se poate publica camion în numele altei firme'; end $$;

-- ---------- firma blocată nu publică nimic ----------
select as_user('f3000000-0000-0000-0000-000000000009');
select admin_block_company((select id from companies where name = 'Pub Expeditor Doi SRL'), true, 'test publicare');
select as_user('f3000000-0000-0000-0000-000000000004');
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Roma','IT','prelata',1500,1800,'licitatie', now() + interval '1 hour');
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok firma blocată nu poate publica încărcări'; end $$;
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok firma blocată nu poate publica camioane'; end $$;

-- ---------- activarea comercială rămâne obligatorie ----------
reset role;
update companies set commercial_status = 'pending' where name = 'Pub Casa SRL';
set role authenticated;
select as_user('f3000000-0000-0000-0000-000000000003');
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','platforma');
  raise exception 'SHOULD FAIL';
exception when sqlstate 'P0403' then raise notice 'ok firma neactivată comercial nu poate publica camioane'; end $$;
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Roma','IT','prelata',1500,1800,'licitatie', now() + interval '1 hour');
  raise exception 'SHOULD FAIL';
exception when sqlstate 'P0403' then raise notice 'ok firma neactivată comercial nu poate publica încărcări'; end $$;
reset role;
