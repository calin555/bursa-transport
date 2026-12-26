\set ON_ERROR_STOP 1
-- Agregate: verificarea ANAF obligatorie (cache scris doar de service_role), statusuri, blocarea ofertelor, reprezentant, acces la firmă, reverificare.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set ow 'a9940000-0000-0000-0000-000000000001'
\set ot 'a9940000-0000-0000-0000-000000000002'
\set cl 'a9940000-0000-0000-0000-000000000003'
\set in 'a9940000-0000-0000-0000-000000000004'
\set adm 'a9940000-0000-0000-0000-000000000009'
insert into auth.users(id, email) values (:'ow','n-titular@test.ro'),(:'ot','n-altul@test.ro'),(:'cl','n-client@test.ro'),(:'in','n-inactiv@test.ro'),(:'adm','n-admin@test.ro');
update profiles set is_admin = true where id = :'adm';
update private.app_settings set value = 'true' where key = 'agg_anaf_required';
update agg_config set require_verified = false, commission_mode = 'procent', commission_pct = 0;
select t_cui('780301') as ca, t_cui('780302') as cb, t_cui('780303') as cn, t_cui('780304') as cx, t_cui('780305') as cu \gset

-- răspunsuri ANAF (forma reală v9): activă neplătitoare de TVA, inactivă fiscal, radiată doar prin stare_inregistrare
select format('{"source":"test","results":[
  {"cui":"%s","http":200,"item":{"date_generale":{"cui":%s,"denumire":"BALASTIERA OFICIALĂ S.R.L.","adresa":"JUD. CLUJ, MUN. CLUJ-NAPOCA, STR. TEST NR.1","nrRegCom":"J12/1/2020","cod_CAEN":"0812","stare_inregistrare":"INREGISTRAT din data 01.01.2020","forma_juridica":"SOCIETATE COMERCIALĂ CU RĂSPUNDERE LIMITATĂ","statusRO_e_Factura":true},"inregistrare_scop_Tva":{"scpTVA":false},"stare_inactiv":{"statusInactivi":false,"dataRadiere":""},"adresa_sediu_social":{"sdenumire_Judet":"CLUJ","scod_JudetAuto":"CJ","sdenumire_Localitate":"Mun. Cluj-Napoca"}}},
  {"cui":"%s","http":200,"item":{"date_generale":{"cui":%s,"denumire":"INACTIVA SRL","stare_inregistrare":"INREGISTRAT din data 01.01.2015"},"inregistrare_scop_Tva":{"scpTVA":false},"stare_inactiv":{"statusInactivi":true,"dataInactivare":"2024-05-01","dataRadiere":""}}},
  {"cui":"%s","http":200,"not_found":true},
  {"cui":"%s","http":200,"item":{"date_generale":{"cui":%s,"denumire":"RADIATA SRL","stare_inregistrare":"RADIERE din data 02.12.2013"},"inregistrare_scop_Tva":{"scpTVA":false},"stare_inactiv":{"statusInactivi":false,"dataRadiere":""}}}]}',
  :'ca', :'ca', :'cb', :'cb', :'cn', :'cx', :'cx') as payload \gset

-- doar service_role poate scrie rezultate ANAF
set role authenticated; select as_user(:'ow');
select t_err(format('select anaf_record(%L::jsonb)', :'payload'), 'utilizatorii nu pot înregistra rezultate ANAF', '42501');
select t_err($$select anaf_begin(auth.uid(), '14399840')$$, 'utilizatorii nu pot apela anaf_begin', '42501');
reset role; set role service_role;
select anaf_record(:'payload'::jsonb) is not null as _r \gset
select t_ok((anaf_begin(:'ow', '14399841')->>'status') = 'invalid', 'CUI cu cifra de control greșită: respins înainte de ANAF');
select t_ok((anaf_begin(:'ow', 'RO' || :'ca')->'result'->>'state') = 'verificata' and (anaf_begin(:'ow', :'ca')->>'cached')::boolean, 'cache de o oră; prefixul RO e acceptat');
reset role;
select t_ok((select data->>'state' = 'inactiva' and data->>'fiscal_status' like 'Inactivă fiscal din 2024-05-01' from private.anaf_cache where cui = :'cb'), 'firma inactivă fiscal e recunoscută');
select t_ok((select data->>'state' from private.anaf_cache where cui = :'cx') = 'radiata', 'radierea din stare_inregistrare e recunoscută (dataRadiere goală)');
select t_ok((select (data->>'vat_payer')::boolean = false and data->>'caen' = '0812' and data->>'county_code' = 'CJ' from private.anaf_cache where cui = :'ca'), 'datele oficiale: CAEN, județ, statut TVA');
select t_ok((select count(*) from private.anaf_audit where source = 'test') = 4, 'fiecare interogare intră în jurnalul de audit');
-- limită: 10 verificări / 10 minute / utilizator
insert into private.anaf_audit(cui, source, status, user_id) select :'ca', 'lookup', 'found', :'ot' from generate_series(1, 10);
set role service_role;
select t_ok((anaf_begin(:'ot', :'ca')->>'status') = 'rate_limited', 'limita pe utilizator se aplică');
reset role;

