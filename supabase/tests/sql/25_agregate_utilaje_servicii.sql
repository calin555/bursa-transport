\set ON_ERROR_STOP 1
-- Agregate: rolul „Utilaje și servicii” (EQUIPMENT), separat de transportatori; utilaje pe tipuri, reclasificare fără pierderi,
-- cereri de închiriere și de lucrări, notificări și filtre după tipul și raza utilajelor.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set cl 'a9970000-0000-0000-0000-000000000001'
\set eq 'a9970000-0000-0000-0000-000000000002'
\set tr 'a9970000-0000-0000-0000-000000000003'
\set fa 'a9970000-0000-0000-0000-000000000004'
\set nm 'a9970000-0000-0000-0000-000000000005'
insert into auth.users(id, email) values (:'cl','u-client@test.ro'),(:'eq','u-utilaje@test.ro'),(:'tr','u-transport@test.ro'),(:'fa','u-departe@test.ro'),(:'nm','u-fara-utilaje@test.ro');
update private.app_settings set value = 'false' where key = 'agg_anaf_required';
update agg_config set require_verified = false, commission_mode = 'procent', commission_pct = 0;
select t_cui('783301') as c1, t_cui('783302') as c2, t_cui('783303') as c3, t_cui('783304') as c4 \gset
set role authenticated;

