\set ON_ERROR_STOP 1
-- Agregate: fotografii opționale la vehicule / utilaje, operator și motorină incluse în tarif.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set tr 'a9960000-0000-0000-0000-000000000001'
insert into auth.users(id, email) values (:'tr','u-utilaje@test.ro');
update private.app_settings set value = 'false' where key = 'agg_anaf_required';
select t_cui('782301') as c1 \gset
set role authenticated; select as_user(:'tr');
select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('services',jsonb_build_array('utilaje'),'name','Utilaje Poze SRL','cui',:'c1','phone','0740000081','lat',46.87,'lng',23.03,'county','CJ','locality','Huedin'))->'provider'->>'id' as pid \gset
select agg_save_vehicle(jsonb_build_object('kind','excavator','label','Caterpillar 320','county','CJ','locality','Huedin','rate_ron',250,'rate_basis','ora',
  'operator_included',true,'fuel_included',true,'specs',jsonb_build_object('weight_t',21),'photos',jsonb_build_array(:'tr' || '/excavator-1.jpg', :'tr' || '/excavator-2.jpg'))) as vid \gset
select t_ok((select h->>'operator_included' = 'true' and h->>'fuel_included' = 'true' and jsonb_array_length(h->'photos') = 2 from jsonb_array_elements(agg_get_provider(:'pid')->'vehicles') h where h->>'id' = :'vid'), 'utilajul are operator, motorină și 2 fotografii, vizibile pe pagina firmei');
select t_err(format('select agg_save_vehicle(%L)', jsonb_build_object('id',:'vid','kind','excavator','county','CJ','locality','Huedin','photos',jsonb_build_array('a9969999-0000-0000-0000-000000000000/strain.jpg'))), 'fotografiile altui utilizator sunt refuzate', '42501');
select t_err(format('select agg_save_vehicle(%L)', jsonb_build_object('id',:'vid','kind','excavator','county','CJ','locality','Huedin','photos',(select jsonb_agg(:'tr' || '/poza-' || g || '.jpg') from generate_series(1, 7) g))), 'cel mult 6 fotografii', '22023');
-- comutarea disponibilității (fără photos în cerere) păstrează fotografiile și bifele
select agg_save_vehicle(jsonb_build_object('id',:'vid','kind','excavator','county','CJ','locality','Huedin','available',false)) is not null as _r \gset
select t_ok((select jsonb_array_length(h->'photos') = 2 and h->>'operator_included' = 'true' from jsonb_array_elements(agg_get_provider(:'pid')->'vehicles') h where h->>'id' = :'vid'), 'salvarea fără fotografii nu le șterge');
select agg_save_vehicle(jsonb_build_object('id',:'vid','kind','excavator','county','CJ','locality','Huedin','fuel_included',false,'photos',jsonb_build_array(:'tr' || '/excavator-1.jpg'))) is not null as _r \gset
reset role;
select t_ok(exists (select 1 from agg_file_trash where path = :'tr' || '/excavator-2.jpg' and bucket = 'agg-public'), 'fotografia scoasă ajunge în coșul de fișiere');
select t_ok((select fuel_included = false and operator_included from agg_vehicles where id = :'vid'), 'motorina se poate debifa');
set role authenticated; select as_user(:'tr');
select agg_delete_item('vehicul', :'vid');
reset role;
select t_ok(exists (select 1 from agg_file_trash where path = :'tr' || '/excavator-1.jpg'), 'la ștergerea utilajului, fotografiile merg la coș');
select t_ok(not exists (select 1 from information_schema.role_table_grants where table_name = 'agg_vehicles' and grantee in ('anon','authenticated')), 'tabela vehiculelor rămâne închisă accesului direct');
