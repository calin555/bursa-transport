\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Flux complet + RLS de bază: înregistrare firme, oferte, contraofertă, atribuire, livrare, rating, contacte ascunse
insert into auth.users(id, email) values
 ('11111111-1111-1111-1111-111111111111','shipper@test.ro'),
 ('22222222-2222-2222-2222-222222222222','carrier-a@test.ro'),
 ('33333333-3333-3333-3333-333333333333','carrier-b@test.ro');
select t_ok((select count(*) from profiles where id::text like '1111%' or id::text like '2222%' or id::text like '3333%') = 3, 'profil creat automat la înregistrare');
set role authenticated;
select as_user('11111111-1111-1111-1111-111111111111');
select (register_company('Expeditor Test SRL','shipper','RO1001','Cluj','+40700100100','Ion')).id is not null as reg \gset
reset role; update companies set commercial_status = 'approved' where not is_demo; set role authenticated;  -- activare comercială (etapa 2) pentru firmele de test
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline, book_now_eur, phone, contact_name)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Munchen','DE','prelata',20,1100,'licitatie_fix', now() + interval '1 day', 1400, '+40 711 111 111', 'Ion Test');
select id as lid from loads_public where created_by = auth.uid() \gset
select as_user('22222222-2222-2222-2222-222222222222');
select (register_company('Trans A SRL','carrier','RO2002','Sibiu','+40700200200','Ana')).id is not null as reg \gset
reset role; update companies set commercial_status = 'approved' where not is_demo; set role authenticated;  -- activare comercială (etapa 2) pentru firmele de test
select t_ok((place_bid(:'lid', 1300, 'ok')).status = 'activa', 'transportatorul A licitează');
select t_ok((place_bid(:'lid', 1250, 'mai jos')).price_eur = 1250, 'oferta proprie se actualizează în jos (nu se dublează)');
select as_user('33333333-3333-3333-3333-333333333333');
select (register_company('Trans B SRL','carrier','RO3003','Iasi','+40700300300','Bogdan')).id is not null as reg \gset
reset role; update companies set commercial_status = 'approved' where not is_demo; set role authenticated;  -- activare comercială (etapa 2) pentru firmele de test
select t_ok((place_bid(:'lid', 1200, null)).price_eur = 1200, 'transportatorul B licitează');
select t_ok((select count(*) from bids where load_id = :'lid') = 2, 'o singură ofertă activă per transportator');
do $$ begin update loads set status = 'livrat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok transportatorul nu poate seta statusul'; end $$;
do $$ begin perform accept_bid((select id from bids where price_eur = 1200 and created_by = auth.uid())); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok transportatorul nu poate accepta (%)', sqlerrm; end $$;
select as_user('11111111-1111-1111-1111-111111111111');
select counter_bid((select id from bids where load_id = :'lid' and price_eur = 1250), 1220);
do $$ begin update loads set status = 'livrat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok expeditorul nu poate seta statusul direct'; end $$;
update loads set notes = 'x' where id = :'lid';
select t_ok((select notes is null from loads where id = :'lid'), 'încărcarea cu oferte nu mai poate fi editată');
select as_user('22222222-2222-2222-2222-222222222222');
select t_ok((accept_counter((select id from bids where load_id = :'lid' and status = 'contraoferta'))).price_eur = 1220, 'transportatorul acceptă contraoferta');
select t_ok((select status = 'atribuit' and final_price_eur = 1220 and awarded_by = 'counter' from loads where id = :'lid'), 'încărcare atribuită la prețul contraofertei');
select t_ok((select count(*) from bids where load_id = :'lid' and status = 'respinsa') = 1, 'celelalte oferte respinse automat');
select as_user('33333333-3333-3333-3333-333333333333');
do $$ begin perform book_now((select id from loads_public where created_by = '11111111-1111-1111-1111-111111111111')); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok dublă atribuire blocată (%)', sqlerrm; end $$;
select t_ok((select count(*) from bookings where load_id = :'lid') = 0, 'rezervarea nu e vizibilă terților');
do $$ begin perform phone from loads limit 1; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok coloana telefon e ascunsă'; end $$;
select t_ok((select count(*) from load_contact(:'lid')) = 0, 'un terț nu vede contactul');
select as_user('22222222-2222-2222-2222-222222222222');
select t_ok((select phone from load_contact(:'lid')) = '+40 711 111 111', 'transportatorul atribuit vede contactul');
select set_load_status(:'lid', 'in_tranzit');
select set_load_status(:'lid', 'livrat');
insert into ratings(booking_id, company_id, by_company_id, stars, comment)
  select id, shipper_company_id, carrier_company_id, 5, 'plată rapidă' from bookings where load_id = :'lid';
do $$ begin insert into ratings(booking_id, company_id, by_company_id, stars) select b.id, (select id from companies where name = 'Trans B SRL'), b.carrier_company_id, 1 from bookings b where b.load_id = (select id from loads_public where created_by = '11111111-1111-1111-1111-111111111111'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege or check_violation then raise notice 'ok rating fals blocat'; end $$;
select t_ok((select rating_count = 1 and completed = 1 from companies_public where name = 'Expeditor Test SRL'), 'rating și curse finalizate agregate');
select t_ok((select array_agg(status order by at) = '{atribuit,in_tranzit,livrat}' from load_status_events where load_id = :'lid'), 'istoric status complet');
do $$ begin update companies set cui_verified = true where id = private.my_company_id(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok insigna „verificat” nu poate fi setată de utilizator'; end $$;
do $$ begin update profiles set company_id = (select id from companies where name = 'Expeditor Test SRL'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok utilizatorul nu se poate muta în altă firmă'; end $$;
reset role; set role anon;
select t_ok((select count(*) from loads) > 0, 'anonimul vede încărcările');
do $$ begin perform count(*) from bids; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimul nu vede ofertele'; end $$;
reset role;
