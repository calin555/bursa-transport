\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Expeditor anonim până la atribuire: identitatea și contactul nu se văd; reputația și termenii, da.
reset role;
insert into auth.users(id, email) values
 ('a7000000-0000-0000-0000-000000000001','an-exp@test.ro'), ('a7000000-0000-0000-0000-000000000002','an-c1@test.ro'),
 ('a7000000-0000-0000-0000-000000000003','an-c2@test.ro'), ('a7000000-0000-0000-0000-000000000009','an-admin@test.ro');
update profiles set is_admin = true where id = 'a7000000-0000-0000-0000-000000000009';
set role authenticated;
select as_user('a7000000-0000-0000-0000-000000000001'); select register_company('AN Expeditor SRL','shipper','RO5701','Cluj','+40700570100','E') is not null as _r \gset
select as_user('a7000000-0000-0000-0000-000000000002'); select register_company('AN Carrier Unu SRL','carrier','RO5702','Cluj','+40700570200','C1') is not null as _r \gset
select as_user('a7000000-0000-0000-0000-000000000003'); select register_company('AN Carrier Doi SRL','carrier','RO5703','Cluj','+40700570300','C2') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where name like 'AN %'; set role authenticated;

select as_user('a7000000-0000-0000-0000-000000000001');
select private.my_company_id() as exp \gset
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, budget_eur, bid_mode, bid_deadline, payment_terms_days, phone, contact_name)
values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Viena','AT','prelata',22,900,1200,'licitatie', now() + interval '1 day', 30, '+40 755 555 555', 'Ana Exp'),
       (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Graz','AT','prelata',10,800,null,'contact', null, null, '+40 755 555 555', 'Ana Exp');
select id as la from loads_public where to_city = 'Viena' and created_by = auth.uid() \gset
select id as lc from loads_public where to_city = 'Graz' and created_by = auth.uid() \gset
select t_ok((select shipper_company_id = :'exp' and not shipper_anonymous from loads_public where id = :'la'), 'expeditorul își vede propria încărcare nemascată');
insert into messages(load_id, company_id, author_id, body) values (:'la', private.my_company_id(), auth.uid(), 'Marfa e paletizată.');

-- transportator, în timpul licitației
select as_user('a7000000-0000-0000-0000-000000000002');
select private.my_company_id() as c1 \gset
select t_ok((select shipper_company_id is null and created_by is null and shipper_anonymous from loads_public where id = :'la'), 'transportatorul NU vede identitatea expeditorului');
select t_ok((select from_city = 'Cluj-Napoca' and to_city = 'Viena' and weight_t = 22 and vehicle_type = 'prelata' and payment_terms_days = 30
             and (not shipper_reputation_shown or (shipper_rating_band = '0' and shipper_completed_band = '0')) from loads_public where id = :'la'),
            'transportatorul vede ruta, marfa, greutatea, termenul de plată și reputația expeditorului');
select t_ok((select count(*) from load_contact(:'la')) = 0, 'contactul expeditorului rămâne ascuns în timpul licitației');
-- un transportator care publică o încărcare: reputația lui se vede, identitatea nu
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, budget_eur, bid_mode, bid_deadline, phone, contact_name)
values (:'c1', auth.uid(), 'Oradea','RO','Brno','CZ','prelata',12,700,900,'licitatie', now() + interval '1 day', '+40 755 555 556', 'Cora C1');
select as_user('a7000000-0000-0000-0000-000000000003');
select t_ok((select shipper_anonymous and shipper_company_id is null and shipper_reputation_shown and shipper_awarded_count = 0 and shipper_rating_count = 0
             from loads_public where to_city = 'Brno'), 'reputația se vede și când expeditorul e o firmă de tip transportator');
select as_user('a7000000-0000-0000-0000-000000000002');
do $$ begin perform shipper_company_id from loads limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok shipper_company_id nu se poate citi direct din loads'; end $$;
do $$ begin perform created_by from loads limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok created_by nu se poate citi direct din loads'; end $$;
select t_ok((select shipper_company_id = :'exp' and not shipper_anonymous from loads_public where id = :'lc'), 'anunțul „doar contact” nu e anonim');

insert into messages(load_id, company_id, author_id, body) values (:'la', private.my_company_id(), auth.uid(), 'Se poate încărca luni?');
select t_ok((select company_id is null and from_shipper from load_messages where load_id = :'la' and body like 'Marfa%'), 'răspunsul expeditorului apare fără firmă, ca „Expeditor”');
select t_ok((select company_id = :'c1' and not from_shipper from load_messages where load_id = :'la' and body like 'Se poate%'), 'întrebarea transportatorului apare cu firma lui');
do $$ begin perform company_id from messages limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok messages.company_id nu se poate citi direct'; end $$;
do $$ begin perform by_company_id from load_status_events limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok load_status_events.by_company_id nu se poate citi direct'; end $$;

