\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- Etapa 1: licitații inverse (publice / confidențiale), proxy, anti-sniping, manipulare preț/cronometru, atribuire automată,
-- rate limiting, XSS, blocare, verificări, duplicate, audit log
insert into auth.users(id, email) values
 ('a0000000-0000-0000-0000-000000000001','exp2@test.ro'), ('a0000000-0000-0000-0000-000000000002','c1@test.ro'),
 ('a0000000-0000-0000-0000-000000000003','c2@test.ro'), ('a0000000-0000-0000-0000-000000000004','c3@test.ro'),
 ('a0000000-0000-0000-0000-000000000009','admin@test.ro');
update profiles set is_admin = true where id = 'a0000000-0000-0000-0000-000000000009';
set role authenticated;
select as_user('a0000000-0000-0000-0000-000000000001'); select register_company('Exp Doi SRL','shipper','RO4004','Arad','+40700400400','Exp') is not null as _r \gset
select as_user('a0000000-0000-0000-0000-000000000002'); select register_company('Carrier Unu SRL','carrier','RO5005','Arad','+40700500500','C1') is not null as _r \gset
select as_user('a0000000-0000-0000-0000-000000000003'); select register_company('Carrier Doi SRL','carrier','RO6006','Deva','+40700600600','C2') is not null as _r \gset
select as_user('a0000000-0000-0000-0000-000000000004'); select register_company('Carrier Trei SRL','carrier','RO7007','Alba','+40700700700','C3') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where not is_demo; set role authenticated;  -- activare comercială (etapa 2) pentru firmele de test
select as_user('a0000000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Arad','RO','Viena','AT','prelata',560,1000,'licitatie', now() + interval '1 hour', 'public', 10),
        (private.my_company_id(), auth.uid(), 'Arad','RO','Praga','CZ','prelata',800,1200,'licitatie', now() + interval '1 hour', 'sealed', 10),
        (private.my_company_id(), auth.uid(), 'Arad','RO','Budapesta','HU','prelata',260,500,'licitatie', now() + interval '1 hour', 'public', 10);
select id as pub from loads_public where to_city = 'Viena' and created_by = auth.uid() \gset
select id as sealed from loads_public where to_city = 'Praga' and created_by = auth.uid() \gset
select id as snipe from loads_public where to_city = 'Budapesta' and created_by = auth.uid() \gset

-- licitație publică inversă
select as_user('a0000000-0000-0000-0000-000000000002'); select t_ok((place_bid(:'pub', 1000)).price_eur = 1000, 'C1 deschide licitația publică la 1000');
select as_user('a0000000-0000-0000-0000-000000000003');
do $$ begin perform place_bid((select id from loads where to_city='Viena' and is_demo = false), 995); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok sub pasul minim de 10 € → refuzat'; end $$;
select t_ok((place_bid(:'pub', 990)).price_eur = 990, 'C2 coboară la 990');
do $$ begin perform place_bid((select id from loads where to_city='Viena' and is_demo = false), 995); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok nu-ți poți urca propria ofertă'; end $$;
-- manipulare preț
do $$ declare v numeric; begin foreach v in array array[-5, 0, 9.99, 1000001, 123.456] loop
  begin perform place_bid((select id from loads where to_city='Viena' and is_demo = false), v); raise exception 'SHOULD FAIL %', v;
  exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; end; end loop; raise notice 'ok prețuri invalide refuzate (negativ, 0, sub 10, peste 1M, 3 zecimale)'; end $$;
