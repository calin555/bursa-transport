\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Înregistrare în 3 etape: validări, blocarea acțiunilor până la aprobare, auto-aprobare doar cu verificări reale,
-- revendicări/duplicate, step-up, IBAN, plăți blocate, documente expirate, GDPR, RLS
select t_ok(private.ro_cui_valid('14399840') and private.ro_cui_valid('RO14399840') and not private.ro_cui_valid('14399841'), 'CUI RO: cifra de control verificată');
select t_ok(private.iban_valid('RO49AAAA1B31007593840000') and private.iban_valid('DE89 3704 0044 0532 0130 00') and not private.iban_valid('RO49AAAA1B31007593840001') and not private.iban_valid('RO49AAAA1B3100759384'), 'IBAN: format + mod 97');
select t_ok((select count(*) from companies where is_demo and commercial_status <> 'approved') = 0, 'firmele demo rămân activate (datele demo funcționează)');

insert into auth.users(id, email) values
 ('c0000000-0000-0000-0000-000000000001','q1@firma-test.ro'), ('c0000000-0000-0000-0000-000000000002','q2@test.ro'),
 ('c0000000-0000-0000-0000-000000000003','q3@test.ro'), ('c0000000-0000-0000-0000-000000000004','q4@test.ro'),
 ('c0000000-0000-0000-0000-000000000005','q5@firma-test.ro'), ('c0000000-0000-0000-0000-000000000009','qadmin@test.ro');
update profiles set is_admin = true where id = 'c0000000-0000-0000-0000-000000000009';
set role authenticated;

-- ---------- etapa 1 ----------
select as_user('c0000000-0000-0000-0000-000000000001');
do $$ begin perform register_company_quick('carrier','RO','44770011','Trans Q1 SRL','Ion','Popescu','+40 722 000 001','2026-12-05'); raise exception 'SHOULD FAIL';
  exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok CUI cu cifră de control greșită refuzat'; end $$;
do $$ begin perform register_company_quick('carrier','RO','44770010','Trans Q1 SRL','Ion','Popescu','+40 722 000 001','2020-01-01'); raise exception 'SHOULD FAIL';
  exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok fără acceptarea termenilor (versiunea curentă) refuzat'; end $$;
do $$ begin perform register_company_quick('carrier','RO','44770010','<script>x</script>','Ion','Popescu','+40 722 000 001','2026-12-05'); raise exception 'SHOULD FAIL';
  exception when sqlstate '22023' then raise notice 'ok XSS în denumire refuzat'; end $$;
select t_ok((register_company_quick('carrier','RO','RO 44770010','Trans Q1 SRL','Ion','Popescu','+40 722 000 001','2026-12-05',
  '{"official_name":"TRANS Q1 SRL","reg_com":"J12/1/2020","address":"Cluj","evil":"x"}', repeat('a', 64), 'test-agent'))->>'status' = 'created', 'înregistrare rapidă: firmă creată');
select t_ok((select c->>'commercial_status' = 'none' and c->>'cui' = '44770010' and c->>'reg_com' = 'J12/1/2020' and not (c->'legal_data' ? 'evil') from (select my_onboarding()->'company' c) x), 'starea inițială „none”, CUI normalizat, doar câmpuri juridice permise');
select t_ok((select count(*) from consents where user_id = auth.uid()) = 2, 'consimțăminte salvate (termeni + confidențialitate, cu versiune și oră)');
select t_ok((select first_name = 'Ion' and terms_version = '2026-12-05' from profiles where id = auth.uid()), 'profil completat');
select private.my_company_id() as q1 \gset
select t_ok((select jsonb_agg(s->>'key') from jsonb_array_elements(my_onboarding()->'steps') s where (s->>'required')::boolean) ?& array['email','registry','representative','representation','licence','cmr'], 'transportator RO: licență + CMR obligatorii');
select t_ok((select s->>'status' from jsonb_array_elements(my_onboarding()->'steps') s where s->>'key' = 'phone') = 'neconfigurat', 'telefon: „neconfigurat” (fără furnizor SMS), niciodată verificat');
do $$ begin perform register_company_quick('carrier','RO','44770028','A doua SRL','Ion','Popescu','+40 722 000 009','2026-12-05'); raise exception 'SHOULD FAIL';
  exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok un cont = o singură firmă'; end $$;

