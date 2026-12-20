\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;

insert into auth.users(id, email) values
 ('f0000000-0000-0000-0000-000000000001','nexp@test.ro'),
 ('f0000000-0000-0000-0000-000000000002','nc1@test.ro'),
 ('f0000000-0000-0000-0000-000000000003','nc2@test.ro'),
 ('f0000000-0000-0000-0000-000000000004','nc3@test.ro');

set role authenticated;
select as_user('f0000000-0000-0000-0000-000000000001'); select register_company('Notif Expeditor SRL','shipper','RO8008','Cluj','+40700800800','NExp') is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000002'); select register_company('Notif Carrier Unu SRL','carrier','RO8009','Cluj','+40700800801','NC1') is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000003'); select register_company('Notif Carrier Doi SRL','carrier','RO8010','Cluj','+40700800802','NC2') is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000004'); select register_company('Notif Carrier Trei SRL','carrier','RO8011','Cluj','+40700800803','NC3') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where name like 'Notif %'; set role authenticated;

select as_user('f0000000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur, auto_award)
 values (private.my_company_id(), auth.uid(), 'Satu Mare','RO','Cracovia','PL','prelata',620,600,'licitatie', now() + interval '2 hours', 'public', 10, false),
        (private.my_company_id(), auth.uid(), 'Arad','RO','Viena','AT','prelata',560,900,'licitatie', now() + interval '2 hours', 'sealed', 10, false),
        (private.my_company_id(), auth.uid(), 'Oradea','RO','Praga','CZ','prelata',700,800,'licitatie', now() + interval '2 hours', 'public', 10, false);
select id as pub from loads_public where to_city = 'Cracovia' and created_by = auth.uid() and is_demo = false \gset
select id as sealed from loads_public where to_city = 'Viena' and created_by = auth.uid() and is_demo = false order by created_at desc limit 1 \gset
select id as awardl from loads_public where to_city = 'Praga' and created_by = auth.uid() and is_demo = false \gset

-- depășire: C1 520, C2 430 → C1 e anunțat, C2 nu; fără auto-notificare pe sine
select as_user('f0000000-0000-0000-0000-000000000002');
select t_ok((place_bid(:'pub', 520)).price_eur = 520, 'C1 deschide la 520');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'auction_outbid') = 0, 'prima ofertă nu produce depășire');

select as_user('f0000000-0000-0000-0000-000000000003');
select t_ok((place_bid(:'pub', 430)).price_eur = 430, 'C2 coboară la 430');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'auction_outbid') = 0, 'liderul nu e anunțat pe sine');

select as_user('f0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'auction_outbid') = 1, 'C1 primește o notificare de depășire');
select t_ok((select body from notifications where user_id = auth.uid() and kind = 'auction_outbid' order by id desc limit 1)
            like 'Ai fost depășit la licitația Satu Mare → Cracovia: cea mai bună ofertă e acum 430 € (a ta: 520 €).',
            'textul de depășire include ruta, noul minim și oferta proprie');

-- a treia ofertă în fereastra de 60 s: actualizează, nu mai adaugă un rând (anti-spam)
select as_user('f0000000-0000-0000-0000-000000000004');
select t_ok((place_bid(:'pub', 410)).price_eur = 410, 'C3 coboară la 410 în mai puțin de 60 s');
select as_user('f0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'auction_outbid') = 1, 'a doua depășire în 60 s nu mai creează un rând nou');
select t_ok((select body from notifications where user_id = auth.uid() and kind = 'auction_outbid' order by id desc limit 1) like '%acum 410 €%',
            'notificarea existentă e actualizată cu noul minim');

-- licitație confidențială: nu divulgă prețul noii oferte
select as_user('f0000000-0000-0000-0000-000000000002'); select place_bid(:'sealed', 800) is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000003'); select place_bid(:'sealed', 750) is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000002');
select t_ok((select body from notifications where user_id = auth.uid() and kind = 'auction_outbid' and link = '#/incarcare/' || :'sealed'::text)
            not like '%acum 750%', 'la licitația confidențială nu se divulgă prețul noii oferte');

-- închidere: fără auto-atribuire, notificări pentru toți, idempotent
reset role;
update loads set bid_deadline = clock_timestamp() - interval '2 seconds' where id = :'pub';
select t_ok(private.close_expired_auctions() = 0, 'fără auto_award, jobul nu atribuie câștigătorul');
select t_ok((select status = 'activ' and close_notified_at is not null and carrier_company_id is null from loads where id = :'pub'),
            'licitația rămâne deschisă pentru alegerea expeditorului și e marcată ca anunțată');
select t_ok((select count(*) from notifications where kind = 'auction_close_best' and link = '#/incarcare/' || :'pub'::text) = 1, 'liderul e anunțat că are cea mai bună ofertă');
select t_ok((select body from notifications where kind = 'auction_close_best' and link = '#/incarcare/' || :'pub'::text)
            like 'Licitația pentru Satu Mare → Cracovia s-a încheiat. Ai cea mai bună ofertă (410 €). Aștepți alegerea expeditorului.',
            'textul liderului');
select t_ok((select count(*) from notifications where kind = 'auction_close' and link = '#/incarcare/' || :'pub'::text) = 2, 'ceilalți doi transportatori sunt anunțați');
select t_ok((select body from notifications where kind = 'auction_close' and user_id = 'f0000000-0000-0000-0000-000000000002')
            like '%Oferta ta: 520 € (locul 3 din 3). Expeditorul alege oferta.', 'locul 3 pentru oferta 520');
select t_ok((select count(*) from notifications where kind = 'auction_close_shipper' and user_id = 'f0000000-0000-0000-0000-000000000001'
              and body like 'Licitația pentru Satu Mare → Cracovia s-a încheiat cu 3 oferte. Alege oferta câștigătoare.') = 1,
            'expeditorul e anunțat să aleagă');
select t_ok(private.close_expired_auctions() = 0, 'a doua rulare nu mai atribuie');
select t_ok((select count(*) from notifications where link = '#/incarcare/' || :'pub'::text and kind like 'auction_close%') = 4,
            'a doua rulare nu retrimite închiderea (1 lider + 2 alții + 1 expeditor)');

-- email în coadă, neconfigurat (fără furnizor); opt-out nu pune email
select t_ok((select count(*) > 0 from email_outbox where user_id = 'f0000000-0000-0000-0000-000000000003' and status = 'neconfigurat'),
            'emailul e pus în coadă cu starea neconfigurat, fără trimitere simulată');
set role authenticated;
select as_user('f0000000-0000-0000-0000-000000000001');
select t_ok(set_email_notifications(false) = false, 'opt-out email salvat');
reset role;
-- forțăm un memento: ar trebui notificare în aplicație, fără email nou pentru expeditor
update loads set close_notified_at = clock_timestamp() - interval '25 hours', close_reminder_at = null where id = :'pub';
select t_ok(private.notify_close_reminders() = 1, 'memento 24h trimis o dată');
select t_ok((select count(*) from notifications where kind = 'auction_close_reminder' and user_id = 'f0000000-0000-0000-0000-000000000001') = 1, 'expeditorul primește mementoul în aplicație');
select t_ok((select count(*) from email_outbox where user_id = 'f0000000-0000-0000-0000-000000000001' and subject like '%Alege oferta câștigătoare%') = 0,
            'opt-out: mementoul nu e pus pe email');
select t_ok(private.notify_close_reminders() = 0, 'al doilea memento nu se retrimite');
set role authenticated;
select as_user('f0000000-0000-0000-0000-000000000001');
select t_ok(set_email_notifications(true) = true, 'opt-out anulat');

-- zero oferte
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, bid_mode, bid_deadline, auction_visibility, auto_award)
 values (private.my_company_id(), auth.uid(), 'Bacău','RO','Berlin','DE','prelata','licitatie', clock_timestamp() + interval '1 hour', 'public', false);
