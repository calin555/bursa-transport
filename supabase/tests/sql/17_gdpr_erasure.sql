\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Ștergerea contului la cererea GDPR (Administrare → GDPR → „Șterge contul definitiv”)
reset role;
insert into auth.users(id, email) values
 ('a9000000-0000-0000-0000-000000000001','gd-admin@test.ro'),
 ('a9000000-0000-0000-0000-000000000002','gd-exp@test.ro'),      -- expeditor cu istoric (cursă atribuită)
 ('a9000000-0000-0000-0000-000000000003','gd-car@test.ro'),      -- transportator (rămâne)
 ('a9000000-0000-0000-0000-000000000004','gd-nou@test.ro'),      -- firmă fără istoric
 ('a9000000-0000-0000-0000-000000000005','gd-fara@test.ro'),     -- cont fără firmă
 ('a9000000-0000-0000-0000-000000000006','gd-admin2@test.ro');   -- alt administrator
update profiles set is_admin = true where id in ('a9000000-0000-0000-0000-000000000001','a9000000-0000-0000-0000-000000000006');
set role authenticated;
select as_user('a9000000-0000-0000-0000-000000000002'); select register_company('GD Expeditor SRL','shipper','RO9901','Cluj','+40700990100','Ana Gdpr') is not null as _r \gset
select private.my_company_id() as exp \gset
select as_user('a9000000-0000-0000-0000-000000000003'); select register_company('GD Carrier SRL','carrier','RO9902','Cluj','+40700990200','Carol') is not null as _r \gset
select private.my_company_id() as car \gset
select as_user('a9000000-0000-0000-0000-000000000004'); select register_company('GD Nou SRL','carrier','RO9903','Iasi','+40700990300','Nae Nou') is not null as _r \gset
select private.my_company_id() as nou \gset
reset role;
update companies set commercial_status = 'approved' where name like 'GD %';
insert into consents(user_id, kind, version, accepted) values ('a9000000-0000-0000-0000-000000000002','terms','v1',true), ('a9000000-0000-0000-0000-000000000004','terms','v1',true);
-- o cursă activă și una atribuită (istoric) ale expeditorului
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline, phone, contact_name)
values (:'exp', 'a9000000-0000-0000-0000-000000000002', 'Cluj-Napoca','RO','Viena','AT','prelata',20,900,'licitatie', now() + interval '1 day', '+40700990111', 'Ana Gdpr');
select id as l_activ from loads where to_city = 'Viena' and shipper_company_id = :'exp' \gset
insert into loads(shipper_company_id, created_by, carrier_company_id, status, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, final_price_eur, phone, contact_name)
values (:'exp', 'a9000000-0000-0000-0000-000000000002', :'car', 'livrat', 'Cluj-Napoca','RO','Praga','CZ','prelata',20,1000,'contact', 1500, '+40700990111', 'Ana Gdpr');
select id as l_livrat from loads where to_city = 'Praga' and shipper_company_id = :'exp' \gset
insert into messages(load_id, company_id, author_id, body) values (:'l_activ', :'exp', 'a9000000-0000-0000-0000-000000000002', 'Marfa e paletizată.');
set role authenticated;
select as_user('a9000000-0000-0000-0000-000000000003');
select place_bid(:'l_activ', 1100, null) is not null as _b \gset
-- cererile de ștergere
select as_user('a9000000-0000-0000-0000-000000000002'); select request_gdpr('delete', 'vreau ștergerea') as req_exp \gset
select request_gdpr('delete', null) as req_exp2 \gset
select request_gdpr('export', null) as req_export \gset
select as_user('a9000000-0000-0000-0000-000000000004'); select request_gdpr('delete', null) as req_nou \gset
select as_user('a9000000-0000-0000-0000-000000000005'); select request_gdpr('delete', null) as req_fara \gset
select as_user('a9000000-0000-0000-0000-000000000006'); select request_gdpr('delete', null) as req_admin2 \gset

