\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Adminii primesc notificare + email când o firmă: trimite spre aprobare, încarcă un document, își confirmă emailul
reset role;
insert into auth.users(id, email) values
 ('a8100000-0000-0000-0000-000000000001','na-admin@test.ro'),
 ('a8100000-0000-0000-0000-000000000002','na-client@test.ro'),
 ('a8100000-0000-0000-0000-000000000003','na-test@test.ro');
update profiles set is_admin = true where id = 'a8100000-0000-0000-0000-000000000001';
set role authenticated;
select as_user('a8100000-0000-0000-0000-000000000002'); select register_company('NA Client SRL','carrier','RO8811','Cluj','+40700881100','Nina Client') is not null as _r \gset
select private.my_company_id() as cl \gset
select as_user('a8100000-0000-0000-0000-000000000003'); select register_company('NA Test SRL','carrier','RO8812','Cluj','+40700881200','Tudor Test') is not null as _r \gset
select private.my_company_id() as tst \gset
reset role;
update companies set is_test = true where id = :'tst';

-- 1) cererea de aprobare
set role authenticated; select as_user('a8100000-0000-0000-0000-000000000002');
select request_commercial_activation() as st \gset
reset role;
select t_ok((select count(*) from notifications where kind = 'admin_activation_request' and user_id = 'a8100000-0000-0000-0000-000000000001' and company_id = :'cl') = 1, 'adminul primește notificarea de cerere de aprobare');
select t_ok((select count(*) from email_outbox where to_email = 'na-admin@test.ro' and subject = 'CargoBursa: Cerere de aprobare: NA Client SRL') = 1, 'adminul primește email la cererea de aprobare');
select t_ok((select body from email_outbox where to_email = 'na-admin@test.ro' and subject like '%Cerere de aprobare%' order by id desc limit 1) like '%na-client@test.ro%', 'emailul conține emailul contului și datele firmei');
select t_ok((select count(*) from email_outbox where to_email = 'na-client@test.ro' and subject like '%Cerere de aprobare%') = 0, 'clientul nu primește emailul de admin');

-- retrimiterea anunță din nou (o dată la 30 de minute)
set role authenticated; select as_user('a8100000-0000-0000-0000-000000000002');
select request_commercial_activation() as st_b \gset
select request_commercial_activation() as st_c \gset
reset role;
select t_ok((select count(*) from email_outbox where to_email = 'na-admin@test.ro' and subject like 'CargoBursa: Cerere de aprobare (retrimisă): NA Client SRL') = 1, 'retrimiterea trimite un singur email nou în 30 de minute');

-- 2) document încărcat (buletin)
insert into company_documents(company_id, kind, storage_path, file_name, mime, size_bytes, uploaded_by)
values (:'cl', 'representative_id', :'cl' || '/buletin-test.pdf', 'buletin.pdf', 'application/pdf', 1000, 'a8100000-0000-0000-0000-000000000002');
select t_ok((select count(*) from notifications where kind = 'admin_document_uploaded' and user_id = 'a8100000-0000-0000-0000-000000000001') = 1, 'adminul primește notificarea de document nou');
select t_ok((select count(*) from email_outbox where to_email = 'na-admin@test.ro' and subject like 'CargoBursa: Document nou de verificat: act de identitate%') = 1, 'adminul primește email pentru buletin');

-- 3) email confirmat
update profiles set email_verified_at = now() where id = 'a8100000-0000-0000-0000-000000000002';
update profiles set email_verified_at = now() where id = 'a8100000-0000-0000-0000-000000000002';
select t_ok((select count(*) from email_outbox where to_email = 'na-admin@test.ro' and subject = 'CargoBursa: Email confirmat') = 1, 'adminul primește un singur email la confirmarea emailului');

-- firmele de test nu notifică
set role authenticated; select as_user('a8100000-0000-0000-0000-000000000003');
select request_commercial_activation() as st2 \gset
reset role;
insert into company_documents(company_id, kind, storage_path, file_name, mime, size_bytes, uploaded_by)
values (:'tst', 'representative_id', :'tst' || '/b.pdf', 'b.pdf', 'application/pdf', 1000, 'a8100000-0000-0000-0000-000000000003');
update profiles set email_verified_at = now() where id = 'a8100000-0000-0000-0000-000000000003';
select t_ok((select count(*) from notifications where company_id = :'tst' and kind in ('admin_activation_request','admin_auto_approved','admin_document_uploaded','admin_email_verified')) = 0, 'firma de test nu generează notificări de admin');
