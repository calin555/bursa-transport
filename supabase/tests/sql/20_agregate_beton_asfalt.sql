\set ON_ERROR_STOP 1
-- Agregate, extinderea beton / asfalt / utilaje: stații, oferte pe componente, combinarea furnizorilor, fezabilitate, livrări programate, hartă.
reset role;
create or replace function public.t_err(p_sql text, p_msg text, p_state text default null) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if p_state is not null and sqlstate <> p_state then raise exception 'FAIL: % (SQLSTATE % în loc de %: %)', p_msg, sqlstate, p_state, sqlerrm; end if;
    raise notice 'ok % (%)', p_msg, sqlerrm; return;
  end;
  raise exception 'FAIL: % (nu a eșuat)', p_msg;
end $$;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set cl 'a9920000-0000-0000-0000-000000000001'
\set st 'a9920000-0000-0000-0000-000000000002'
\set po 'a9920000-0000-0000-0000-000000000003'
\set as 'a9920000-0000-0000-0000-000000000004'
\set adm 'a9920000-0000-0000-0000-000000000009'
insert into auth.users(id, email) values (:'cl','b-client@test.ro'),(:'st','b-statie@test.ro'),(:'po','b-pompe@test.ro'),(:'as','b-asfalt@test.ro'),(:'adm','b-admin@test.ro');
update profiles set is_admin = true where id = :'adm';
update agg_config set require_verified = false, commission_mode = 'procent', commission_pct = 0;
create or replace function public.t_cui(b text) returns text language sql as $$ select b || g from generate_series(0, 9) g where private.ro_cui_valid(b || g) limit 1 $$;
grant execute on function public.t_cui(text) to authenticated; grant usage on schema private to authenticated;
select t_cui('770101') as c1, t_cui('770102') as c2, t_cui('770103') as c3 \gset
select t_ok(not exists (select 1 from information_schema.role_table_grants where table_name in ('agg_plants','agg_deliveries') and grantee in ('anon','authenticated')) and (select bool_and(relrowsecurity) from pg_class where relname in ('agg_plants','agg_deliveries')), 'tabelele noi: RLS activ, fără acces direct');
set role authenticated;