-- doar administratorii
select as_user('a9000000-0000-0000-0000-000000000003');
do $$ begin perform admin_erase_account((select id from gdpr_requests limit 1)); raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok un utilizator obișnuit nu poate șterge conturi'; end $$;
select as_user('a9000000-0000-0000-0000-000000000001');
select set_config('t.req_export', :'req_export', false), set_config('t.req_admin2', :'req_admin2', false) \gset
do $$ begin perform admin_erase_account(current_setting('t.req_export')::uuid); raise exception 'SHOULD FAIL';
exception when others then if sqlerrm like 'SHOULD FAIL%' then raise; end if; raise notice 'ok cererea de export nu șterge contul'; end $$;
do $$ begin perform admin_erase_account(current_setting('t.req_admin2')::uuid); raise exception 'SHOULD FAIL';
exception when others then if sqlerrm like 'SHOULD FAIL%' then raise; end if; raise notice 'ok contul de administrator nu se șterge'; end $$;

-- 1) expeditor cu istoric: firma rămâne anonimizată
select admin_erase_account(:'req_exp') as res_exp \gset
reset role;
select t_ok(not exists (select 1 from auth.users where id = 'a9000000-0000-0000-0000-000000000002'), 'contul de autentificare e șters');
select t_ok(not exists (select 1 from profiles where id = 'a9000000-0000-0000-0000-000000000002'), 'profilul e șters');
select t_ok(not exists (select 1 from consents where user_id = 'a9000000-0000-0000-0000-000000000002'), 'consimțămintele contului sunt șterse');
select t_ok(not exists (select 1 from loads where id = :'l_activ'), 'cursa activă a expeditorului e ștearsă');
select t_ok(not exists (select 1 from bids where load_id = :'l_activ'), 'ofertele pe cursa ștearsă dispar');
select t_ok((select created_by is null and contact_name is null and phone is null and status = 'livrat' from loads where id = :'l_livrat'), 'cursa livrată rămâne, fără date personale');
select t_ok((select name = 'Firmă ștearsă' and phone is null and contact_name is null and blocked from companies where id = :'exp'), 'firma cu istoric e anonimizată și blocată');
select t_ok((:'res_exp'::jsonb->>'company') like 'firmă anonimizată%', 'rezultatul spune că firma a fost anonimizată');
select t_ok((select status = 'done' and user_id is null and note like '%Cont șters%' from gdpr_requests where id = :'req_exp'), 'cererea rămâne în evidență, rezolvată, fără legătura cu contul');
select t_ok((select status = 'done' from gdpr_requests where id = :'req_exp2') and (select status = 'done' from gdpr_requests where id = :'req_export'), 'celelalte cereri ale contului se închid');
select t_ok(not exists (select 1 from audit_log where coalesce(old_data::text, '') || coalesce(new_data::text, '') like any (array['%+40700990100%', '%+40700990111%', '%Ana Gdpr%', '%gd-exp@test.ro%'])), 'jurnalul de audit nu mai conține date personale');
select t_ok(exists (select 1 from companies where id = :'car' and name = 'GD Carrier SRL'), 'transportatorul nu e afectat');

-- 2) firmă fără istoric: se șterge cu totul
set role authenticated; select as_user('a9000000-0000-0000-0000-000000000001');
select admin_erase_account(:'req_nou') as res_nou \gset
reset role;
select t_ok(not exists (select 1 from companies where id = :'nou') and (:'res_nou'::jsonb->>'company') = 'firmă ștearsă', 'firma fără istoric e ștearsă complet');
select t_ok(not exists (select 1 from auth.users where id = 'a9000000-0000-0000-0000-000000000004'), 'contul firmei noi e șters');

-- 3) cont fără firmă
set role authenticated; select as_user('a9000000-0000-0000-0000-000000000001');
select admin_erase_account(:'req_fara') is not null as _f \gset
reset role;
select t_ok(not exists (select 1 from auth.users where id = 'a9000000-0000-0000-0000-000000000005'), 'contul fără firmă e șters');