select as_user('c0000000-0000-0000-0000-000000000002');
select t_ok((register_company_quick('shipper','RO','44770028','Exp Q2 SRL','Ana','Ionescu','+40 722 000 002','2026-12-05'))->>'status' = 'created', 'expeditor înregistrat');
select private.my_company_id() as q2 \gset
select t_ok(not exists (select 1 from jsonb_array_elements(my_onboarding()->'steps') s where s->>'key' in ('licence','cmr') and (s->>'required')::boolean), 'expeditor: fără licență/CMR');
-- ---------- blocare înainte de aprobare ----------
do $$ begin insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline)
  values (private.my_company_id(), auth.uid(), 'Cluj','RO','Wien','AT','prelata',800,900,'licitatie', now() + interval '1 hour'); raise exception 'SHOULD FAIL';
  exception when sqlstate 'P0403' then raise notice 'ok expeditor neactivat nu poate publica'; end $$;

select as_user('c0000000-0000-0000-0000-000000000003');
select t_ok((register_company_quick('forwarder','RO','44770036','Expediții Q3 SRL','Dan','Pop','+40 722 000 003','2026-12-05'))->>'status' = 'created', 'casă de expediții înregistrată');
select t_ok((select jsonb_agg(s->>'key') from jsonb_array_elements(my_onboarding()->'steps') s where (s->>'required')::boolean) ? 'licence'
        and not ((select jsonb_agg(s->>'key') from jsonb_array_elements(my_onboarding()->'steps') s where (s->>'required')::boolean) ? 'cmr'), 'casă de expediții RO: licență de intermediere, fără CMR');
select t_ok(private.my_company_type() = 'both', 'casa de expediții are ambele capabilități (publică și licitează)');

-- adminul aprobă expeditorul Q2 (aprobare manuală)
select as_user('c0000000-0000-0000-0000-000000000002');
do $$ begin perform admin_set_commercial_status(private.my_company_id(), 'approved', 'eu'); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok non-adminul nu se poate aproba singur'; end $$;
select as_user('c0000000-0000-0000-0000-000000000009');
select admin_set_commercial_status(:'q2', 'approved', 'documente verificate manual');
select as_user('c0000000-0000-0000-0000-000000000002');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, phone, contact_name)
  values (private.my_company_id(), auth.uid(), 'Cluj','RO','Wien','AT','prelata',800,900,'licitatie', now() + interval '1 hour', '+40 733 333 333', 'Ana');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, distance_km, bid_mode, phone, contact_name)
  values (private.my_company_id(), auth.uid(), 'Cluj','RO','Graz','AT','prelata',800,'contact', '+40 744 444 444', 'Ana');
select t_ok((select count(*) from loads_public where created_by = auth.uid()) = 2, 'după aprobarea adminului expeditorul publică');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'commercial_approved') = 1, 'notificare în aplicație la aprobare');
select id as lw from loads_public where to_city = 'Wien' and created_by = auth.uid() \gset
select id as lg from loads_public where to_city = 'Graz' and created_by = auth.uid() \gset
select set_config('q.shipper', private.my_company_id()::text, false) is not null as _s \gset

select as_user('c0000000-0000-0000-0000-000000000001');
select set_config('q.lw', :'lw', false) is not null as _s \gset
do $$ begin perform place_bid(current_setting('q.lw')::uuid, 850); raise exception 'SHOULD FAIL'; exception when sqlstate 'P0403' then raise notice 'ok transportator neactivat nu poate licita'; end $$;
do $$ begin perform set_proxy_bid(current_setting('q.lw')::uuid, 700); raise exception 'SHOULD FAIL'; exception when sqlstate 'P0403' then raise notice 'ok nici licitare automată'; end $$;
do $$ begin insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type) values (private.my_company_id(), auth.uid(), 'Cluj', 'RO', 'prelata'); raise exception 'SHOULD FAIL';
  exception when sqlstate 'P0403' then raise notice 'ok nu poate publica camioane'; end $$;