set role authenticated;
-- înscriere: CUI negăsit → blocat; radiat → blocat; inactiv → permis, dar fără drept de ofertare
select as_user(:'ot'); select agg_save_member('{"terms":true}') is not null as _r \gset
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('is_transporter',true,'name','X','cui',:'cn','phone','0740000041','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')), 'CUI negăsit la ANAF: înscriere blocată', '22023');
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('is_transporter',true,'name','X','cui',:'cx','phone','0740000041','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')), 'firmă radiată: înscriere blocată', '22023');

-- titular: denumirea și nr. de registru vin din ANAF, nu din formular
select as_user(:'ow'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'name','Nume Inventat SRL','reg_com','J99/9/9999','cui',:'ca','phone','0740000042','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select agg_me()->'provider'->>'id' as pid \gset
select t_ok((agg_me()->'provider'->>'name') = 'BALASTIERA OFICIALĂ S.R.L.' and (agg_me()->'provider'->>'reg_com') = 'J12/1/2020' and (agg_me()->'provider'->>'anaf_status') = 'verificata', 'datele ANAF înlocuiesc ce trimite clientul (needitabile)');
select t_ok((agg_get_provider(:'pid')->>'anaf') = 'verificata', 'insigna ANAF e în cardul public al firmei');
select agg_save_product('{"category":"nisip","price_ron":40}') is not null as _r \gset

-- client cu cerere; ofertarea cere reprezentant aprobat
select as_user(:'cl'); select agg_save_member('{"terms":true,"is_client_pf":true}') is not null as _r \gset
select agg_create_request(jsonb_build_object('client_kind','pf','mode','material','category','nisip','qty',20,'unit','t','county','CJ','locality','Cluj-Napoca','address','Str. X 1','lat',46.78,'lng',23.60,'truck_access','mare','contact_name','Ion','phone','0740000043','delivery_date', current_date + 5)) as rid \gset
select as_user(:'ow');
select t_err(format('select agg_submit_offer(%L)', jsonb_build_object('request_id',:'rid','material_unit_ron',45,'price_unit','t','vat_mode','exclus','valid_until',current_date + 3,'delivery_date',current_date + 5,'origin','Balastiera proprie')), 'fără reprezentant aprobat: oferta e blocată', '42501');
-- documente de reprezentare → admin aprobă
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'cui',:'ca','phone','0740000042','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca','rep_role','administrator','rep_docs',jsonb_build_array(:'ow' || '/imputernicire.pdf'))) is not null as _r \gset
select t_ok((agg_me()->'provider'->>'rep_status') = 'in_asteptare', 'documentele de reprezentare trec în așteptare');
select t_err(format('select agg_admin_rep(%L, true)', :'pid'), 'doar adminul aprobă reprezentantul', '42501');
select as_user(:'adm'); select agg_admin_rep(:'pid', true, 'Act constitutiv verificat');
select t_ok((select x->>'rep_status' from jsonb_array_elements(agg_admin_list('firme', 'BALASTIERA OFICIAL')) x limit 1) = 'verificat', 'adminul vede reprezentantul aprobat');
select as_user(:'ow');
select agg_submit_offer(jsonb_build_object('request_id',:'rid','material_unit_ron',45,'price_unit','t','vat_mode','exclus','valid_until',current_date + 3,'delivery_date',current_date + 5,'origin','Balastiera proprie')) as oid \gset
select t_ok(:'oid' is not null, 'firmă verificată ANAF + reprezentant aprobat: oferta trece');
-- documentele de reprezentare nu sunt publice
select as_user(:'cl'); select t_ok(not private.agg_can_read_file(:'ow' || '/imputernicire.pdf'), 'documentele de reprezentare nu se văd de alți utilizatori');

-- a doua persoană a aceleiași firme: cerere de acces, nu firmă duplicată
select as_user(:'ot');
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'name','Dublura','cui',:'ca','phone','0740000041','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')), 'același CUI: nu se creează firmă duplicată', '23505');
select agg_request_access(jsonb_build_object('cui', :'ca', 'role', 'angajat', 'docs', jsonb_build_array(:'ot' || '/delegatie.pdf'))) is not null as _r \gset
select t_err(format('select agg_submit_offer(%L)', jsonb_build_object('request_id',:'rid')), 'cererea neaprobată nu dă acces la firmă', '42501');
reset role; select id as acc from agg_provider_users where user_id = :'ot' \gset
set role authenticated; select as_user(:'adm'); select agg_admin_access(:'acc', true, 'Delegație verificată') is null as _r \gset
select as_user(:'ot');
select t_ok((agg_me()->'provider'->>'id') = :'pid' and (agg_me()->>'provider_role') = 'autorizat', 'utilizatorul autorizat lucrează în contul aceleiași firme');