-- a doua oară nu merge; înregistrările imuabile rămân protejate în afara ștergerii
set role authenticated; select as_user('a9000000-0000-0000-0000-000000000001');
select set_config('t.req_fara', :'req_fara', false) \gset
do $$ begin perform admin_erase_account(current_setting('t.req_fara')::uuid); raise exception 'SHOULD FAIL';
exception when others then if sqlerrm like 'SHOULD FAIL%' then raise; end if; raise notice 'ok cererea rezolvată nu se poate executa din nou'; end $$;
reset role;
do $$ begin delete from consents where user_id = 'a9000000-0000-0000-0000-000000000006'; insert into consents(user_id, kind, version, accepted) values ('a9000000-0000-0000-0000-000000000006','terms','v1',true);
  delete from consents where user_id = 'a9000000-0000-0000-0000-000000000006'; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok consimțămintele rămân imuabile în afara ștergerii GDPR'; end $$;
select t_ok(current_setting('bursa.gdpr_erase', true) is distinct from 'on', 'indicatorul de ștergere nu rămâne activ');
set role authenticated;
select as_user('a9000000-0000-0000-0000-000000000003');
do $$ begin perform set_config('bursa.gdpr_erase', 'on', true); delete from consents; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok clientul nu poate ocoli protecția setând indicatorul'; end $$;
reset role;

-- firma demo nu se atinge: utilizatorul singur pe o firmă demo doar se desprinde de ea
insert into auth.users(id, email) values ('a9000000-0000-0000-0000-000000000007','gd-demo@test.ro');
insert into companies(id, name, type, cui, city, country, is_demo) values ('a9000000-0000-0000-0000-0000000000d1','GD Demo SRL','shipper','RO9907','Cluj','RO', true);
update profiles set company_id = 'a9000000-0000-0000-0000-0000000000d1' where id = 'a9000000-0000-0000-0000-000000000007';
insert into loads(shipper_company_id, from_city, from_country, to_city, to_country, vehicle_type, weight_t, bid_mode, bid_deadline, is_demo)
values ('a9000000-0000-0000-0000-0000000000d1','Cluj-Napoca','RO','Lyon','FR','prelata',20,'licitatie', now() + interval '1 day', true);
insert into gdpr_requests(user_id, kind) values ('a9000000-0000-0000-0000-000000000007','delete');
set role authenticated; select as_user('a9000000-0000-0000-0000-000000000001');
select t_ok(cardinality(admin_gdpr_doc_paths((select id from gdpr_requests where user_id = 'a9000000-0000-0000-0000-000000000007'))) = 0, 'firma demo: nicio cale de document de șters');
select admin_erase_account((select id from gdpr_requests where user_id = 'a9000000-0000-0000-0000-000000000007')) as res_demo \gset
reset role;
select t_ok((:'res_demo'::jsonb->>'company') = 'firmă demo păstrată', 'rezultatul spune că firma demo a fost păstrată');
select t_ok(exists (select 1 from companies where id = 'a9000000-0000-0000-0000-0000000000d1' and name = 'GD Demo SRL' and not blocked), 'firma demo rămâne neschimbată');
select t_ok(exists (select 1 from loads where shipper_company_id = 'a9000000-0000-0000-0000-0000000000d1' and to_city = 'Lyon'), 'cursele demo rămân');
select t_ok(not exists (select 1 from auth.users where id = 'a9000000-0000-0000-0000-000000000007'), 'contul legat de firma demo e totuși șters');
-- căile documentelor: doar pentru admin
set role authenticated; select as_user('a9000000-0000-0000-0000-000000000003');
do $$ begin perform admin_gdpr_doc_paths(gen_random_uuid()); raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok căile documentelor sunt doar pentru administratori'; end $$;
reset role;
