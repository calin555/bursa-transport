\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Administratorii primesc clopoțel + email la firmă nouă și la cererea de activare.
reset role;
insert into auth.users(id, email) values
 ('a8000000-0000-0000-0000-000000000009','ns-admin@test.ro'), ('a8000000-0000-0000-0000-000000000001','ns-firma@test.ro');
update profiles set is_admin = true where id = 'a8000000-0000-0000-0000-000000000009';
update private.app_settings set value = '"resend"' where key = 'email_provider';

set role authenticated;
select as_user('a8000000-0000-0000-0000-000000000001');
select register_company('NS Transport Nou SRL','carrier','RO5801','Cluj','+40700580100','N') is not null as _r \gset
reset role;

select t_ok((select count(*) from notifications where user_id = 'a8000000-0000-0000-0000-000000000009'
             and kind = 'admin_new_company' and body like 'NS Transport Nou SRL%') = 1, 'adminul primește notificare la firmă nouă');
select t_ok((select count(*) from email_outbox where user_id = 'a8000000-0000-0000-0000-000000000009'
             and subject = 'Bursa Transport: Firmă nouă înregistrată' and status = 'queued') = 1, 'adminul primește email la firmă nouă');
select t_ok((select count(*) from notifications where user_id = 'a8000000-0000-0000-0000-000000000001' and kind like 'admin_%') = 0,
            'utilizatorii obișnuiți nu primesc notificările de admin');

update companies set commercial_status = 'pending', commercial_requested_at = now() where name = 'NS Transport Nou SRL';
select t_ok((select count(*) from notifications where user_id = 'a8000000-0000-0000-0000-000000000009'
             and kind = 'admin_activation_request') = 1, 'adminul primește notificare la cererea de activare');
-- o schimbare care nu e spre „pending” nu mai trimite nimic
update companies set commercial_status = 'approved' where name = 'NS Transport Nou SRL';
select t_ok((select count(*) from notifications where user_id = 'a8000000-0000-0000-0000-000000000009'
             and kind like 'admin_%' and body like 'NS Transport Nou SRL%') = 2, 'aprobarea nu generează notificare de admin');

-- adminul care a oprit emailurile primește doar clopoțelul
update profiles set email_notifications = false where id = 'a8000000-0000-0000-0000-000000000009';
insert into auth.users(id, email) values ('a8000000-0000-0000-0000-000000000002','ns-firma2@test.ro');
set role authenticated;
select as_user('a8000000-0000-0000-0000-000000000002');
select register_company('NS Doi SRL','shipper','RO5802','Cluj','+40700580200','D') is not null as _r \gset
reset role;
select t_ok((select count(*) from notifications where user_id = 'a8000000-0000-0000-0000-000000000009' and body like 'NS Doi SRL%') = 1
        and (select count(*) from email_outbox where user_id = 'a8000000-0000-0000-0000-000000000009' and body like 'NS Doi SRL%') = 0,
            'emailul oprit din cont e respectat');

-- firmele demo nu generează notificări
insert into companies(name, type, is_demo) values ('NS Demo SRL', 'carrier', true);
select t_ok((select count(*) from notifications where body like 'NS Demo SRL%') = 0, 'firmele demo nu generează notificări');

update profiles set email_notifications = true where id = 'a8000000-0000-0000-0000-000000000009';
update private.app_settings set value = 'null' where key = 'email_provider';
