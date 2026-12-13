\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;

-- Notificare admin la firmă nouă
insert into auth.users(id, email) values
 ('f1000000-0000-0000-0000-000000000001','admin-nn@test.ro'),
 ('f1000000-0000-0000-0000-000000000002','client-nn@test.ro'),
 ('f1000000-0000-0000-0000-000000000003','client-nn2@test.ro');
update profiles set is_admin = true where id = 'f1000000-0000-0000-0000-000000000001';

set role authenticated;
select as_user('f1000000-0000-0000-0000-000000000002');
select register_company('Client Nou SRL','carrier','RO8101','Cluj','+40700810101','Client Nou') is not null as _r \gset
reset role;
select t_ok((select count(*) from notifications where kind = 'admin_new_company' and user_id = 'f1000000-0000-0000-0000-000000000001') = 1, 'adminul primește notificarea în aplicație la firmă nouă');
select t_ok((select count(*) from email_outbox where to_email = 'admin-nn@test.ro' and subject like 'CargoBursa: Client nou: Client Nou SRL%') = 1, 'adminul primește emailul în coada email_outbox');
select t_ok((select body from email_outbox where to_email = 'admin-nn@test.ro' order by id desc limit 1) like '%client-nn@test.ro%', 'emailul conține emailul contului nou');
select t_ok((select count(*) from email_outbox where to_email = 'client-nn@test.ro') = 0, 'firma nouă nu primește nimic');
select t_ok((select count(*) from notifications where kind = 'admin_new_company' and user_id = 'f1000000-0000-0000-0000-000000000002') = 0, 'firma nouă nu primește notificare de admin');
-- idempotent: reapelarea nu dublează
select t_ok(private.notify_admins_new_company((select company_id from profiles where id = 'f1000000-0000-0000-0000-000000000002'), 'f1000000-0000-0000-0000-000000000002') = 0, 'a doua apelare nu dublează');
-- firmele de test/demo nu notifică
select t_ok(private.notify_admins_new_company((select id from companies where is_demo limit 1), null) = 0, 'firma demo nu notifică');
