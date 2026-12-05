\set ON_ERROR_STOP 1
insert into auth.users(id, email) values
 ('11111111-1111-1111-1111-111111111111','shipper@x.ro'),
 ('22222222-2222-2222-2222-222222222222','carrier@x.ro'),
 ('33333333-3333-3333-3333-333333333333','carrier2@x.ro');
select count(*) as profiles_auto from profiles;

create or replace function as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on function as_user(text) to authenticated;
set role authenticated;

select as_user('11111111-1111-1111-1111-111111111111');
select name from register_company('Expeditor SRL','shipper','RO1','Cluj','+40700','Ion');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline, book_now_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Munchen','DE','prelata',20,1100,'licitatie_fix', now() + interval '1 day', 1400) ;
select as_user('22222222-2222-2222-2222-222222222222');
select name from register_company('Trans A SRL','carrier','RO2','Sibiu','+40711','Ana');
select price_eur, status from place_bid((select id from loads limit 1), 1300, 'ok');
select price_eur, status from place_bid((select id from loads limit 1), 1250, 'mai jos');  -- actualizează, nu dublează
select as_user('33333333-3333-3333-3333-333333333333');
select name from register_company('Trans B SRL','carrier','RO3','Iasi','+40722','Bogdan');
select price_eur from place_bid((select id from loads limit 1), 1200, null);
select count(*) as bids_total from bids;

-- RLS: transportatorul NU poate modifica încărcarea / status
do $$ begin update loads set status = 'livrat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok carrier cannot set status'; end $$;
update loads set notes = 'hack';
select status as still_activ, notes is null as notes_untouched from loads;
-- transportatorul NU poate accepta
do $$ begin perform accept_bid((select id from bids order by price_eur limit 1)); raise exception 'SHOULD FAIL'; exception when others then raise notice 'ok blocked: %', sqlerrm; end $$;

select as_user('11111111-1111-1111-1111-111111111111');
select counter_bid((select id from bids where price_eur = 1250), 1220);
-- expeditorul nu poate seta direct statusul (coloană negrantată)
do $$ begin update loads set status = 'livrat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok status column protected'; end $$;
-- nu poate edita încărcarea cu oferte (RLS → 0 rânduri)
update loads set notes = 'x';
select notes is null as edit_blocked from loads;

select as_user('22222222-2222-2222-2222-222222222222');
select price_eur from accept_counter((select id from bids where status = 'contraoferta'));
select status, final_price_eur from loads;
select carrier_company_id is not null as has_carrier, (select count(*) from bids where status='respinsa') as rejected from loads;
-- book_now după atribuire eșuează
select as_user('33333333-3333-3333-3333-333333333333');
do $$ begin perform book_now((select id from loads limit 1)); raise exception 'SHOULD FAIL'; exception when others then raise notice 'ok double-award blocked: %', sqlerrm; end $$;
-- bookings vizibile doar părților
select count(*) as carrier_b_sees_bookings from bookings;

select as_user('22222222-2222-2222-2222-222222222222');
select set_load_status((select id from loads limit 1), 'in_tranzit');
select set_load_status((select id from loads limit 1), 'livrat');
insert into ratings(booking_id, company_id, by_company_id, stars, comment)
 select id, shipper_company_id, carrier_company_id, 5, 'plată rapidă' from bookings;
-- rating fals pentru o firmă străină eșuează
do $$ begin insert into ratings(booking_id, company_id, by_company_id, stars) select id, (select id from companies where name='Trans B SRL'), carrier_company_id, 1 from bookings; raise exception 'SHOULD FAIL'; exception when insufficient_privilege or check_violation then raise notice 'ok fake rating blocked'; end $$;
select name, rating_avg, rating_count, completed from companies_public order by name;
select * from lane_rates;
select array_agg(status order by at) as events from load_status_events;
-- verificarea nu poate fi setată de utilizator
do $$ begin update companies set cui_verified = true where id = private.my_company_id(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok verification protected'; end $$;
-- nu se poate muta în altă firmă
do $$ begin update profiles set company_id = (select id from companies where name='Expeditor SRL'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok company switch protected'; end $$;
reset role;
set role anon;
select count(*) as anon_sees_loads from loads;
do $$ begin perform count(*) from bids; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anon cannot read bids'; end $$;
-- contacte: anonimul nu vede telefonul; părțile îl văd
reset role; set role authenticated;
select as_user('33333333-3333-3333-3333-333333333333');
do $$ begin perform phone from loads; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok phone column hidden'; end $$;
select count(*) as outsider_contact_rows from load_contact((select id from loads limit 1));
select as_user('22222222-2222-2222-2222-222222222222');
select count(*) as party_deal_contacts from my_deal_contacts();
select bid_count, best_bid_eur from loads;