select set_config('an.la', :'la', false) is not null as _s \gset
select set_config('an.exp', :'exp', false) is not null as _s \gset
do $$ begin perform start_conversation(current_setting('an.la')::uuid, current_setting('an.exp')::uuid, 'salut'); raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok fără conversație privată cu expeditorul înainte de atribuire'; end $$;
-- același mesaj indiferent dacă firma încercată e sau nu expeditorul (fără oracol de identitate)
do $$ declare e1 text; e2 text; begin
  begin perform start_conversation(current_setting('an.la')::uuid, current_setting('an.exp')::uuid); exception when others then e1 := sqlerrm; end;
  begin perform start_conversation(current_setting('an.la')::uuid, (select id from companies_public where name = 'AN Carrier Doi SRL')); exception when others then e2 := sqlerrm; end;
  if e1 is distinct from e2 or e1 is null then raise exception 'oracol: % / %', e1, e2; end if;
  raise notice 'ok același mesaj pentru expeditor și pentru altă firmă';
end $$;
select (place_bid(:'la', 1100)).id as b1 \gset

select as_user('a7000000-0000-0000-0000-000000000003');
select (place_bid(:'la', 1050)).id as b2 \gset

-- nici expeditorul nu poate scrie privat ofertanților (s-ar dezvălui)
select as_user('a7000000-0000-0000-0000-000000000001');
select set_config('an.c1', :'c1', false) is not null as _s \gset
do $$ begin perform start_conversation(current_setting('an.la')::uuid, current_setting('an.c1')::uuid, 'salut'); raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok expeditorul nu pornește conversații private înainte de atribuire'; end $$;

-- anonim
set role anon; select as_user('');
select t_ok((select shipper_company_id is null and shipper_anonymous from loads_public where id = :'la'), 'anonimii nu văd identitatea expeditorului');
do $$ begin perform shipper_company_id from loads limit 1; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok anon nu citește shipper_company_id'; end $$;
set role authenticated;

-- administratorul vede
select as_user('a7000000-0000-0000-0000-000000000009');
select t_ok((select shipper_company_id = :'exp' from loads_public where id = :'la'), 'administratorul vede identitatea');

-- după atribuire: câștigătorul vede expeditorul și îi poate scrie; ceilalți nu
select as_user('a7000000-0000-0000-0000-000000000001');
select (accept_bid(:'b1')).id is not null as _a \gset
select as_user('a7000000-0000-0000-0000-000000000002');
select t_ok((select shipper_company_id = :'exp' and not shipper_anonymous from loads_public where id = :'la'), 'transportatorul atribuit vede expeditorul');
select t_ok((select count(*) from load_contact(:'la')) = 1, 'transportatorul atribuit primește contactul');
select t_ok(start_conversation(:'la', :'exp', 'Bună ziua, confirm încărcarea.') is not null, 'transportatorul atribuit poate scrie expeditorului');
select as_user('a7000000-0000-0000-0000-000000000003');
select t_ok((select shipper_company_id is null from loads_public where id = :'la'), 'transportatorul neatribuit tot nu vede expeditorul');

-- reputație unică (sub 3 expeditori cu aceeași combinație) → nu se afișează
reset role;
insert into auth.users(id, email) values ('a7000000-0000-0000-0000-000000000010','an-exp2@test.ro');
set role authenticated;
select as_user('a7000000-0000-0000-0000-000000000010'); select register_company('AN Unic SRL','shipper','RO5710','Cluj','+40700571000','U') is not null as _r \gset
reset role;
update companies set commercial_status = 'approved', completed_count = 777, cui_verified = true where name = 'AN Unic SRL';
set role authenticated;
select as_user('a7000000-0000-0000-0000-000000000010');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline)
values (private.my_company_id(), auth.uid(), 'Arad','RO','Linz','AT','prelata',10,500,'licitatie', now() + interval '1 day');
select as_user('a7000000-0000-0000-0000-000000000003');
select t_ok((select shipper_reputation_shown and shipper_completed_count = 777 and shipper_completed_band = 'peste 50' and shipper_verified
                    and shipper_awarded_count = 0 and shipper_rating_count = 0 and shipper_rating_exact is null and shipper_company_id is null and created_by is null
             from loads_public where from_city = 'Arad' and to_city = 'Linz' and shipper_anonymous), 'reputația se afișează mereu (rating, curse atribuite și finalizate), identitatea rămâne ascunsă');