-- ---------- înscriere ----------
select as_user(:'cl'); select agg_save_member('{"terms":true,"is_client_pf":true,"is_client_pj":true,"company_name":"Client SRL","cui":"14399840"}') is not null as _r \gset
select as_user(:'st'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('statie_betoane'),'name','Betoane Test SRL','cui',:'c1','phone','0740000011','lat',44.43,'lng',26.10,'county','B','locality','București')) is not null as _r \gset
select t_err($$select agg_save_plant('{"kind":"asfalt","name":"X","county":"CJ","locality":"Huedin","lat":46.87,"lng":23.03}')$$, 'stația de asfalt cere rolul potrivit', '42501');
select agg_save_plant(jsonb_build_object('kind','beton','name','Stația Huedin','county','CJ','locality','Huedin','lat',46.87,'lng',23.05,'capacity',60,'radius_km',40,'mixers',5,'pumps',1,'max_minutes',30,'certificates','Certificat test','docs',jsonb_build_array(:'st' || '/certificat.pdf'))) as plant \gset
select agg_save_product('{"category":"beton","granulation":"C25/30","price_ron":480,"unit":"m3"}') is not null as _r \gset
select t_err($$select agg_save_product('{"category":"nisip","price_ron":40}')$$, 'stația de betoane nu publică agregate fără rol', '42501');
select t_err($$select agg_save_vehicle('{"kind":"autobetoniera","county":"CJ","locality":"Huedin"}')$$, 'autobetoniera cere volumul tobei', '22023');
select agg_save_vehicle('{"kind":"autobetoniera","volume_m3":9,"county":"CJ","locality":"Huedin"}') is not null as _r \gset
select as_user(:'po'); select agg_save_member('{"terms":true}') is not null as _r \gset
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('name','Fara Rol','cui',:'c2','phone','0740000012','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')), 'fără niciun rol: refuzat', '22023');
select agg_save_provider(jsonb_build_object('services',jsonb_build_array('pompare'),'name','Pompe Test SRL','cui',:'c2','phone','0740000012','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select agg_save_vehicle('{"kind":"pompa","boom_m":36,"county":"CJ","locality":"Cluj-Napoca","rate_ron":350,"rate_basis":"ora"}') is not null as _r \gset
select as_user(:'as'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('statie_asfalt'),'services',jsonb_build_array('asfaltare'),'name','Asfalt Test SRL','cui',:'c3','phone','0740000013','lat',46.80,'lng',23.40,'county','CJ','locality','Gilău')) is not null as _r \gset

-- ---------- hartă și firme eligibile ----------
set role anon; select as_user('');
select t_ok((select count(*) from jsonb_array_elements(agg_map('{"kinds":["statie_betoane"],"lat":46.87,"lng":23.03,"radius":20}')) x where x->>'plant' = 'Stația Huedin') = 1, 'harta arată stația la locația ei, nu sediul din București');
select t_ok(jsonb_array_length(agg_map('{"kinds":["asfaltare"]}')) >= 1 and agg_map('{}')::text !~ '07400000', 'harta nu conține telefoane');
select t_ok(agg_count_eligible('{"category":"beton","mode":"material_transport","pump":true,"lat":46.87,"lng":23.03,"radius":50}') = 2 and agg_count_eligible('{"category":"beton","mode":"material_transport","lat":46.87,"lng":23.03,"radius":50}') = 1, 'numărul de firme eligibile ține cont de pompă');
set role authenticated;
select as_user(:'po'); select agg_save_provider(jsonb_build_object('is_transporter',true,'services',jsonb_build_array('pompare'),'name','Pompe Test SRL','cui',:'c2','phone','0740000012','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select agg_save_vehicle('{"kind":"camion_8x4","payload_t":20,"county":"CJ","locality":"Cluj-Napoca"}') is not null as _r \gset
select t_ok(agg_count_eligible('{"category":"beton","mode":"transport","lat":46.87,"lng":23.03,"radius":50}') = 0 and agg_count_eligible('{"category":"asfalt-la-cald","mode":"transport","lat":46.87,"lng":23.03,"radius":50}') = 1, 'basculanta transportă asfalt, dar nu beton');

-- ---------- beton cu pompă: oferte pe componente ----------
select as_user(:'cl');
\set breq '{"client_kind":"pf","mode":"material_transport","category":"beton","granulation":"C25/30","qty":24,"unit":"m3","county":"CJ","locality":"Huedin","address":"Str. Turnării 3","lat":46.871,"lng":23.031,"truck_access":"mare","contact_name":"Ion","phone":"0740111222","radius_km":50'
select t_err(format('select agg_create_request(%L)', :'breq' || ',"delivery_date":"' || current_date + 4 || '"}'), 'betonul cere ora turnării', '22023');
select t_err(format('select agg_create_request(%L)', replace(:'breq', 'material_transport', 'executie') || ',"time_from":"08:00","delivery_date":"' || current_date + 4 || '"}'), 'execuția completă e doar pentru asfalt', '22023');
select agg_create_request((:'breq' || ',"time_from":"08:00","specs":{"consistency":"S4","exposure":"XC4","dmax":"16 mm","pump":true,"boom_m":36,"rate_m3h":20,"hack":"x"},"slots":[{"date":"' || current_date + 4 || '","from":"08:00","to":"10:00","qty":12},{"date":"' || current_date + 5 || '","from":"08:00","qty":12}]}')::jsonb) as req \gset
select t_ok(agg_get_request(:'req')->'needs' = '["material","transport","pompare"]' and not agg_get_request(:'req')->'specs' ? 'hack' and jsonb_array_length(agg_get_request(:'req')->'slots') = 2, 'cererea păstrează componentele, programul și doar specificațiile cunoscute');
select as_user(:'st'); select t_ok(agg_my_notifications()->0->>'title' like '%Beton preparat C25/30, 24 mc%', 'stația este notificată după locația stației');
select t_ok(agg_get_request(:'req')->'caps' = '["material","transport","pompare"]' and (agg_get_request(:'req')->>'distance_km')::int < 5 and (agg_get_request(:'req')->>'travel_min')::int >= 5, 'stația vede ce poate acoperi și timpul estimat');
select as_user(:'po'); select t_ok(jsonb_array_length(agg_my_notifications()) = 1 and agg_get_request(:'req')->'caps' = '["pompare"]', 'firma de pompe este notificată și acoperă doar pomparea');
select as_user(:'as'); select t_ok(jsonb_array_length(agg_my_notifications()) = 0, 'stația de asfalt nu primește cereri de beton');
select t_ok(not (agg_get_request(:'req')->>'eligible')::boolean, 'stația de asfalt nu este eligibilă');
select as_user(:'st');
\set boffer '"material_unit_ron":480,"transport_basis":"mc","transport_rate_ron":40,"transport_units":24,"trips":3,"standby_ron":100,"standby_free_min":30,"standby_rate_ron":200,"vat_mode":"exclus","origin":"Stația Huedin"'
select format('{"request_id":"%s","delivery_date":"%s","valid_until":"%s",', :'req', current_date + 4, current_date + 2) as pre \gset
select t_err(format('select agg_submit_offer(%L)', :'pre' || :'boffer' || ',"covers":["material","transport"]}'), 'fezabilitatea trebuie confirmată', '22023');
select t_err(format('select agg_submit_offer(%L)', :'pre' || :'boffer' || ',"covers":["material","transport"],"feasible":true,"travel_min":45}'), 'peste limita stației: condiții tehnologice obligatorii', '22023');
select t_err(format('select agg_submit_offer(%L)', :'pre' || :'boffer' || ',"covers":["material","manopera"],"feasible":true}'), 'componentă pe care clientul nu a cerut-o', '22023');
select agg_submit_offer((:'pre' || :'boffer' || ',"covers":["material","transport"],"feasible":true,"travel_min":20}')::jsonb) as of1 \gset
select t_ok((agg_get_request(:'req')->'my_offer'->>'total_ron')::numeric = round((480*24 + 40*24 + 100) * 1.21, 2), 'total beton + transport + staționare + TVA');
select as_user(:'po');
select t_err(format('select agg_submit_offer(%L)', :'pre' || :'boffer' || ',"covers":["material"],"feasible":true}'), 'firma de pompe nu vinde beton', '42501');
select agg_submit_offer((:'pre' || '"covers":["pompare"],"pump_ron":1400,"vat_mode":"inclus"}')::jsonb) as of2 \gset

-- ---------- clientul combină doi furnizori ----------
select as_user(:'cl');
select agg_accept_offer(:'of1', 'transfer', (select (x->>'total_ron')::numeric from jsonb_array_elements(agg_get_request(:'req')->'offers') x where x->>'id' = :'of1'), true) as o1 \gset
select t_ok(agg_get_request(:'req')->>'status' = 'oferte_primite' and agg_get_request(:'req')->'open_needs' = '["pompare"]', 'după betonul acceptat, cererea rămâne deschisă pentru pompare');
select t_ok((select x->>'status' from jsonb_array_elements(agg_get_request(:'req')->'offers') x where x->>'id' = :'of2') = 'activa', 'oferta de pompare rămâne activă');
select agg_accept_offer(:'of2', 'transfer', 1400, true) as o2 \gset
select t_ok(agg_get_request(:'req')->>'status' = 'acceptata' and jsonb_array_length(agg_get_request(:'req')->'orders') = 2, 'două comenzi pe aceeași cerere; cererea se închide');
select t_ok(jsonb_array_length(agg_get_order(:'o1')->'deliveries') = 2 and jsonb_array_length(agg_get_order(:'o2')->'deliveries') = 0, 'programul cerut devine plan de livrare doar la material și transport');
select t_ok(jsonb_array_length(agg_my_requests()) >= 1, 'lista cererilor suportă mai multe comenzi');

-- ---------- livrări programate ----------
select t_err(format('select agg_save_deliveries(%L, %L)', :'o1', '[]'), 'clientul nu modifică planul', '42501');
select as_user(:'st'); select agg_order_action(:'o1', 'confirma')->>'ok' as _r \gset
select t_err(format('select agg_save_deliveries(%L, %L)', :'o1', jsonb_build_array(jsonb_build_object('date', current_date + 4, 'from', '10:00', 'to', '09:00'))), 'interval orar invers', '22023');
select agg_save_deliveries(:'o1', jsonb_build_array(jsonb_build_object('date', current_date + 4, 'from', '08:00', 'qty', 9, 'vehicle', 'CJ 01'), jsonb_build_object('date', current_date + 4, 'from', '09:00', 'qty', 9), jsonb_build_object('date', current_date + 5, 'from', '08:00', 'qty', 6)));
select t_ok(jsonb_array_length(agg_get_order(:'o1')->'deliveries') = 3 and agg_get_order(:'o1')->'deliveries'->0->>'vehicle' = 'CJ 01', 'planul are trei curse pe două zile');
select agg_get_order(:'o1')->'deliveries'->0->>'id' as d1, agg_get_order(:'o1')->'deliveries'->1->>'id' as d2, agg_get_order(:'o1')->'deliveries'->2->>'id' as d3 \gset
select t_err(format('select agg_delivery_action(%L, %L)', :'d1', 'livrat'), 'cursa nu se livrează înainte de plecare');
select agg_delivery_action(:'d1', 'pleaca');
select t_ok(agg_get_order(:'o1')->>'status' = 'in_transport', 'prima cursă plecată trece comanda în transport');
select agg_delivery_action(:'d1', 'livrat', 9); select agg_delivery_action(:'d2', 'pleaca'); select agg_delivery_action(:'d2', 'livrat', 9);
select t_ok(agg_get_order(:'o1')->>'qty_delivered' is null, 'cantitatea comenzii nu se recalculează la jumătatea livrării');
select agg_delivery_action(:'d3', 'pleaca'); select agg_delivery_action(:'d3', 'livrat', 5.5);
select t_ok((agg_get_order(:'o1')->>'qty_delivered')::numeric = 23.5 and (agg_get_order(:'o1')->>'total_final_ron')::numeric = round((480*23.5 + 40*23.5 + 100) * 1.21, 2), 'după ultima cursă: suma curselor, beton și transport pe mc recalculate, staționarea neschimbată');
select as_user(:'po'); select t_err(format('select agg_delivery_action(%L, %L)', :'d3', 'pleaca'), 'altă firmă nu atinge planul', '42501');

-- ---------- serviciu: pompare ----------
select agg_order_action(:'o2', 'confirma')->>'ok' as _r \gset
select t_err(format('select agg_order_action(%L, %L)', :'o2', 'incarcare'), 'pomparea nu are etapă de încărcare');
select agg_order_action(:'o2', 'incepe')->>'ok' as _r \gset
select as_user(:'cl'); select t_ok(agg_get_order(:'o2')->>'status' = 'in_executie' and agg_order_action(:'o2', 'livrat_client')->>'ok' = 'true', 'lucrarea se execută și clientul o confirmă');
select agg_order_action(:'o2', 'finalizeaza')->>'ok' as _r \gset
select agg_add_review(:'o2', 5, 'Pompare bună');

-- ---------- asfalt: calcul și execuție completă ----------
\set areq '{"client_kind":"pj","mode":"executie","category":"asfalt-la-cald","granulation":"BA 16","county":"CJ","locality":"Huedin","address":"Str. Gării 1","lat":46.871,"lng":23.031,"truck_access":"mare","contact_name":"Ion","phone":"0740111222"'
select t_err(format('select agg_create_request(%L)', :'areq' || ',"delivery_date":"' || current_date + 9 || '","specs":{"area_m2":500}}'), 'asfaltarea cere suprafața și grosimea', '22023');
select agg_create_request((:'areq' || ',"delivery_date":"' || current_date + 9 || '","specs":{"area_m2":500,"thickness_cm":5}}')::jsonb) as areq1 \gset
select t_ok((agg_get_request(:'areq1')->>'qty')::numeric = 58.8 and agg_get_request(:'areq1')->>'unit' = 't', '500 mp × 5 cm × 2,35 t/mc = 58,8 t');
select as_user(:'as');
select agg_submit_offer(jsonb_build_object('request_id', :'areq1', 'lump_ron', 60000, 'vat_mode','exclus','delivery_date',current_date+9,'valid_until',current_date+3,'feasible',true)) as of3 \gset
select t_ok((agg_get_request(:'areq1')->'my_offer'->>'total_ron')::numeric = 72600 and agg_get_request(:'areq1')->'my_offer'->>'recalc_mode' = 'fix' and agg_get_request(:'areq1')->'my_offer'->'covers' = '["material","transport","manopera","utilaje"]', 'execuție completă la preț unic, cu TVA');
select as_user(:'cl'); select agg_accept_offer(:'of3', 'termen', 72600, true) as o3 \gset
select t_ok(agg_get_order(:'o3')->>'flow' = 'lucrare', 'execuția completă urmează fluxul de lucrare');
select agg_order_action(:'o3', 'anuleaza', '{"reason":"Amânat"}')->>'ok' as _r \gset
select t_ok(agg_get_request(:'areq1')->>'status' = 'anulata', 'anularea singurei comenzi închide cererea');

-- ---------- agregatele funcționează ca înainte; utilaje ----------
select t_err(format('select agg_create_request(%L)', replace(:'areq', 'executie', 'utilaje') || ',"qty":2,"unit":"zile","delivery_date":"' || current_date + 3 || '"}'), 'închirierea se cere doar pentru utilaje', '22023');
select agg_create_request((replace(replace(:'areq', 'executie', 'utilaje'), '"asfalt-la-cald","granulation":"BA 16"', '"pompa-beton"') || ',"qty":4,"unit":"ore","specs":{"boom_m":36},"delivery_date":"' || current_date + 3 || '"}')::jsonb) as ureq \gset
select t_ok(agg_get_request(:'ureq')->'needs' = '["pompare"]', 'închirierea unei pompe este cerere de pompare');

-- ---------- administrare, documente, ștergere ----------
select t_ok(private.agg_can_read_file(:'st' || '/certificat.pdf'), 'certificările stației se pot deschide de utilizatorii autentificați');
select as_user(:'adm');
select agg_admin_set('granulatie', '{"category":"beton","label":"C40/50"}'); select agg_admin_set('categorie', '{"slug":"beton-rutier","name":"Beton rutier","section":"beton","density":2.4,"time_critical":true}');
select t_ok((select count(*) from jsonb_array_elements(agg_meta()->'granulations') g where g->>'label' = 'C40/50') = 1 and (select c->>'section' from jsonb_array_elements(agg_meta()->'categories') c where c->>'slug' = 'beton-rutier') = 'beton', 'clase de beton și categorii noi din administrare');
select agg_admin_set('verifica', jsonb_build_object('id', (select x->>'id' from jsonb_array_elements(agg_admin_list('firme','Pompe Test')) x), 'role', 'servicii', 'ok', true));
select t_ok((select (x->>'services_verified')::boolean from jsonb_array_elements(agg_admin_list('firme','Pompe Test')) x), 'rolul de servicii se verifică separat');
reset role; select as_user('');
select private.erase_account(:'st') is not null as _r \gset
select t_ok(not exists (select 1 from agg_plants where id = :'plant') and exists (select 1 from agg_file_trash where path = :'st' || '/certificat.pdf'), 'ștergerea contului șterge stațiile și documentele lor');