select id as empty from loads_public where to_city = 'Berlin' and created_by = auth.uid() and is_demo = false \gset
reset role;
update loads set bid_deadline = clock_timestamp() - interval '1 minute' where id = :'empty';
select t_ok(private.notify_closed_auctions() >= 1, 'închiderea licitației fără oferte');
select t_ok((select kind from notifications where link = '#/incarcare/' || :'empty'::text and user_id = 'f0000000-0000-0000-0000-000000000001') = 'auction_close_empty',
            'expeditorul e anunțat că nu a existat nicio ofertă');
select t_ok((select count(*) from email_outbox where user_id = 'f0000000-0000-0000-0000-000000000001' and subject like '%Licitația s-a încheiat%') = 0,
            'închiderea licitației rămâne doar în site, fără email');

-- atribuire manuală: câștigător + necâștigători (alegere, nu automat cel mai mic)
set role authenticated;
select as_user('f0000000-0000-0000-0000-000000000002'); select place_bid(:'awardl', 700) is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000003'); select place_bid(:'awardl', 650) is not null as _r \gset
select as_user('f0000000-0000-0000-0000-000000000001');
select id as mid from bids where load_id = :'awardl' and price_eur = 700 \gset
select t_ok((accept_bid(:'mid')).price_eur = 700, 'expeditorul alege manual oferta de 700, nu pe cea de 650');
reset role;
select t_ok((select kind from notifications where user_id = 'f0000000-0000-0000-0000-000000000002' and kind = 'auction_won' and link = '#/incarcare/' || :'awardl'::text) = 'auction_won',
            'câștigătorul e anunțat');
select t_ok((select body from notifications where user_id = 'f0000000-0000-0000-0000-000000000003' and kind = 'auction_lost' and link = '#/incarcare/' || :'awardl'::text)
            like 'Licitația pentru Oradea → Praga s-a atribuit. Oferta ta de 650 € nu a fost aleasă.',
            'celălalt transportator e anunțat că oferta nu a fost aleasă');
-- idempotent
select t_ok((select award_notified_at is not null from loads where id = :'awardl'), 'atribuirea e marcată ca anunțată');
select private.notify_auction_award(:'awardl');
select t_ok((select count(*) from notifications where kind in ('auction_won','auction_lost') and link = '#/incarcare/' || :'awardl'::text) = 2,
            'a doua anunțare a atribuirii nu mai adaugă rânduri');

-- request_email_flush e no-op fără furnizor / secrete
select t_ok(private.request_email_flush() = 0, 'flush-ul de email e inactiv fără furnizor configurat');