-- prestator de utilaje (Huedin): rolul EQUIPMENT, fără CARRIER
select as_user(:'eq'); select agg_save_member('{"terms":true,"notify_radius_km":30}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('services',jsonb_build_array('utilaje'),'name','Utilaje Rol SRL','cui',:'c1','phone','0740000091','lat',46.87,'lng',23.03,'county','CJ','locality','Huedin')) is not null as _r \gset
select t_ok(agg_me()->'roles' = '["EQUIPMENT"]', 'firma cu utilaje are rolul EQUIPMENT, nu CARRIER');
select t_err($$select agg_save_vehicle('{"kind":"camion_8x4","payload_t":20,"county":"CJ","locality":"Huedin"}')$$, 'prestatorul de utilaje nu adaugă camioane fără rolul de transportator', '42501');
select t_err($$select agg_save_vehicle('{"kind":"macara","county":"CJ","locality":"Huedin","rate_basis":"ora"}')$$, 'macaraua cere capacitatea de ridicare', '22023');
select t_err($$select agg_save_vehicle('{"kind":"excavator","county":"CJ","locality":"Huedin","specs":{"bucket_m3":1}}')$$, 'excavatorul cere greutatea', '22023');
select t_err($$select agg_save_vehicle('{"kind":"excavator","county":"CJ","locality":"Huedin","rate_basis":"cursa","specs":{"weight_t":21}}')$$, 'utilajele nu se tarifează pe cursă', '22023');
select agg_save_vehicle(jsonb_build_object('kind','excavator','county','CJ','locality','Huedin','lat',46.87,'lng',23.03,'radius_km',30,'rate_ron',220,'rate_basis','ora','mobilization_ron',400,
  'operator_included',true,'fuel_included',false,'specs',jsonb_build_object('brand','Caterpillar','model','320','weight_t',21,'bucket_m3',1.2,'dig_depth_m',6.5,'blade_m',3,'hack','x'))) as ex \gset
reset role;
select t_ok((select specs = '{"brand":"Caterpillar","model":"320","weight_t":21,"bucket_m3":1.2,"dig_depth_m":6.5}' and mobilization_ron = 400 and radius_km = 30 and rate_basis = 'ora' from agg_vehicles where id = :'ex'),
  'câmpurile depind de tip: lama nu e câmp de excavator, cheile necunoscute se ignoră');
set role authenticated; select as_user(:'eq');
select agg_save_vehicle('{"kind":"miniexcavator","county":"CJ","locality":"Huedin","rate_basis":"lucrare","specs":{"weight_t":2.5}}'::jsonb) is not null as _r \gset
select t_ok(true, 'tarif pe lucrare acceptat');
-- utilajul vechi, fără greutate, se salvează în continuare (de ex. comutarea disponibilității)
reset role; insert into agg_vehicles(provider_id, kind, county, locality) select id, 'excavator', 'CJ', 'Huedin' from agg_providers where user_id = :'eq' returning id as old_ex \gset
set role authenticated; select as_user(:'eq');
select agg_save_vehicle(jsonb_build_object('id',:'old_ex','kind','excavator','county','CJ','locality','Huedin','available',false,'specs','{}'::jsonb)) is not null as _r \gset
select t_ok(true, 'utilajele vechi fără date noi rămân editabile');
select t_err(format('select agg_save_vehicle(%L)', jsonb_build_object('kind','compactor','county','CJ','locality','Huedin','specs',jsonb_build_object('weight_t',3),'available_from',current_date - 1)), 'disponibil de la: nu în trecut', '22023');

-- transportator: CARRIER; utilajul înscris ca „alt vehicul” se reclasifică fără pierderi, după ce firma adaugă rolul
select as_user(:'tr'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','Transport Rol SRL','cui',:'c2','phone','0740000092','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok(agg_me()->'roles' = '["CARRIER"]', 'transportatorul are doar rolul CARRIER');
select agg_save_vehicle('{"kind":"alt","label":"Buldozer vechi","payload_t":12,"county":"CJ","locality":"Dej","rate_ron":150,"rate_basis":"ora"}'::jsonb) as alt \gset
select t_err(format('select agg_save_vehicle(%L)', jsonb_build_object('id',:'alt','kind','buldozer','county','CJ','locality','Dej','specs',jsonb_build_object('weight_t',18))), 'reclasificarea în utilaj cere rolul Utilaje și servicii', '42501');
select t_ok(agg_add_role('EQUIPMENT') = '["CARRIER", "EQUIPMENT"]', 'aceeași firmă adaugă rolul, fără cont nou');
select agg_save_vehicle(jsonb_build_object('id',:'alt','kind','buldozer','label','Buldozer vechi','county','CJ','locality','Dej','rate_ron',150,'rate_basis','ora','specs',jsonb_build_object('weight_t',18,'blade_m',3.4))) is not null as _r \gset
reset role;
select t_ok((select kind = 'buldozer' and payload_t = 12 and label = 'Buldozer vechi' and rate_ron = 150 and specs->>'blade_m' = '3.4' from agg_vehicles where id = :'alt'), 'reclasificat: tipul nou, datele vechi păstrate');
select t_ok((select cui = :'c2' from agg_providers where user_id = :'tr'), 'firma rămâne aceeași (același CUI)');
set role authenticated; select as_user(:'tr');
select t_err($$select agg_add_role('SUPPLIER')$$, 'furnizorul se activează din datele firmei', '22023');

-- prestator departe (Iași), excavator cu rază mică
select as_user(:'fa'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('services',jsonb_build_array('utilaje'),'name','Utilaje Departe SRL','cui',:'c3','phone','0740000093','lat',47.16,'lng',27.58,'county','IS','locality','Iași','radius_km',500)) is not null as _r \gset
select agg_save_vehicle('{"kind":"excavator","county":"IS","locality":"Iași","lat":47.16,"lng":27.58,"radius_km":40,"specs":{"weight_t":20}}'::jsonb) is not null as _r \gset
-- prestator fără utilaje înscrise, lângă Huedin: rămâne regula de până acum (sediul și raza de notificare)
select as_user(:'nm'); select agg_save_member('{"terms":true,"notify_radius_km":50}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('services',jsonb_build_array('utilaje'),'name','Utilaje Fara SRL','cui',:'c4','phone','0740000094','lat',46.86,'lng',23.05,'county','CJ','locality','Huedin')) is not null as _r \gset

-- cumpărător: lucrare de săpături lângă Huedin
select as_user(:'cl'); select agg_save_member('{"terms":true,"is_client_pf":true}') is not null as _r \gset
select t_err(format('select agg_create_request(%L)', jsonb_build_object('client_kind','pf','mode','utilaje','category','sapaturi','qty',1,'unit','lucrare','county','CJ','locality','Huedin','address','Str. U 1','truck_access','mare','lat',46.88,'lng',23.04,'contact_name','Ion','phone','0740000095','delivery_date',current_date + 5)), 'lucrarea cere descrierea', '22023');
select t_err(format('select agg_create_request(%L)', jsonb_build_object('client_kind','pf','mode','utilaje','category','excavator','qty',1,'unit','lucrare','county','CJ','locality','Huedin','address','Str. U 1','truck_access','mare','lat',46.88,'lng',23.04,'contact_name','Ion','phone','0740000095','delivery_date',current_date + 5)), 'închirierea se cere pe ore sau zile', '22023');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','utilaje','category','sapaturi','qty',120,'unit','m3','county','CJ','locality','Huedin','address','Str. U 1','truck_access','mare','lat',46.88,'lng',23.04,'contact_name','Ion','phone','0740000095','delivery_date',current_date + 5,
  'specs',jsonb_build_object('job','Săpătură fundație casă 10 x 12 m, adâncime 1 m','operator',true,'fuel',true,'area_m2',120))) as wreq \gset
reset role;
select t_ok((select specs->>'service' = 'lucrare' and specs->>'fuel' = 'true' and unit = 'm3' and needs = '{utilaje}' from agg_requests where id = :'wreq'), 'cererea de lucrare: tip, unitate, componente');
set role authenticated; select as_user(:'cl');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','utilaje','category','macara','qty',2,'unit','zile','county','CJ','locality','Huedin','address','Str. U 2','truck_access','mare','lat',46.88,'lng',23.04,'contact_name','Ion','phone','0740000095','delivery_date',current_date + 6)) as mreq \gset
reset role;
select t_ok(exists (select 1 from agg_notifications where user_id = :'eq' and link = '#/cerere/' || :'wreq'), 'prestatorul cu excavator în rază primește lucrarea de săpături');
select t_ok(not exists (select 1 from agg_notifications where user_id = :'fa' and link = '#/cerere/' || :'wreq'), 'excavatorul din afara razei lui de lucru nu e anunțat');
select t_ok(exists (select 1 from agg_notifications where user_id = :'nm' and link = '#/cerere/' || :'wreq'), 'firma fără utilaje înscrise: sediul și raza de notificare');
select t_ok(not exists (select 1 from agg_notifications where user_id = :'eq' and link = '#/cerere/' || :'mreq'), 'fără macara, nu primește cererea de macara');
select t_ok(not exists (select 1 from agg_notifications where user_id = :'tr' and link = '#/cerere/' || :'wreq'), 'buldozerul nu e pentru săpături; transportul nu e anunțat la lucrări');
select count(distinct user_id) as nn from agg_notifications where link = '#/cerere/' || :'wreq' \gset
set role authenticated; select as_user(:'cl');
select t_ok(agg_count_eligible(jsonb_build_object('category','sapaturi','mode','utilaje','lat',46.88,'lng',23.04)) = :nn and :nn >= 2, 'numărul firmelor care primesc cererea folosește aceeași regulă');

-- filtrul „doar ce pot acoperi cu utilajele mele”
select as_user(:'eq');
select t_ok(exists (select 1 from jsonb_array_elements(agg_list_requests('{"fit":"utilaje","needs_any":["utilaje","pompare","manopera"]}')->'items') x where x->>'id' = :'wreq')
  and not exists (select 1 from jsonb_array_elements(agg_list_requests('{"fit":"utilaje"}')->'items') x where x->>'id' = :'mreq'), 'filtrul după utilajele mele: tip și rază');
select as_user(:'fa');
select t_ok(not exists (select 1 from jsonb_array_elements(agg_list_requests('{"fit":"utilaje"}')->'items') x where x->>'id' = :'wreq')
  and exists (select 1 from jsonb_array_elements(agg_list_requests('{}')->'items') x where x->>'id' = :'wreq'), 'filtrul ascunde lucrările din afara razei; lista completă le arată');
-- oferta pentru lucrare
select as_user(:'eq');
select agg_submit_offer(jsonb_build_object('request_id',:'wreq','covers',jsonb_build_array('utilaje'),'equipment_ron',6500,'vat_mode','inclus','valid_until',current_date + 3,'delivery_date',current_date + 5)) is not null as _r \gset
select t_ok((agg_get_request(:'wreq')->'my_offer'->>'total_ron')::numeric = 6500, 'prestatorul trimite oferta pentru lucrare');
select t_ok((select c->>'service' from jsonb_array_elements(agg_meta()->'categories') c where c->>'slug' = 'demolari') = 'lucrare'
  and (select c->>'service' from jsonb_array_elements(agg_meta()->'categories') c where c->>'slug' = 'excavator') = 'inchiriere', 'categoriile de utilaje: închiriere sau lucrare');
reset role;
select t_ok(not has_function_privilege('anon', 'public.agg_add_role(text)', 'execute'), 'adăugarea rolului cere cont');
