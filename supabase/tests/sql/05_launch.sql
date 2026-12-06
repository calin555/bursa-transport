\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
reset role;
-- ---------- date de contact ascunse în textele libere ----------
select t_ok(private.mask_contacts('Sunați la 0722 123 456 sau +40 (722) 123-457') = 'Sunați la [contact ascuns] sau [contact ascuns]', 'telefoane RO ascunse (spații, paranteze, cratime)');
select t_ok(private.mask_contacts('Scrie pe ion.pop@firma.ro sau wa.me/40722123456') = 'Scrie pe [contact ascuns] sau [contact ascuns]', 'email și link WhatsApp ascunse');
select t_ok(private.mask_contacts('+49 171 1234567, 0049 30 12345678') = '[contact ascuns], [contact ascuns]', 'telefoane străine ascunse');
select t_ok(private.mask_contacts('Încărcare 06.12.2026-07.12.2026, 24 t, 33 paleți, 1.570 EUR, CUI 14399840, cod 400001') = 'Încărcare 06.12.2026-07.12.2026, 24 t, 33 paleți, 1.570 EUR, CUI 14399840, cod 400001', 'datele, prețurile, CUI-ul și codul poștal rămân neatinse');
select t_ok(private.mask_contacts(null) is null and private.mask_contacts('') = '', 'text gol neschimbat');
select id as dl from loads where is_demo limit 1 \gset
update loads set notes = 'Detalii la 0744.555.666, mulțumesc' where id = :'dl';
select t_ok((select notes from loads where id = :'dl') = 'Detalii la [contact ascuns], mulțumesc', 'observațiile anunțului: telefonul ascuns la salvare');
select id as dt from trucks where is_demo limit 1 \gset
update trucks set notes = 'liber, sunați 0755 111 222' where id = :'dt';
select t_ok((select notes from trucks where id = :'dt') = 'liber, sunați [contact ascuns]', 'observațiile camionului: telefonul ascuns');
insert into messages(load_id, company_id, author_id, body)
  select :'dl', c.id, p.id, 'Vă rog sunați-mă la 0733 999 888' from profiles p join companies c on c.id = p.company_id limit 1;
select t_ok((select body from messages where load_id = :'dl' order by created_at desc limit 1) = 'Vă rog sunați-mă la [contact ascuns]', 'întrebările publice pe cursă: telefonul ascuns');

-- ---------- favorite pe server ----------
insert into auth.users(id, email) values ('d0000000-0000-0000-0000-000000000001','f1@test.ro'), ('d0000000-0000-0000-0000-000000000002','f2@test.ro');
set role authenticated;
select as_user('d0000000-0000-0000-0000-000000000001');
insert into favorites(item_id) values ('fb-123'), ('7677e373-d689-5787-a6fc-cf13b1deced6');
select t_ok((select count(*) from favorites) = 2, 'favorite salvate pe server');
do $$ begin insert into favorites(item_id) values ('<script>'); raise exception 'SHOULD FAIL'; exception when check_violation then raise notice 'ok id de favorit invalid refuzat'; end $$;
do $$ begin insert into favorites(user_id, item_id) values ('d0000000-0000-0000-0000-000000000002', 'x1'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok nu poți adăuga favorite altcuiva'; end $$;
select as_user('d0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from favorites) = 0, 'favoritele altora sunt invizibile');
delete from favorites;
select as_user('d0000000-0000-0000-0000-000000000001');
select t_ok((select count(*) from favorites) = 2, 'nu poți șterge favoritele altora');
delete from favorites where item_id = 'fb-123';
select t_ok((select count(*) from favorites) = 1, 'ștergi propriile favorite');
set role anon; select as_user('');
do $$ begin perform count(*) from favorites; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu văd favorite'; end $$;

-- ---------- jurnal de erori din browser ----------
select log_client_error('TypeError: x is undefined', 'at App.jsx:1', 'https://site/#/x?token=secret', 'test-ua', 'abc123');
reset role;
select t_ok((select count(*) = 1 and bool_and(url = 'https://site/#/x') from private.client_errors), 'eroare salvată, fără parametrii din URL');
set role anon;
do $$ begin for i in 1..30 loop perform log_client_error('spam ' || i); end loop; end $$;
reset role;
select t_ok((select count(*) from private.client_errors) = 20, 'plafon per IP: maxim 20 de erori la 10 minute');
set role anon;
do $$ begin perform admin_client_errors(10); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu citesc jurnalul de erori'; end $$;
do $$ begin perform count(*) from private.client_errors; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok tabelul de erori nu e accesibil direct'; end $$;
set role authenticated; select as_user('d0000000-0000-0000-0000-000000000001');
do $$ begin perform admin_client_errors(10); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok utilizatorii obișnuiți nu citesc jurnalul'; end $$;
reset role;
update profiles set is_admin = true where id = 'd0000000-0000-0000-0000-000000000002';
set role authenticated; select as_user('d0000000-0000-0000-0000-000000000002');
select t_ok(jsonb_array_length(admin_client_errors(5)) = 5 and not (admin_client_errors(1)->0 ? 'ip_hash'), 'adminul vede erorile (fără IP)');
reset role;

-- ---------- contactul încărcărilor: nu pentru anonimi ----------
set role anon;
do $$ begin perform load_contact(gen_random_uuid()); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok load_contact nu mai e apelabil anonim'; end $$;
reset role;

-- ---------- înregistrări în masă ----------
insert into auth.users(id, email) select ('e0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'fp' || i || '@test.ro' from generate_series(1, 7) i;
insert into device_fingerprints(user_id, fp_hash) select ('e0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, repeat('b', 64) from generate_series(1, 5) i;
-- amprenta e grosieră (același model de telefon + limbă + fus orar) → NU blocăm; doar semnal „shared_device” pentru admin
insert into device_fingerprints(user_id, fp_hash) values ('e0000000-0000-0000-0000-000000000006', repeat('b', 64));
select t_ok((select count(*) from device_fingerprints where fp_hash = repeat('b', 64)) = 6, 'al 6-lea cont pe aceeași amprentă: permis (doar semnal pentru admin, fără blocare)');
insert into device_fingerprints(user_id, fp_hash) values ('e0000000-0000-0000-0000-000000000001', repeat('b', 64)) on conflict (user_id, fp_hash) do update set last_seen = now();
select t_ok(true, 'același utilizator pe același dispozitiv: permis');
select as_user('e0000000-0000-0000-0000-000000000007');
insert into companies(name, type) select 'Masa ' || i, 'carrier' from generate_series(1, 200 - (select count(*) from companies where not is_demo and created_at > now() - interval '1 hour')) i;
do $$ begin insert into companies(name, type) values ('Masa extra', 'carrier'); raise exception 'SHOULD FAIL';
  exception when sqlstate 'P0429' then raise notice 'ok plafon global: peste 200 de firme noi pe oră refuzat'; end $$;
select as_user('');
insert into companies(name, type, is_demo) values ('Demo extra', 'carrier', true);
select t_ok(true, 'firmele demo (cron) nu sunt afectate de plafon');
delete from companies where name like 'Masa %' or name = 'Demo extra';
