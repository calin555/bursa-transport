\set ON_ERROR_STOP 1
-- Mesagerie privată: reguli de pornire, RLS (neparticipanți), firme blocate, XSS, limite de ritm, necitite, audit, imuabilitate
insert into auth.users(id, email) values
 ('b0000000-0000-0000-0000-000000000001','pm-exp@test.ro'), ('b0000000-0000-0000-0000-000000000002','pm-c1@test.ro'),
 ('b0000000-0000-0000-0000-000000000003','pm-c2@test.ro'), ('b0000000-0000-0000-0000-000000000004','pm-c3@test.ro'),
 ('b0000000-0000-0000-0000-000000000005','pm-exp2@test.ro'), ('b0000000-0000-0000-0000-000000000009','pm-admin@test.ro');
update profiles set is_admin = true where id = 'b0000000-0000-0000-0000-000000000009';
-- regulile de mesagerie se testează pe conversații pornite în timpul licitației; anonimatul expeditorului
-- (fără conversații înainte de atribuire) are testul lui în 11_anonymous_shipper.sql
alter table conversations disable trigger guard_conversation_anonymity;
insert into private.app_settings(key, value) values ('anonymous_shipper', 'false'::jsonb) on conflict (key) do update set value = excluded.value;
set role authenticated;
select as_user('b0000000-0000-0000-0000-000000000001'); select register_company('PM Expeditor SRL','shipper','RO9101','Cluj','+40700910100','E') is not null as _r \gset
select as_user('b0000000-0000-0000-0000-000000000002'); select register_company('PM Carrier Unu SRL','carrier','RO9102','Cluj','+40700910200','C1') is not null as _r \gset
select as_user('b0000000-0000-0000-0000-000000000003'); select register_company('PM Carrier Doi SRL','carrier','RO9103','Cluj','+40700910300','C2') is not null as _r \gset
select as_user('b0000000-0000-0000-0000-000000000004'); select register_company('PM Carrier Trei SRL','carrier','RO9104','Cluj','+40700910400','C3') is not null as _r \gset
select as_user('b0000000-0000-0000-0000-000000000005'); select register_company('PM Exp Doi SRL','shipper','RO9105','Cluj','+40700910500','E2') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where not is_demo; set role authenticated;  -- activare comercială (etapa 2) pentru firmele de test
select as_user('b0000000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, auction_visibility, min_decrement_eur)
 values (private.my_company_id(), auth.uid(), 'Cluj','RO','Milano','IT','prelata',1300,2000,'licitatie', now() + interval '1 hour', 'public', 10);
select id as l from loads_public where to_city = 'Milano' and created_by = auth.uid() \gset
select private.my_company_id() as exp \gset
select as_user('b0000000-0000-0000-0000-000000000002'); select private.my_company_id() as c1 \gset
select as_user('b0000000-0000-0000-0000-000000000003'); select private.my_company_id() as c2 \gset
select as_user('b0000000-0000-0000-0000-000000000004'); select private.my_company_id() as c3 \gset
select as_user('b0000000-0000-0000-0000-000000000005'); select private.my_company_id() as exp2 \gset

-- reguli de pornire
select as_user('b0000000-0000-0000-0000-000000000002');
select start_conversation(:'l', :'exp', 'Bună ziua, ce greutate are marfa?') as conv1 \gset
select t_ok(:'conv1' is not null, 'transportatorul pornește conversație cu expeditorul unei încărcări deschise');
select t_ok(start_conversation(:'l', :'exp') = :'conv1', 'a doua pornire refolosește aceeași conversație');
select t_ok((select count(*) from conversation_messages where conversation_id = :'conv1') = 1, 'mesajul inițial e salvat');
do $$ begin perform start_conversation((select id from loads where to_city='Milano' and is_demo=false), (select id from companies where name='PM Carrier Doi SRL'));
  raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok transportator → alt transportator refuzat'; end $$;
do $$ begin perform start_conversation((select id from loads where to_city='Milano' and is_demo=false), (select id from companies where name='PM Exp Doi SRL'));
  raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok transportator → expeditor străin de încărcare refuzat'; end $$;
select as_user('b0000000-0000-0000-0000-000000000001');
do $$ begin perform start_conversation((select id from loads where to_city='Milano' and is_demo=false), (select id from companies where name='PM Carrier Doi SRL'));
  raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok expeditorul nu poate scrie unui transportator care n-a ofertat'; end $$;
select as_user('b0000000-0000-0000-0000-000000000003'); select (place_bid(:'l', 1900)).id is not null as _b \gset
select as_user('b0000000-0000-0000-0000-000000000001');
select start_conversation(:'l', :'c2', 'Puteți încărca luni?') as conv2 \gset
select t_ok(:'conv2' <> :'conv1', 'expeditorul pornește conversație cu un ofertant');
select t_ok((select bid_id is not null from conversations where id = :'conv2'), 'conversația cu ofertantul e legată de oferta lui');
select as_user('b0000000-0000-0000-0000-000000000005');
do $$ begin perform start_conversation((select id from loads where to_city='Milano' and is_demo=false), (select id from companies where name='PM Carrier Doi SRL'));
  raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok alt expeditor nu poate scrie ofertanților unei încărcări străine'; end $$;

-- RLS: neparticipanții nu văd nimic și nu pot scrie
select as_user('b0000000-0000-0000-0000-000000000004');
select t_ok((select count(*) from conversations where id in (:'conv1', :'conv2')) = 0, 'neparticipantul nu vede conversațiile');
select t_ok((select count(*) from conversation_messages where conversation_id in (:'conv1', :'conv2')) = 0, 'neparticipantul nu vede mesajele');
select t_ok((select count(*) from conversation_participants where conversation_id in (:'conv1', :'conv2')) = 0, 'neparticipantul nu vede participanții');
do $$ begin perform send_direct_message((select id from conversations limit 1), 'intrus'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok neparticipantul nu poate trimite'; end $$;
select as_user('b0000000-0000-0000-0000-000000000003');
select t_ok((select count(*) from conversations where id = :'conv1') = 0, 'C2 nu vede conversația C1 ↔ expeditor');
select set_config('pm.conv1', :'conv1', false) is not null as _s \gset
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, 'intrus'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok C2 nu poate scrie în conversația altora'; end $$;
do $$ begin insert into conversation_messages(conversation_id, sender_company_id, body) values (current_setting('pm.conv1')::uuid, private.my_company_id(), 'x'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok INSERT direct în mesaje interzis'; end $$;
do $$ begin insert into conversation_participants(conversation_id, company_id) values (current_setting('pm.conv1')::uuid, private.my_company_id()); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok nu te poți adăuga singur ca participant'; end $$;
do $$ begin insert into conversations(company_low, company_high, created_by_company) values (gen_random_uuid(), gen_random_uuid(), private.my_company_id()); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok INSERT direct în conversații interzis'; end $$;
select t_ok((select count(*) from my_conversations()) = 1, 'my_conversations întoarce doar conversațiile firmei');

-- necitite
select as_user('b0000000-0000-0000-0000-000000000001');
select t_ok(unread_message_count() = 1, 'expeditorul are 1 mesaj necitit (de la C1)');
select t_ok((select unread from my_conversations() where id = :'conv1') = 1, 'necititul apare pe conversația corectă');
select mark_conversation_read(:'conv1');
select t_ok(unread_message_count() = 0, 'după citire: 0 necitite');
select t_ok((send_direct_message(:'conv1', 'Marfa are 12 t.')).body = 'Marfa are 12 t.', 'expeditorul răspunde în conversație');
select as_user('b0000000-0000-0000-0000-000000000002');
select t_ok(unread_message_count() = 1, 'C1 vede răspunsul ca necitit');
select t_ok((select last_sender from my_conversations() where id = :'conv1') = :'exp', 'ultimul expeditor raportat corect');

-- XSS / validare
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, '<script>alert(1)</script>'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok <script> respins'; end $$;
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, 'click <img src=x onerror=alert(1)>'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok <img onerror> respins'; end $$;
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, repeat('a', 2001)); raise exception 'SHOULD FAIL'; exception when raise_exception or sqlstate '22023' or sqlstate '22001' then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok mesaj peste 2000 caractere respins'; end $$;
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, '   '); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok mesaj gol respins'; end $$;

-- imuabilitate
do $$ begin update conversation_messages set body = 'modificat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok mesajele nu pot fi editate'; end $$;
do $$ begin delete from conversation_messages; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok mesajele nu pot fi șterse'; end $$;

-- firme blocate
select as_user('b0000000-0000-0000-0000-000000000009');
select admin_block_company(:'c1', true, 'test mesagerie');
select t_ok((select count(*) from conversation_messages where conversation_id = :'conv1') = 2, 'adminul poate citi conversațiile (moderare)');
select as_user('b0000000-0000-0000-0000-000000000002');
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, 'salut'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok firma blocată nu poate trimite'; end $$;
do $$ begin perform start_conversation((select id from loads_public where to_city='Milano' and is_demo=false), (select id from companies_public where name='PM Expeditor SRL')); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok firma blocată nu poate porni conversații'; end $$;
select as_user('b0000000-0000-0000-0000-000000000001');
do $$ begin perform send_direct_message(current_setting('pm.conv1')::uuid, 'salut'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok nu poți scrie unei firme blocate'; end $$;
select as_user('b0000000-0000-0000-0000-000000000009'); select admin_block_company(:'c1', false, 'deblocat');

-- după atribuire: ambele părți; încărcarea nu mai e deschisă pentru alții
select as_user('b0000000-0000-0000-0000-000000000001');
select (accept_bid((select id from bids where load_id = :'l' and carrier_company_id = :'c2'))).id is not null as _a \gset
select as_user('b0000000-0000-0000-0000-000000000003');
select t_ok(start_conversation(:'l', :'exp') = :'conv2', 'după atribuire, transportatorul câștigător scrie expeditorului (aceeași conversație)');
select as_user('b0000000-0000-0000-0000-000000000004');
do $$ begin perform start_conversation((select id from loads_public where to_city='Milano' and is_demo=false), (select id from companies_public where name='PM Expeditor SRL')); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok încărcare atribuită: alți transportatori nu mai pot porni conversații'; end $$;

-- limită de ritm
select as_user('b0000000-0000-0000-0000-000000000003');
select set_config('pm.conv2', :'conv2', false) is not null as _s \gset
do $$ declare i int; begin
  for i in 1..30 loop
    begin perform send_direct_message(current_setting('pm.conv2')::uuid, 'mesaj ' || i);
    exception when sqlstate 'P0429' then raise notice 'ok limitare de ritm activă după % mesaje/minut', i - 1; return; end;
  end loop; raise exception 'FAIL fără limită de ritm';
end $$;

-- audit
reset role;
select t_ok((select count(*) from audit_log where tbl = 'conversation_messages' and op = 'INSERT') >= 4, 'mesajele private apar în jurnalul de audit');
select t_ok((select count(*) from audit_log where tbl = 'conversations' and op = 'INSERT') >= 2, 'conversațiile noi apar în jurnalul de audit');
set role authenticated;
select as_user('b0000000-0000-0000-0000-000000000004');
select t_ok((select count(*) from audit_log) = 0, 'utilizatorii obișnuiți nu citesc jurnalul de audit');
set role anon; select as_user('');
do $$ begin perform 1 from conversation_messages limit 1; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu au acces la mesaje'; end $$;
do $$ begin perform unread_message_count(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu pot apela RPC-urile de mesagerie'; end $$;
reset role;
alter table conversations enable trigger guard_conversation_anonymity;
delete from private.app_settings where key = 'anonymous_shipper';