-- reverificare: firma devine inactivă → ofertele noi blocate, admin + firmă notificați, comenzile rămân
reset role; set role service_role;
select anaf_record(format('{"source":"reverify","results":[{"cui":"%s","http":200,"item":{"date_generale":{"cui":%s,"denumire":"BALASTIERA OFICIALĂ S.R.L.","stare_inregistrare":"INREGISTRAT din data 01.01.2020"},"inregistrare_scop_Tva":{"scpTVA":false},"stare_inactiv":{"statusInactivi":true,"dataInactivare":"2026-12-20","dataRadiere":""}}}]}', :'ca', :'ca')::jsonb) is not null as _r \gset
reset role;
select t_ok((select anaf_status from agg_providers where id = :'pid') = 'inactiva', 'reverificarea marchează firma inactivă fiscal');
select t_ok(exists (select 1 from agg_notifications where user_id = :'adm' and title like 'Firmă devenită inactivă fiscal%') and exists (select 1 from agg_notifications where user_id = :'ow' and title like 'Firma ta apare inactivă%'), 'adminul și reprezentantul sunt notificați');
select t_ok(exists (select 1 from agg_offers where id = :'oid'), 'istoricul (oferta existentă) rămâne');
set role authenticated; select as_user(:'cl');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','material','category','nisip','qty',10,'unit','t','county','CJ','locality','Cluj-Napoca','address','Str. X 2','lat',46.78,'lng',23.60,'truck_access','mare','contact_name','Ion','phone','0740000043','delivery_date', current_date + 6)) as rid2 \gset
select as_user(:'ow');
select t_err(format('select agg_submit_offer(%L)', jsonb_build_object('request_id',:'rid2','material_unit_ron',45,'price_unit','t','vat_mode','exclus','valid_until',current_date + 3,'delivery_date',current_date + 6,'origin','Balastiera proprie')), 'firmă inactivă fiscal: ofertele noi sunt blocate', '42501');

-- ANAF indisponibil: ciornă în așteptare (nu blocăm salvarea), reîncercare programată
reset role; set role service_role;
select anaf_record(format('{"source":"lookup","results":[{"cui":"%s","http":503,"error":"ANAF a răspuns 503"}]}', :'cu')::jsonb) is not null as _r \gset
reset role;
select t_ok((select status = 'unavailable' and attempts = 1 and next_check_at > now() from private.anaf_cache where cui = :'cu'), 'indisponibil: reîncercare programată, fără date inventate');
set role authenticated; select as_user(:'in'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','Transport Declarat SRL','cui',:'cu','phone','0740000044','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok((agg_me()->'provider'->>'anaf_status') = 'in_asteptare', 'ANAF indisponibil: firma salvată ca ciornă, „verificare în așteptare”');
-- schimbarea CUI-ului anulează verificarea anterioară
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','X','cui',:'cb','phone','0740000044','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select t_ok((agg_me()->'provider'->>'anaf_status') = 'inactiva' and (agg_me()->'provider'->>'name') = 'INACTIVA SRL', 'CUI schimbat: statutul se recalculează pentru noul CUI');
reset role; set role service_role;
select t_ok(cardinality(anaf_due(10)) >= 1 and cardinality(anaf_due(10)) = 0, 'lotul de reverificare are CUI-uri scadente și e limitat la unul pe 50 de secunde');
-- administratorul are toate funcțiile: poate oferta fără verificările blocante
reset role; select t_cui('780306') as ca2 \gset
set role authenticated; select as_user(:'adm'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_supplier',true,'supplier_kinds',jsonb_build_array('balastiera'),'name','Admin Test SRL','cui',:'ca2','phone','0740000049','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca')) is not null as _r \gset
select agg_save_product('{"category":"nisip","price_ron":40}') is not null as _r \gset
select t_ok(agg_submit_offer(jsonb_build_object('request_id',:'rid2','material_unit_ron',44,'price_unit','t','vat_mode','exclus','delivery_date',current_date + 6,'valid_until',current_date + 3,'origin','Test admin')) is not null, 'administratorul poate oferta fără ANAF / reprezentant verificat');
reset role;
update private.app_settings set value = 'false' where key = 'agg_anaf_required';
