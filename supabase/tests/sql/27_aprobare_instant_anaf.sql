\set ON_ERROR_STOP 1
-- Aprobare instantanee cu CUI verificat la ANAF (setarea auto_approve_mode = 'anaf'); implicit rămâne 'full'.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
select t_ok((select value #>> '{}' from private.app_settings where key = 'auto_approve_mode') = 'full', 'implicit: aprobare doar cu toate verificările');
insert into auth.users(id, email) values ('c2700000-0000-0000-0000-000000000001','ai1@test.ro'), ('c2700000-0000-0000-0000-000000000002','ai2@test.ro'), ('c2700000-0000-0000-0000-000000000003','ai3@test.ro');
set role authenticated;
select as_user('c2700000-0000-0000-0000-000000000001');
select t_ok((register_company_quick('carrier','RO','55270010','Instant Unu SRL','Ion','Pop','+40 722 100 001','2026-12-05'))->>'status' = 'created', 'firma 1 înregistrată');
select private.my_company_id() as f1 \gset
reset role;
insert into company_verifications(company_id, kind, status, method, source, checked_at, summary) values (:'f1', 'cui_anaf', 'verified', 'automatic', 'test', now(), '{"official_name":"INSTANT UNU SRL"}');
set role authenticated;
select as_user('c2700000-0000-0000-0000-000000000001');
select t_ok(request_commercial_activation() = 'pending', 'modul „full”: doar ANAF verificat → rămâne în așteptare');
reset role;
update private.app_settings set value = '"anaf"' where key = 'auto_approve_mode';
set role authenticated;
select as_user('c2700000-0000-0000-0000-000000000001');
select t_ok(request_commercial_activation() = 'approved', 'modul „anaf”: retrimiterea aprobă instant');
reset role;
select t_ok((select commercial_note like 'Aprobat instant%' and commercial_decided_by is null from companies where id = :'f1'), 'nota spune că documentele urmează să fie verificate');
select t_ok(exists (select 1 from notifications n join profiles p on p.id = n.user_id where p.is_admin and n.kind = 'admin_auto_approved' and n.body like 'Aprobat instant%') or not exists (select 1 from profiles where is_admin), 'adminii sunt anunțați cu motivul real');
set role authenticated;
-- fără ANAF verificat: nu se aprobă
select as_user('c2700000-0000-0000-0000-000000000002');
select t_ok((register_company_quick('shipper','RO','55270028','Instant Doi SRL','Ana','Pop','+40 722 100 002','2026-12-05'))->>'status' = 'created', 'firma 2 înregistrată');
select t_ok(request_commercial_activation() = 'pending', 'fără CUI verificat la ANAF: rămâne în așteptare');
select private.my_company_id() as f2 \gset
reset role;
insert into company_verifications(company_id, kind, status, method, source, checked_at, summary) values (:'f2', 'cui_anaf', 'verified', 'automatic', 'test', now(), '{"official_name":"INSTANT DOI SRL"}');
select t_ok((select commercial_status = 'approved' from companies where id = :'f2'), 'când sosește confirmarea ANAF, se aprobă imediat');
-- firmă blocată: nu se aprobă
set role authenticated;
select as_user('c2700000-0000-0000-0000-000000000003');
select t_ok((register_company_quick('shipper','RO','55270036','Instant Trei SRL','Dan','Pop','+40 722 100 003','2026-12-05'))->>'status' = 'created', 'firma 3 înregistrată');
select private.my_company_id() as f3 \gset
reset role;
update companies set blocked = true where id = :'f3';
insert into company_verifications(company_id, kind, status, method, source, checked_at, summary) values (:'f3', 'cui_anaf', 'verified', 'automatic', 'test', now(), '{"official_name":"INSTANT TREI SRL"}');
update companies set commercial_status = 'pending' where id = :'f3';
select t_ok(not private.try_auto_approve(:'f3') and (select commercial_status = 'pending' from companies where id = :'f3'), 'firma blocată nu se aprobă instant');
update private.app_settings set value = '"full"' where key = 'auto_approve_mode';