do $$ begin insert into messages(load_id, company_id, author_id, body) values (current_setting('q.lw')::uuid, private.my_company_id(), auth.uid(), 'salut'); raise exception 'SHOULD FAIL';
  exception when sqlstate 'P0403' then raise notice 'ok nu poate pune întrebări (contact)'; end $$;
do $$ begin perform start_conversation(current_setting('q.lw')::uuid, current_setting('q.shipper')::uuid, 'salut'); raise exception 'SHOULD FAIL';
  exception when sqlstate 'P0403' or insufficient_privilege then raise notice 'ok nu poate trimite mesaje private'; end $$;
select t_ok((select count(*) from load_contact(:'lg')) = 0, 'contactul anunțurilor „doar contact” e ascuns înainte de aprobare');

-- ---------- etapa 2: email + verificări → auto-aprobare ----------
select t_ok(request_commercial_activation() = 'pending', 'cererea de activare: în așteptare (verificări lipsă)');
select as_claims('{"amr":[{"method":"password","timestamp":1}]}');
select t_ok(not mark_email_verified(), 'emailul NU se confirmă dintr-o sesiune cu parolă');
select as_claims(jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method','otp','timestamp', extract(epoch from now())::bigint))));
select t_ok(mark_email_verified(), 'emailul se confirmă dintr-o sesiune deschisă cu link/cod pe email');
select t_ok(not mark_phone_verified(), 'telefonul nu se poate marca verificat fără confirmarea SMS din Supabase Auth');
reset role;
insert into company_verifications(company_id, kind, status, method, source, checked_at, summary) values
 (:'q1', 'cui_anaf', 'verified', 'automatic', 'test', now(), '{"official_name":"TRANS Q1 SRL"}'),
 (:'q1', 'representative_id', 'verified', 'manual', 'test', now(), '{}'),
 (:'q1', 'representation_right', 'verified', 'manual', 'test', now(), '{}'),
 (:'q1', 'arr_license', 'verified', 'manual', 'test', now(), '{}');
select t_ok((select commercial_status = 'pending' from companies where id = :'q1'), 'fără CMR verificat: încă neaprobat');
insert into company_verifications(company_id, kind, status, method, source, checked_at, valid_until, limit_eur) values (:'q1', 'cmr_insurance', 'verified', 'manual', 'test', now(), current_date + 200, 100000);
select t_ok((select commercial_status = 'approved' and commercial_decided_by is null from companies where id = :'q1'), 'toate verificările obligatorii confirmate → aprobare automată');
select t_ok((select count(*) from email_outbox where user_id = 'c0000000-0000-0000-0000-000000000001' and status = 'neconfigurat') >= 1, 'emailul de aprobare e pus în coadă ca „neconfigurat” (fără furnizor)');
set role authenticated;
select t_ok((place_bid(:'lw', 850)).price_eur = 850, 'după aprobare transportatorul licitează');
select t_ok((select count(*) from load_contact(:'lg')) = 1, 'după aprobare vede contactul anunțurilor „doar contact”');

-- ---------- revendicare CUI / duplicate ----------
select as_user('c0000000-0000-0000-0000-000000000004');
select t_ok((register_company_quick('carrier','RO','44770010','Clona Q1 SRL','Vasile','Rus','+40 722 000 001','2026-12-05', '{}', repeat('a', 64)))->>'status' = 'claim_review', 'același CUI de la alt utilizator → revendicare în revizuire, nu firmă nouă');
select t_ok(private.my_company_id() is null and (my_onboarding()->'claim'->>'status') = 'review', 'utilizatorul vede revendicarea în revizuire');
select as_user('c0000000-0000-0000-0000-000000000005');
select t_ok((register_company_quick('shipper','RO','44770044','Alt Q5 SRL','Mara','Lup','+40 722 000 001','2026-12-05', '{}', repeat('a', 64)))->>'status' = 'created', 'firmă cu telefon și dispozitiv deja folosite: creată, dar semnalată');
reset role;
select t_ok((select count(*) from fraud_signals where kind = 'cui_claimed_by_other_user' and company_id = :'q1' and severity = 2) = 1, 'semnal: CUI revendicat de alt utilizator');
select t_ok((select array_agg(kind order by kind) from fraud_signals where company_id = (select company_id from profiles where id = 'c0000000-0000-0000-0000-000000000005')) @> array['duplicate_phone','shared_device','shared_email_domain'], 'semnale: telefon duplicat, dispozitiv comun, domeniu de email comun');
select t_ok((select risk_score from companies where id = (select company_id from profiles where id = 'c0000000-0000-0000-0000-000000000005')) >= 75, 'scorul de risc crește cu semnalele deschise');
set role authenticated;
select as_user('c0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from fraud_signals) = 0 and (select count(*) from device_fingerprints) = 0 and (select count(*) from company_claims) = 0, 'utilizatorii obișnuiți nu văd semnalele, amprentele sau revendicările altora');
select as_user('c0000000-0000-0000-0000-000000000009');
select t_ok(jsonb_array_length(admin_onboarding_queue()->'claims') >= 1 and jsonb_array_length(admin_onboarding_queue()->'signals') >= 4, 'adminul vede cozile (revendicări, semnale)');
select admin_resolve_claim((select id from company_claims where user_id = 'c0000000-0000-0000-0000-000000000004'), false, 'nu e reprezentantul firmei');
select t_ok((select status = 'rejected' from company_claims where user_id = 'c0000000-0000-0000-0000-000000000004'), 'adminul respinge revendicarea');

-- suspendare
select admin_set_commercial_status(:'q1', 'suspended', 'verificare suplimentară');
select t_ok((select count(*) from bids where carrier_company_id = :'q1' and status = 'activa') = 0, 'suspendare: ofertele active se retrag');
select as_user('c0000000-0000-0000-0000-000000000001');
do $$ begin perform place_bid(current_setting('q.lw')::uuid, 840); raise exception 'SHOULD FAIL'; exception when sqlstate 'P0403' then raise notice 'ok firma suspendată nu mai poate licita'; end $$;
select as_user('c0000000-0000-0000-0000-000000000009'); select admin_set_commercial_status(:'q1', 'approved', 'ok');

-- ---------- etapa 3: IBAN + step-up + plăți ----------
select as_user('c0000000-0000-0000-0000-000000000001');
select as_claims('{"amr":[{"method":"password","timestamp":1}]}');
do $$ begin perform set_company_iban('RO49AAAA1B31007593840000', 'TRANS Q1 SRL'); raise exception 'SHOULD FAIL'; exception when sqlstate 'P0401' then raise notice 'ok IBAN cere autentificare recentă (step-up)'; end $$;
select as_claims(jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method','password','timestamp', extract(epoch from now())::bigint))));
do $$ begin perform set_company_iban('RO49AAAA1B31007593840001', 'TRANS Q1 SRL'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok IBAN cu cifre de control greșite refuzat'; end $$;
select t_ok((set_company_iban('ro49 aaaa 1b31 0075 9384 0000', 'TRANS Q1 SRL'))->>'status' = 'neverificat', 'IBAN salvat ca „neverificat” (fără serviciu autorizat)');
select t_ok((set_company_iban('DE89370400440532013000', 'TRANS Q1 SRL'))->>'status' = 'neverificat', 'schimbarea IBAN-ului: cont nou neverificat');
select t_ok((select count(*) from company_bank_accounts where company_id = :'q1' and status = 'inlocuit') = 1 and (select count(*) from company_bank_accounts where company_id = :'q1' and status <> 'inlocuit') = 1, 'contul vechi marcat „înlocuit”, un singur cont activ');
select t_ok((select count(*) from notifications where user_id = auth.uid() and kind = 'iban_changed') = 1, 'notificare la schimbarea IBAN-ului');
do $$ begin perform request_verification('iban_holder', '{"x":"y"}'); raise exception 'SHOULD FAIL'; exception when raise_exception then if sqlerrm like 'SHOULD%' then raise; end if; raise notice 'ok titularul IBAN nu se poate „verifica” manual'; end $$;
do $$ begin update company_bank_accounts set status = 'verificat'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok utilizatorul nu își poate marca IBAN-ul verificat'; end $$;
reset role;
do $$ begin insert into payouts(company_id, bank_account_id, amount_eur) select company_id, id, 100 from company_bank_accounts where status = 'neverificat' limit 1; raise exception 'SHOULD FAIL';
  exception when insufficient_privilege then raise notice 'ok plată blocată către IBAN neverificat (chiar și pentru service role)'; end $$;
select t_ok((select count(*) from fraud_signals where kind = 'iban_changed' and company_id = :'q1') = 1 and (select count(*) from audit_log where tbl = 'company_bank_accounts') >= 3, 'schimbarea IBAN: semnal + jurnal de audit');
set role authenticated;
-- datele firmei: step-up
select as_claims('{"amr":[{"method":"password","timestamp":1}]}');
do $$ begin update companies set phone = '+40 799 999 999' where id = private.my_company_id(); raise exception 'SHOULD FAIL'; exception when sqlstate 'P0401' then raise notice 'ok schimbarea telefonului firmei cere step-up'; end $$;
select as_claims(jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method','otp','timestamp', extract(epoch from now())::bigint))));
update companies set phone = '+40 799 999 999' where id = private.my_company_id();
reset role;
select t_ok((select phone = '+40 799 999 999' from companies where id = :'q1') and (select count(*) from fraud_signals where company_id = :'q1' and kind = 'company_phone_changed') = 1, 'cu autentificare recentă se poate modifica (semnal de risc înregistrat)');
set role authenticated;

-- ---------- ciornă ----------
select save_onboarding_draft('cmr', '{"policy":"ABC123","limit":"100000"}') is not null as _d \gset
select t_ok((my_onboarding()->'draft'->'data'->>'policy') = 'ABC123', 'progresul se salvează pe server și se reia');
do $$ begin perform save_onboarding_draft('cmr', '{"policy":"<script>x</script>"}'); raise exception 'SHOULD FAIL'; exception when sqlstate '22023' then raise notice 'ok XSS în ciornă refuzat'; end $$;
select as_user('c0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from onboarding_drafts) = 0 and (select count(*) from company_bank_accounts) = 0 and (select count(*) from notifications where user_id <> auth.uid()) = 0, 'ciornele, IBAN-urile și notificările altora sunt invizibile');

-- ---------- documente expirate ----------
reset role;
update company_verifications set valid_until = current_date - 1 where company_id = :'q1' and kind = 'cmr_insurance';
select t_ok(private.expire_verifications() >= 1, 'jobul zilnic marchează documentele expirate');
select t_ok(private.step_status(:'q1', 'cmr') = 'expired' and (select count(*) from fraud_signals where company_id = :'q1' and kind = 'document_expired') = 1
        and (select count(*) from notifications where user_id = 'c0000000-0000-0000-0000-000000000001' and kind = 'document_expired') = 1, 'document expirat: stare, semnal, notificare');

-- ---------- drept de reprezentare automat (PFA din răspunsul ANAF) ----------
insert into auth.users(id, email) values ('c0000000-0000-0000-0000-000000000006','pfa@test.ro');
set role authenticated; select as_user('c0000000-0000-0000-0000-000000000006');
select (register_company_quick('carrier','RO','44770052','POPA MIHAI PFA','Mihai','Popa','+40 722 000 006','2026-12-05'))->>'status' as _p \gset
select private.my_company_id() as q6 \gset
reset role;
insert into company_verifications(company_id, kind, status, method, source, checked_at, summary, raw) values
 (:'q6', 'cui_anaf', 'verified', 'automatic', 'test', now(), '{"official_name":"POPA MIHAI PFA"}', '{"found":[{"date_generale":{"forma_organizare":"PERSOANA FIZICA AUTORIZATA"}}]}');
select t_ok(private.step_status(:'q6', 'representation') = 'missing', 'fără identitate verificată: dreptul de reprezentare nu se acordă');
insert into company_verifications(company_id, kind, status, method, source, checked_at) values (:'q6', 'representative_id', 'verified', 'manual', 'test', now());
select t_ok(private.step_status(:'q6', 'representation') = 'verified', 'PFA: titularul din ANAF + identitate verificată → drept de reprezentare automat');
select t_ok(private.step_status(:'q1', 'representation') = 'verified' and private.step_status(:'q2', 'representation') = 'missing', 'SRL: fără acordare automată (cere document)');

-- ---------- GDPR ----------
set role authenticated; select as_user('c0000000-0000-0000-0000-000000000001');
select t_ok((my_data_export()) ?& array['cont','profil','consimtaminte','firma','cont_bancar'] and not ((my_data_export())->'profil' ? 'is_admin'), 'export de date personale');
select t_ok(request_gdpr('delete', 'vreau ștergerea contului') is not null, 'cerere de ștergere înregistrată');
select as_user('c0000000-0000-0000-0000-000000000002');
select t_ok((select count(*) from gdpr_requests) = 0, 'cererile GDPR ale altora sunt invizibile');
set role anon; select as_user('');
do $$ begin perform my_onboarding(); raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu pot apela RPC-urile de înregistrare'; end $$;
reset role;

-- ---------- contactele camioanelor + coada admin + GDPR ----------
reset role;
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, phone, contact_name)
  values (:'q1', 'c0000000-0000-0000-0000-000000000001', 'Cluj', 'RO', 'prelata', '+40 755 555 555', 'Ion');
select id as tq from trucks where carrier_company_id = :'q1' \gset
set role anon; select as_user('');
do $$ begin perform phone from trucks limit 1; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok anonimii nu pot citi telefonul camioanelor'; end $$;
select t_ok((select count(*) from trucks where id = :'tq') = 1, 'anunțul camionului rămâne public (fără contact)');
set role authenticated;
select as_user('c0000000-0000-0000-0000-000000000005');
select t_ok((select count(*) from truck_contacts(array[:'tq'::uuid])) = 0, 'firmă neactivată: contactul camionului ascuns');
select as_user('c0000000-0000-0000-0000-000000000002');
select t_ok((select phone from truck_contacts(array[:'tq'::uuid])) = '+40 755 555 555', 'firmă activată: vede contactul camionului');
select as_user('c0000000-0000-0000-0000-000000000009');
select t_ok(jsonb_array_length(admin_onboarding_queue()->'pending') >= 2 and jsonb_array_length(admin_onboarding_queue()->'gdpr') = 1, 'coada admin: firme neactivate + cereri GDPR');
select admin_resolve_gdpr((select id from gdpr_requests limit 1), 'done', 'șters');
select t_ok((select status = 'done' from gdpr_requests limit 1), 'adminul închide cererea GDPR');
reset role;

-- ---------- ștergerea contului (GDPR) nu e blocată de consimțăminte ----------
reset role;
insert into auth.users(id, email) values ('c0000000-0000-0000-0000-0000000000d1', 'del@example.com');
insert into consents(user_id, kind, version, accepted) values ('c0000000-0000-0000-0000-0000000000d1', 'terms', '2026-12-05', true);
insert into fraud_signals(company_id, kind, resolved_by) values (:'q1', 'test_delete', 'c0000000-0000-0000-0000-0000000000d1');
do $$ begin update consents set accepted = false where user_id = 'c0000000-0000-0000-0000-0000000000d1'; raise exception 'SHOULD FAIL'; exception when insufficient_privilege then raise notice 'ok consimțămintele rămân imuabile'; end $$;
delete from auth.users where id = 'c0000000-0000-0000-0000-0000000000d1';
select t_ok((select count(*) from consents where user_id = 'c0000000-0000-0000-0000-0000000000d1') = 0
  and (select resolved_by is null from fraud_signals where kind = 'test_delete'), 'ștergerea contului: consimțămintele dispar în cascadă, „rezolvat de” devine null');
