\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
reset role;

-- Utilizatori izolați pentru acest fișier (nu se suprapun cu 01–06)
insert into auth.users(id, email) values
  ('e1000000-0000-0000-0000-000000000001', 'test-exp@example.com'),
  ('e1000000-0000-0000-0000-000000000002', 'test-tr@example.com'),
  ('e1000000-0000-0000-0000-000000000003', 'real-user@example.com'),
  ('e1000000-0000-0000-0000-000000000009', 'test-admin@example.com');
update profiles set is_admin = true where id = 'e1000000-0000-0000-0000-000000000009';

insert into companies(id, name, type, cui, city, country, vat_country, phone, contact_name, commercial_status, is_test)
values
  ('e2000000-0000-0000-0000-000000000001', 'TEST SQL Expeditor SRL', 'shipper', '900000001', 'Huedin', 'RO', 'RO', '+40 700 019 001', 'Test Exp', 'approved', true),
  ('e2000000-0000-0000-0000-000000000002', 'TEST SQL Transport SRL', 'carrier', '900000002', 'Huedin', 'RO', 'RO', '+40 700 019 002', 'Test Tr', 'approved', true),
  ('e2000000-0000-0000-0000-000000000003', 'Firma Reală Test SQL SRL', 'shipper', '900000003', 'Cluj-Napoca', 'RO', 'RO', '+40 700 019 003', 'Real User', 'approved', false);
update profiles set company_id = 'e2000000-0000-0000-0000-000000000001', email_verified_at = now(), has_password = true, terms_accepted_at = now() where id = 'e1000000-0000-0000-0000-000000000001';
update profiles set company_id = 'e2000000-0000-0000-0000-000000000002', email_verified_at = now(), has_password = true, terms_accepted_at = now() where id = 'e1000000-0000-0000-0000-000000000002';
update profiles set company_id = 'e2000000-0000-0000-0000-000000000003', email_verified_at = now(), has_password = true, terms_accepted_at = now() where id = 'e1000000-0000-0000-0000-000000000003';

insert into loads(id, shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline)
values
  ('e3000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', 'Huedin', 'RO', 'Budapesta', 'HU', 'prelata', 400, 500, 'licitatie', now() + interval '1 day'),
  ('e3000000-0000-0000-0000-000000000003', 'e2000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-000000000003', 'Cluj-Napoca', 'RO', 'Viena', 'AT', 'prelata', 700, 900, 'licitatie', now() + interval '1 day');
insert into trucks(id, carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, vehicle_type, capacity_t)
values ('e4000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000002', 'Huedin', 'RO', 'Budapesta', 'HU', 'prelata', 24);
insert into ratings(id, company_id, by_company_id, stars) values ('e5000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002', 5)
  on conflict do nothing;

-- rating-ul de mai sus poate eșua dacă id nu e generat / PK e altfel; fără id explicit dacă e nevoie
-- (tabelul are id uuid default gen_random_uuid(); am pus id ca să fie repetabil)

-- ---------- anonim: nu vede firmele/anunțurile de test, vede restul ----------
set role anon; select as_user('');
select t_ok((select count(*) from companies where id = 'e2000000-0000-0000-0000-000000000001') = 0, 'anonimul nu vede firma de test');
select t_ok((select count(*) from companies where id = 'e2000000-0000-0000-0000-000000000003') = 1, 'anonimul vede firma reală');
select t_ok((select count(*) from companies_public where id = 'e2000000-0000-0000-0000-000000000001') = 0, 'companies_public: anonimul nu vede firma de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000001') = 0, 'anonimul nu vede încărcarea de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000003') = 1, 'anonimul vede încărcarea firmei reale');
select t_ok((select count(*) from trucks where id = 'e4000000-0000-0000-0000-000000000002') = 0, 'anonimul nu vede camionul de test');
select t_ok((select count(*) from ratings where company_id = 'e2000000-0000-0000-0000-000000000001') = 0, 'anonimul nu vede evaluările firmei de test');
select t_ok((select count(*) from companies_public where is_demo) > 0, 'anonimul continuă să vadă firmele demonstrative');
select t_ok((select count(*) from companies_public where is_test) = 0, 'statistici publice: zero firme de test pentru anonim');

-- ---------- utilizator real: același filtru ----------
set role authenticated; select as_user('e1000000-0000-0000-0000-000000000003');
select t_ok((select count(*) from companies where is_test) = 0, 'utilizatorul real nu vede firmele de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000001') = 0, 'utilizatorul real nu vede încărcarea de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000003') = 1, 'utilizatorul real își vede încărcarea');
select t_ok((select count(*) from trucks where id = 'e4000000-0000-0000-0000-000000000002') = 0, 'utilizatorul real nu vede camionul de test');
select t_ok((select count(*) from companies_public where is_test) = 0, 'companies_public: utilizatorul real nu numără firmele de test');
do $$ begin update companies set is_test = true where id = private.my_company_id(); raise exception 'SHOULD FAIL';
  exception when insufficient_privilege or raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok utilizatorul nu poate seta is_test'; end $$;

-- ---------- alt cont de test: vede anunțurile de test și pe cele reale ----------
select as_user('e1000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from companies where id in ('e2000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000002')) = 2, 'contul de test vede celelalte firme de test');
select t_ok((select count(*) from companies where id = 'e2000000-0000-0000-0000-000000000003') = 1, 'contul de test vede și firma reală');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000001') = 1, 'contul de test vede încărcarea celuilalt cont de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000003') = 1, 'contul de test vede încărcarea reală');
select t_ok((select is_test from companies_public where id = 'e2000000-0000-0000-0000-000000000001'), 'companies_public expune is_test către conturile de test');

-- ---------- admin: vede tot ----------
select as_user('e1000000-0000-0000-0000-000000000009');
select t_ok((select count(*) from companies where id = 'e2000000-0000-0000-0000-000000000001') = 1, 'administratorul vede firma de test');
select t_ok((select count(*) from loads where id = 'e3000000-0000-0000-0000-000000000001') = 1, 'administratorul vede încărcarea de test');
select admin_set_is_test('e2000000-0000-0000-0000-000000000003', true);
select t_ok((select is_test from companies where id = 'e2000000-0000-0000-0000-000000000003'), 'admin_set_is_test marchează firma');
select admin_set_is_test('e2000000-0000-0000-0000-000000000003', false);
select t_ok((select not is_test from companies where id = 'e2000000-0000-0000-0000-000000000003'), 'admin_set_is_test poate demarca firma');

-- non-admin nu poate apela RPC-ul
select as_user('e1000000-0000-0000-0000-000000000003');
do $$ begin perform admin_set_is_test('e2000000-0000-0000-0000-000000000003', true); raise exception 'SHOULD FAIL';
  exception when insufficient_privilege or raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok non-admin nu poate apela admin_set_is_test'; end $$;

reset role;
