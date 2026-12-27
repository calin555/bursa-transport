\set ON_ERROR_STOP 1
-- Agregate: rolurile BUYER / SUPPLIER / CARRIER (calculate din datele existente), permisiuni pe server, ofertele primite.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set by 'a9950000-0000-0000-0000-000000000001'
\set su 'a9950000-0000-0000-0000-000000000002'
\set ca 'a9950000-0000-0000-0000-000000000003'
\set bo 'a9950000-0000-0000-0000-000000000004'
insert into auth.users(id, email) values (:'by','r-cumparator@test.ro'),(:'su','r-furnizor@test.ro'),(:'ca','r-transportator@test.ro'),(:'bo','r-ambele@test.ro');
update private.app_settings set value = 'false' where key = 'agg_anaf_required';
update agg_config set require_verified = false, commission_mode = 'procent', commission_pct = 0;
select t_cui('781301') as c1, t_cui('781302') as c2, t_cui('781303') as c3 \gset

set role authenticated;
-- cumpărător persoană fizică
select as_user(:'by'); select agg_save_member('{"terms":true}') is not null as _r \gset
select t_ok(coalesce(jsonb_array_length(agg_me()->'roles'), 0) = 0, 'cont nou fără rol: nicio permisiune');
select t_err($$select agg_create_request('{"client_kind":"pf","mode":"material","category":"nisip"}')$$, 'fără rolul BUYER nu se pot publica cereri', '42501');
select agg_save_member('{"terms":true,"is_client_pf":true}') is not null as _r \gset
select t_ok(agg_me()->'roles' = '["BUYER"]', 'persoana fizică are rolul BUYER');
select t_err($$select agg_save_vehicle('{"kind":"basc_7_5","payload_t":7,"county":"CJ","locality":"Dej"}')$$, 'cumpărătorul nu poate adăuga vehicule', '42501');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','material_transport','category','nisip','qty',20,'unit','t','county','CJ','locality','Cluj-Napoca','address','Str. R 1','lat',46.78,'lng',23.60,'truck_access','mare','contact_name','Ana','phone','0740000071','delivery_date', current_date + 5)) as rid \gset

-- furnizor (balastieră fără transport): SUPPLIER, fără flotă
select as_user(:'su'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'name','Balast Rol SRL','cui',:'c1','phone','0740000072','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok(agg_me()->'roles' = '["SUPPLIER"]', 'balastiera are rolul SUPPLIER');
select t_err($$select agg_save_vehicle('{"kind":"basc_7_5","payload_t":7,"county":"CJ","locality":"Dej"}')$$, 'furnizorul fără transport nu are flotă', '42501');
select t_err($$select agg_create_request('{"client_kind":"pj","mode":"material","category":"nisip"}')$$, 'furnizorul fără rolul BUYER nu publică cereri', '42501');
select agg_save_product('{"category":"nisip","price_ron":40}') is not null as _r \gset
select t_ok(agg_list_requests(jsonb_build_object('needs_any', jsonb_build_array('material'), 'county', 'CJ'))->'items' @> jsonb_build_array(jsonb_build_object('id', :'rid')), 'filtrul pe nevoi: cererea cu material apare la furnizor');
select agg_submit_offer(jsonb_build_object('request_id',:'rid','covers',jsonb_build_array('material'),'material_unit_ron',45,'price_unit','t','vat_mode','exclus','valid_until',current_date + 3,'delivery_date',current_date + 5,'origin','Balastiera')) as oid \gset

-- transportator: CARRIER, are flotă, nu are catalog
select as_user(:'ca'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','Transport Rol SRL','cui',:'c2','phone','0740000073','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok(agg_me()->'roles' = '["CARRIER"]', 'transportatorul are rolul CARRIER');
select t_ok(agg_save_vehicle('{"kind":"basc_7_5","payload_t":7,"county":"CJ","locality":"Dej"}') is not null, 'transportatorul își adaugă flota');
select t_err($$select agg_save_product('{"category":"nisip","price_ron":40}')$$, 'transportatorul nu are catalog de materiale', '42501');
select t_ok(not (agg_list_requests(jsonb_build_object('needs_any', jsonb_build_array('pompare'), 'county', 'CJ'))->'items' @> jsonb_build_array(jsonb_build_object('id', :'rid')))
  and agg_list_requests(jsonb_build_object('needs_any', jsonb_build_array('transport','pompare'), 'county', 'CJ'))->'items' @> jsonb_build_array(jsonb_build_object('id', :'rid')), 'filtrul pe nevoi: cursa de transport apare, cea fără transport nu');

-- balastieră cu basculante și client firmă: toate cele trei roluri în același cont
select as_user(:'bo'); select agg_save_member(jsonb_build_object('terms',true,'is_client_pj',true,'company_name','Toate Rolurile SRL','cui',:'c3','phone','0740000074')) is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'is_transporter',true,'name','Toate Rolurile SRL','cui',:'c3','phone','0740000074','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok(agg_me()->'roles' = '["BUYER", "SUPPLIER", "CARRIER"]', 'un cont poate avea toate cele trei roluri');

-- ofertele primite: doar ale cererilor mele
select as_user(:'by');
select t_ok(jsonb_array_length(agg_received_offers()) = 1 and agg_received_offers()->0->'provider'->>'name' = 'Balast Rol SRL', 'cumpărătorul vede ofertele primite, cu firma ofertantă');
select as_user(:'su');
select t_ok(jsonb_array_length(agg_received_offers()) = 0, 'furnizorul nu vede ofertele altora prin lista cumpărătorului');
reset role; set role anon;
select t_err($$select agg_received_offers()$$, 'vizitatorii nu au acces la ofertele primite', '42501');
reset role;
-- administratorul cu firmă vede cererea ca ofertant (poate oferta); supravegherea se cere explicit
reset role; update profiles set is_admin = true where id = :'su';
set role authenticated; select as_user(:'su');
select t_ok(agg_get_request(:'rid')->>'role' = 'provider' and (agg_get_request(:'rid')->>'can_admin')::boolean and agg_get_request(:'rid') ? 'my_offer', 'administratorul cu firmă vede cererea ca ofertant, cu propria ofertă');
select t_ok(agg_get_request(:'rid', 'admin')->>'role' = 'admin' and jsonb_array_length(agg_get_request(:'rid', 'admin')->'offers') >= 1, 'vederea de administrator rămâne disponibilă la cerere');
select as_user(:'by');
select t_ok(agg_get_request(:'rid', 'admin')->>'role' = 'client', 'clientul nu poate cere vederea de administrator');
select as_user(:'ca');
select t_ok(agg_get_request(:'rid', 'admin')->>'role' = 'provider' and not (agg_get_request(:'rid') ? 'offers'), 'ofertantul obișnuit nu primește ofertele celorlalți nici cu p_as');
reset role; update profiles set is_admin = false where id = :'su';
-- rol pierdut la suspendare
update agg_members set suspended = true where user_id = :'by';
set role authenticated; select as_user(:'by');
select t_ok(coalesce(jsonb_array_length(agg_me()->'roles'), 0) = 0, 'contul suspendat pierde rolul BUYER');
reset role;