do $$ begin update bids set price_eur = 1 where carrier_company_id = private.my_company_id(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok UPDATE direct pe oferte interzis'; end $$;
do $$ begin insert into bids(load_id, carrier_company_id, price_eur) values ((select id from loads where to_city='Viena' and is_demo=false), private.my_company_id(), 1); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok INSERT direct pe oferte interzis'; end $$;
-- manipulare cronometru
update loads set bid_deadline = now() + interval '30 days' where id = :'pub';
select t_ok((select bid_deadline < now() + interval '2 hours' from loads where id = :'pub'), 'transportatorul nu poate muta termenul (RLS: 0 rânduri)');
select as_user('a0000000-0000-0000-0000-000000000001');
update loads set bid_deadline = now() + interval '30 days' where id = :'pub';
select t_ok((select bid_deadline < now() + interval '2 hours' from loads where id = :'pub'), 'nici expeditorul nu poate muta termenul după ce există oferte');
do $$ begin update loads set extensions = 0, status = 'activ' where to_city = 'Viena'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok extensions/status nu se pot scrie direct'; end $$;

-- proxy (licitare automată)
select as_user('a0000000-0000-0000-0000-000000000004');
select t_ok((set_proxy_bid(:'pub', 900)).active, 'C3 setează licitare automată cu minim 900');
select t_ok((select price_eur from bids where load_id = :'pub' and carrier_company_id = private.my_company_id()) = 980, 'proxy C3 intră la 980 (990 − pas)');
select as_user('a0000000-0000-0000-0000-000000000003');
select t_ok((place_bid(:'pub', 950)).price_eur = 950, 'C2 coboară manual la 950');
select t_ok((select min(price_eur) from bids where load_id = :'pub' and status = 'activa') = 940, 'proxy C3 răspunde automat la 940');
select t_ok((set_proxy_bid(:'pub', 800)).active, 'C2 setează proxy cu minim 800');
select t_ok((select price_eur from bids where load_id = :'pub' and carrier_company_id = private.my_company_id()) = 890, 'războiul de proxy: C2 câștigă la 890 (limita C3 900 − pas)');
select t_ok((select price_eur >= 900 from bids b join companies c on c.id = b.carrier_company_id where b.load_id = :'pub' and c.name = 'Carrier Trei SRL'), 'proxy-ul C3 nu coboară niciodată sub limita lui');
do $$ begin perform min_price_eur from proxy_bids where carrier_company_id <> private.my_company_id(); if found then raise exception 'FAIL vede proxy străin'; end if; raise notice 'ok limitele proxy ale altora sunt invizibile'; end $$;
select t_ok((select count(*) from bid_events where load_id = :'pub' and source = 'proxy') >= 2, 'istoricul marchează ofertele automate (proxy)');
do $$ begin insert into bid_events(bid_id, load_id, carrier_company_id, event) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'fake'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok istoricul nu poate fi scris de utilizator'; end $$;
reset role;
do $$ begin update bid_events set price_eur = 1; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok istoricul e imuabil chiar și pentru proprietarul bazei'; end $$;
set role authenticated;

-- licitație confidențială
select as_user('a0000000-0000-0000-0000-000000000002'); select t_ok((place_bid(:'sealed', 1150)).price_eur = 1150, 'C1 ofertă confidențială 1150');
select as_user('a0000000-0000-0000-0000-000000000003'); select t_ok((place_bid(:'sealed', 1190)).price_eur = 1190, 'C2 poate oferta peste (confidențial: nu vede concurența)');
select t_ok((select count(*) from bids where load_id = :'sealed') = 1, 'C2 vede doar oferta proprie la licitația confidențială');
select t_ok((select count(*) from bid_events where load_id = :'sealed') = 1, 'C2 vede doar istoricul propriu la licitația confidențială');
do $$ begin perform set_proxy_bid((select id from loads where to_city='Praga' and is_demo=false), 900); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok proxy indisponibil la licitația confidențială'; end $$;
select as_user('a0000000-0000-0000-0000-000000000001');
select t_ok((select count(*) from bids where load_id = :'sealed') = 2, 'expeditorul vede toate ofertele confidențiale');
reset role; set role anon;
select t_ok((select best_bid_eur is null and bid_count = 2 from loads where id = :'sealed'), 'public: la confidențial se vede doar numărul de oferte');
reset role; set role authenticated;

-- anti-sniping: ofertă în ultimul minut → +60 s
reset role; update loads set bid_deadline = clock_timestamp() + interval '30 seconds' where id = :'snipe'; set role authenticated;
select bid_deadline as d0 from loads where id = :'snipe' \gset
select as_user('a0000000-0000-0000-0000-000000000002'); select place_bid(:'snipe', 480) is not null as _r \gset
select t_ok((select bid_deadline = :'d0'::timestamptz + interval '60 seconds' and extensions = 1 from loads where id = :'snipe'), 'ofertă în ultimul minut → termen prelungit cu 60 s');
reset role; update loads set bid_deadline = clock_timestamp() + interval '10 minutes' where id = :'snipe'; set role authenticated;
select as_user('a0000000-0000-0000-0000-000000000003'); select place_bid(:'snipe', 470) is not null as _r \gset
select t_ok((select extensions = 1 from loads where id = :'snipe'), 'ofertă cu >1 min rămas → fără prelungire');
reset role; update loads set bid_deadline = clock_timestamp() - interval '1 second' where id = :'snipe'; set role authenticated;
do $$ begin perform place_bid((select id from loads where to_city='Budapesta' and is_demo=false), 400); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok după termen, ofertele sunt refuzate de server'; end $$;

-- atribuire automată la expirare
reset role;
update loads set auto_award = true where id = :'snipe';
select t_ok(private.close_expired_auctions() >= 1, 'jobul de închidere atribuie automat');
select t_ok((select status = 'atribuit' and awarded_by = 'auto' and final_price_eur = 470 from loads where id = :'snipe'), 'câștigă automat oferta cea mai mică (470)');
select t_ok(private.close_expired_auctions() = 0, 'a doua rulare nu mai atribuie nimic');
set role authenticated;

-- rate limiting: max 20 oferte / minut / utilizator
select as_user('a0000000-0000-0000-0000-000000000004');
do $$ declare i int; lid uuid := (select id from loads where to_city='Praga' and is_demo=false); begin
  for i in 1..25 loop
    begin perform place_bid(lid, 1100 - i); exception when sqlstate 'P0429' then raise notice 'ok limitare de ritm activă după % oferte', i - 1; return; end;
  end loop; raise exception 'FAIL fără limitare de ritm'; end $$;

-- XSS / conținut
select as_user('a0000000-0000-0000-0000-000000000001');
do $$ begin insert into loads(shipper_company_id, created_by, from_city, to_city, bid_mode, notes) values (private.my_company_id(), auth.uid(), 'A', 'B', 'contact', '<script>alert(1)</script>'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok <script> refuzat'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, to_city, bid_mode, notes) values (private.my_company_id(), auth.uid(), 'A', 'B', 'contact', '<img src=x onerror=alert(1)>'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok handler onerror refuzat'; end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, to_city, bid_mode, phone) values (private.my_company_id(), auth.uid(), 'A', 'B', 'contact', '0700; drop table loads'); raise exception 'SHOULD FAIL'; exception when check_violation then raise notice 'ok telefon invalid refuzat'; end $$;
select t_ok((select count(*) from loads) > 0, 'tabelul încă există (fără SQL injection)');

-- verificări + risc
select t_ok((select not cui_verified from companies_public where name = 'Exp Doi SRL'), 'firmă nouă: CUI neverificat');
select t_ok((select not bool_or(cui_verified or license_verified) from companies_public where is_demo), 'firmele demo nu au insigne fără verificare reală');
select as_user('a0000000-0000-0000-0000-000000000002');
select (request_verification('arr_license', '{"number":"RO-123","valid_until":"2030-01-01"}')).status = 'manual_review' as ok \gset
select t_ok(:'ok'::boolean, 'cererea de licență intră în coada de revizuire');
do $$ begin perform request_verification('representative_id', jsonb_build_object('full_name','Test Test','document_type','Carte de identitate','valid_until', (current_date - 1)::text)); raise exception 'SHOULD FAIL';
  exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; if sqlerrm not like 'Actul a expirat la %' then raise; end if; raise notice 'ok act de identitate expirat refuzat pe server'; end $$;
select (request_verification('representative_id', jsonb_build_object('full_name','Test Test','document_type','Carte de identitate','valid_until', (current_date + 400)::text))).status = 'manual_review' as ok2 \gset
select t_ok(:'ok2'::boolean, 'act de identitate valabil intră în coada de revizuire');
do $$ begin perform request_verification('cui_anaf', '{}'); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok CUI nu poate fi „declarat” manual'; end $$;
do $$ begin insert into company_verifications(company_id, kind, status, method, source) values (private.my_company_id(), 'cui_anaf', 'verified', 'automatic', 'fals'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok utilizatorul nu poate scrie verificări'; end $$;
do $$ begin perform admin_review_verification((select id from company_verifications limit 1), true, 'x'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok doar adminul aprobă'; end $$;
select t_ok((select not license_verified from companies_public where name = 'Carrier Unu SRL'), 'licența rămâne neverificată până la aprobare');
reset role; select risk_score as r0 from companies where name = 'Carrier Unu SRL' \gset
set role authenticated;
select as_user('a0000000-0000-0000-0000-000000000009');
select admin_review_verification((select id from company_verifications where kind = 'arr_license' and status = 'manual_review' limit 1), true, 'Licență verificată în registrul ARR') is not null as _r \gset
select t_ok((select license_verified from companies_public where name = 'Carrier Unu SRL') and (admin_company_risk()->>(select id::text from companies where name = 'Carrier Unu SRL'))::int < :r0, 'după aprobare: licență verificată, risc mai mic (scor văzut doar de admin)');
reset role;
insert into company_verifications(company_id, kind, status, method, source, checked_at, raw)
  select id, 'cui_anaf', 'verified', 'automatic', 'ANAF webservicesp v9 (test)', now(), '{"found":[1]}' from companies where name = 'Exp Doi SRL';
select t_ok((select cui_verified from companies_public where name = 'Exp Doi SRL'), 'verificare automată reușită → CUI verificat');
-- duplicate
set role authenticated;
reset role;
insert into auth.users(id, email) values ('a0000000-0000-0000-0000-000000000005','dup@test.ro');
set role authenticated;
select as_user('a0000000-0000-0000-0000-000000000005'); select register_company('Clona SRL','carrier','5005','Arad','0700 500 500','X') is not null as _r \gset
reset role; select t_ok((select risk_score >= 70 from companies where name = 'Clona SRL'), 'cont duplicat (CUI fără RO + telefon identic) → risc ridicat'); set role authenticated;
do $$ begin perform risk_score from companies limit 1; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok scorul de risc nu e vizibil utilizatorilor obișnuiți'; end $$;
do $$ begin perform admin_company_risk(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok doar adminul vede scorurile de risc'; end $$;
select as_user('a0000000-0000-0000-0000-000000000009');
select t_ok((select count(*) from admin_duplicate_groups()) >= 1, 'adminul vede grupurile de duplicate');
select admin_block_company((select id from companies where name = 'Clona SRL'), true, 'cont duplicat');
select as_user('a0000000-0000-0000-0000-000000000005');
do $$ begin perform place_bid((select id from loads where to_city='Praga' and is_demo=false), 700); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok firma blocată nu poate licita'; end $$;
-- audit
select t_ok((select count(*) from audit_log) = 0, 'audit log invizibil pentru non-admin');
select as_user('a0000000-0000-0000-0000-000000000009');
select t_ok((select count(*) from audit_log where tbl = 'bids') > 0, 'adminul vede auditul ofertelor');
reset role;
do $$ begin delete from audit_log; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok audit log imuabil'; end $$;

-- ---------- gardă scrieri directe pe loads (migrarea 20261205190000) ----------
set role authenticated;
select as_user('a0000000-0000-0000-0000-000000000001');
do $$ declare lid uuid; begin
  insert into loads(shipper_company_id, created_by, from_city, to_city, bid_mode, bid_deadline, budget_eur, bid_count, best_bid_eur, status, final_price_eur, is_demo)
    values (private.my_company_id(), auth.uid(), 'Arad', 'Brașov', 'licitatie', now() + interval '1 hour', 900, 99, 1, 'atribuit', 5, true) returning id into lid;
  perform t_ok((select bid_count = 0 and best_bid_eur is null and status = 'activ' and final_price_eur is null and not is_demo from loads where id = lid),
               'insert direct: statistici/statut/atribuire forțate de server');
  perform set_config('t.guard_load', lid::text, false);
end $$;
do $$ begin insert into loads(shipper_company_id, created_by, from_city, to_city, bid_mode, bid_deadline) values (private.my_company_id(), auth.uid(), 'A', 'B', 'licitatie', now() + interval '10 seconds');
  raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok termen prea scurt refuzat'; end $$;
do $$ begin update loads set bid_count = 0 where id = current_setting('t.guard_load')::uuid; raise exception 'SHOULD FAIL';
  exception when insufficient_privilege then raise notice 'ok bid_count needitabil'; end $$;
select as_user('a0000000-0000-0000-0000-000000000003');
select place_bid(current_setting('t.guard_load')::uuid, 850) is not null as _r;
select as_user('a0000000-0000-0000-0000-000000000001');
select bid_deadline as _dl from loads where id = current_setting('t.guard_load')::uuid \gset
update loads set bid_deadline = now() + interval '3 minutes', auction_visibility = 'sealed', budget_eur = 1 where id = current_setting('t.guard_load')::uuid;
select t_ok((select bid_deadline = :'_dl'::timestamptz and auction_visibility = 'public' and budget_eur = 900 from loads where id = current_setting('t.guard_load')::uuid),
  'după prima ofertă expeditorul nu mai poate scurta termenul / schimba regulile / bugetul');
reset role;
