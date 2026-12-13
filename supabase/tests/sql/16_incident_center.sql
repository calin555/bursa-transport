\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Centrul de incidente: cine poate raporta, confidențialitate, flux, termene, contestare, scor, sancțiuni.
reset role;
-- t_err: execută SQL-ul și cere să eșueze (cu SQLSTATE dat, dacă e cazul); rulează cu rolul curent
create or replace function public.t_err(p_sql text, p_msg text, p_state text default null) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if p_state is not null and sqlstate <> p_state then raise exception 'FAIL: % (SQLSTATE % în loc de %: %)', p_msg, sqlstate, p_state, sqlerrm; end if;
    raise notice 'ok % (%)', p_msg, sqlerrm; return;
  end;
  raise exception 'FAIL: % (nu a eșuat)', p_msg;
end $$;
grant execute on function public.t_err(text, text, text) to anon, authenticated;

insert into auth.users(id, email) values
 ('a1600000-0000-0000-0000-000000000001','inc-exp@test.ro'), ('a1600000-0000-0000-0000-000000000002','inc-c1@test.ro'),
 ('a1600000-0000-0000-0000-000000000003','inc-c2@test.ro'), ('a1600000-0000-0000-0000-000000000009','inc-admin@test.ro');
update profiles set is_admin = true where id = 'a1600000-0000-0000-0000-000000000009';
set role authenticated;
select as_user('a1600000-0000-0000-0000-000000000001'); select register_company('INC Expeditor SRL','shipper','RO1601','Cluj','+40700160100','E') is not null as _r \gset
select as_user('a1600000-0000-0000-0000-000000000002'); select register_company('INC Carrier Unu SRL','carrier','RO1602','Cluj','+40700160200','C1') is not null as _r \gset
select as_user('a1600000-0000-0000-0000-000000000003'); select register_company('INC Carrier Doi SRL','carrier','RO1603','Cluj','+40700160300','C2') is not null as _r \gset
reset role; update companies set commercial_status = 'approved' where name like 'INC %'; set role authenticated;

-- comandă: expeditorul publică, C1 câștigă, cursa e livrată
select as_user('a1600000-0000-0000-0000-000000000001');
select private.my_company_id() as exp \gset
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, budget_eur, bid_mode, bid_deadline, payment_terms_days)
values (private.my_company_id(), auth.uid(), 'Huedin','RO','Linz','AT','prelata',20,950,1100,'licitatie', now() + interval '1 day', 30);
select id as l1 from loads_public where to_city = 'Linz' and from_city = 'Huedin' and created_by = auth.uid() \gset
select as_user('a1600000-0000-0000-0000-000000000002');
select private.my_company_id() as c1 \gset
select (place_bid(:'l1', 1000)).id as b1 \gset
select as_user('a1600000-0000-0000-0000-000000000003');
select private.my_company_id() as c2 \gset
select as_user('a1600000-0000-0000-0000-000000000001');
select (accept_bid(:'b1')).id is not null as _a \gset
select as_user('a1600000-0000-0000-0000-000000000002');
select set_load_status(:'l1', 'in_tranzit'); select set_load_status(:'l1', 'livrat');
select t_ok((select count(*) from jsonb_array_elements(incident_reportable_loads()) x where (x->>'load_id')::uuid = :'l1' and x->>'my_role' = 'carrier' and x->>'counterparty_cui' = 'RO1601') = 1,
            'transportatorul vede comanda în lista de comenzi raportabile, cu CUI-ul partenerului');

-- cine poate raporta
select as_user('a1600000-0000-0000-0000-000000000003');
select t_err(format($q$select report_incident(%L, 'neplata', 'Nu am primit banii pentru transport.', 'F1', current_date - 100, current_date - 70, 6000)$q$, :'l1'),
             'o firmă din afara comenzii nu poate raporta', '42501');
select t_ok((select count(*) from jsonb_array_elements(incident_reportable_loads()) x where (x->>'load_id')::uuid = :'l1') = 0, 'comanda nu apare la firme din afara ei');
select as_user('a1600000-0000-0000-0000-000000000001');
select t_err(format($q$select report_incident(%L, 'neplata', 'Expeditorul nu poate raporta neplata.', 'F1', null, current_date, 10)$q$, :'l1'),
             'incidentele de plată le raportează doar transportatorul', '42501');
select as_user('a1600000-0000-0000-0000-000000000002');
select t_err(format($q$select report_incident(%L, 'neplata', 'Lipsește numărul facturii aici.', null, null, current_date - 70, 6000)$q$, :'l1'), 'factura e obligatorie la plată');
select t_err(format($q$select report_incident(%L, 'neplata', 'scurt', 'F-100', null, current_date - 70, 6000)$q$, :'l1'), 'descrierea are minimum 20 de caractere');
select (report_incident(:'l1', 'neplata', 'Factura F-100 nu a fost plătită deși cursa a fost livrată la timp.', 'F-100', current_date - 100, current_date - 70, 6000, 0)).id as i1 \gset
select t_ok((select status = 'raportat' and reporter_cui = 'RO1602' and respondent_cui = 'RO1601' and respondent_company_id = :'exp' and ref like 'INC-%' and submitted_at is null
             from incidents where id = :'i1'), 'incident creat ca ciornă, cu ambele firme identificate prin ID și CUI');
select t_err(format($q$select report_incident(%L, 'neplata', 'Același incident raportat a doua oară.', 'F-100', null, current_date - 70, 6000)$q$, :'l1'), 'raportarea duplicată e blocată');

-- ciorna e privată
select as_user('a1600000-0000-0000-0000-000000000001');
select t_ok((select count(*) from incidents where id = :'i1') = 0, 'firma reclamată nu vede ciorna netrimisă');
select as_user('a1600000-0000-0000-0000-000000000002');
select t_err(format($q$select submit_incident(%L)$q$, :'i1'), 'nu se trimite fără dovezi');
select t_err(format($q$select add_incident_document(%L, 'factura', %L, 'f.pdf', 'application/pdf', 1000)$q$, :'i1', :'i1' || '/' || :'exp' || '/f.pdf'),
             'calea documentului trebuie să fie în folderul firmei mele');
select t_err(format($q$select add_incident_document(%L, 'factura', %L, 'f.exe', 'application/x-msdownload', 1000)$q$, :'i1', :'i1' || '/' || :'c1' || '/f.exe'), 'tipul de fișier e validat');
select (add_incident_document(:'i1', 'factura', :'i1' || '/' || :'c1' || '/f100.pdf', 'F-100.pdf', 'application/pdf', 12345, repeat('a', 64))).id is not null as _d \gset
select as_user('a1600000-0000-0000-0000-000000000003');
select t_err(format($q$select add_incident_document(%L, 'foto', %L, 'x.jpg', 'image/jpeg', 100)$q$, :'i1', :'i1' || '/' || :'c2' || '/x.jpg'), 'o firmă terță nu poate atașa documente', '42501');
select as_user('a1600000-0000-0000-0000-000000000001');
select t_err(format($q$select submit_incident(%L)$q$, :'i1'), 'doar raportorul trimite incidentul', '42501');

-- trimitere → notificare + termen 72 h
select as_user('a1600000-0000-0000-0000-000000000002');
select post_incident_message(:'i1', 'Notă de lucru scrisă pe ciornă.', 'toti') is not null as _m \gset
select (submit_incident(:'i1')).status as st \gset
select t_ok(:'st' = 'asteapta_raspuns', 'după trimitere: „Așteaptă răspuns”');
select t_ok((select abs(extract(epoch from (response_due_at - submitted_at)) - 72 * 3600) < 5 from incidents where id = :'i1'), 'termen de răspuns implicit 72 de ore');
reset role;
select t_ok((select count(*) from notifications where user_id = 'a1600000-0000-0000-0000-000000000001' and link = '#/incidente/' || :'i1') = 1, 'firma reclamată e notificată automat');
select t_ok((select count(*) from notifications where user_id = 'a1600000-0000-0000-0000-000000000009' and kind = 'incident_admin' and link = '#/incidente/' || :'i1') >= 1, 'administratorul e notificat');
set role authenticated;

-- confidențialitate
select as_user('a1600000-0000-0000-0000-000000000003');
select t_ok((select count(*) from incidents) = 0 and (select count(*) from incident_documents) = 0 and (select count(*) from incident_events) = 0
            and (select count(*) from incident_messages) = 0, 'firmele terțe nu văd nimic din incident');
set role anon; select as_user('');
select t_err('select count(*) from public.incidents', 'anonimii nu citesc incidentele', '42501');
set role authenticated;
select as_user('a1600000-0000-0000-0000-000000000001');
select t_ok((select count(*) from incidents where id = :'i1') = 1 and (select count(*) from incident_documents where incident_id = :'i1') = 1, 'firma reclamată vede incidentul și dovezile după trimitere');
select t_err('insert into public.incidents(load_id, reporter_company_id, respondent_company_id, kind, category, description) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), ''alt'', ''transport'', ''xxxxxxxxxxxxxxxxxxxxxxxxx'')',
             'scrierea directă în tabel e interzisă', '42501');
select t_ok((select count(*) from incident_analysis) = 0, 'părțile nu văd analiza automată');
select t_err(format($q$select admin_incident_analysis(%L)$q$, :'i1'), 'analiza e doar pentru administratori', '42501');
select t_err('select admin_incident_stats()', 'statisticile sunt doar pentru administratori', '42501');

-- mesagerie privată
select post_incident_message(:'i1', 'Vă rugăm să ne trimiteți CMR-ul semnat.', 'toti') is not null as _m \gset
select post_incident_message(:'i1', 'Pentru administrator: avem o înțelegere verbală.', 'admin') is not null as _m \gset
select t_err(format($q$select post_incident_message(%L, 'x', 'raportor')$q$, :'i1'), 'părțile nu pot trimite mesaje „doar raportorului”');
select as_user('a1600000-0000-0000-0000-000000000009');
select post_incident_message(:'i1', 'Notă doar pentru firma reclamată.', 'reclamat') is not null as _m \gset
select as_user('a1600000-0000-0000-0000-000000000002');
select t_ok((select count(*) from incident_messages where incident_id = :'i1') = 2, 'raportorul vede doar mesajele comune (nu pe cele către admin sau către cealaltă parte)');
select as_user('a1600000-0000-0000-0000-000000000001');
select t_ok((select count(*) from incident_messages where incident_id = :'i1') = 3, 'firma reclamată vede mesajele comune, pe ale ei către admin și pe cele adresate ei');
select t_ok((select count(*) from incident_messages where body like 'Notă de lucru%') = 0, 'mesajele scrise pe ciornă nu ajung la firma reclamată');
select t_err('select reported_by from public.incidents', 'ID-urile utilizatorilor celeilalte firme nu sunt expuse', '42501');
select t_err('select author_user from public.incident_messages', 'nici autorul mesajelor', '42501');

-- răspuns (contestare cu dovezi)
select t_err(format($q$select respond_incident(%L, 'platit', 'Am plătit integral factura.')$q$, :'i1'), '„am plătit” cere dovada plății');
select (add_incident_document(:'i1', 'contract', :'i1' || '/' || :'exp' || '/contract.pdf', 'contract.pdf', 'application/pdf', 2000)).id is not null as _d \gset
select (respond_incident(:'i1', 'contest', 'Prețul agreat a fost 1000 €, nu 6000 €. Vezi contractul atașat.')).status as st \gset
select t_ok(:'st' = 'contestat', 'contestarea trece incidentul în „Contestat”');
select as_user('a1600000-0000-0000-0000-000000000002');
select t_err(format($q$select respond_incident(%L, 'contest', 'Raportorul nu poate răspunde.')$q$, :'i1'), 'doar firma reclamată răspunde', '42501');

-- analiză automată (administrator): semnalează, nu decide
select as_user('a1600000-0000-0000-0000-000000000009');
select admin_incident_analysis(:'i1') as an \gset
select t_ok((:'an'::jsonb->>'zile_intarziere')::int = 70 and (:'an'::jsonb->>'suma_restanta')::numeric = 6000, 'zilele de întârziere și suma restantă calculate automat');
select t_ok(:'an'::jsonb->'constatari' @> '[{"cod":"suma_diferita"}]' and :'an'::jsonb->'constatari' @> '[{"cod":"fara_cmr"}]', 'neconcordanțe semnalate: sumă diferită de comandă, CMR lipsă');
select t_ok(:'an'::jsonb->>'avertisment' like '%Nu stabilește vinovăția%', 'analiza declară că nu stabilește vinovăția');
select t_ok((select status from incidents where id = :'i1') = 'contestat', 'analiza nu schimbă starea incidentului');

-- decizie administrator
select t_err(format($q$select admin_incident_set_status(%L, 'confirmat', 'ok')$q$, :'i1'), 'confirmarea cere motivare');
select (admin_incident_set_status(:'i1', 'in_mediere', null)).status as st \gset
select (admin_incident_set_status(:'i1', 'confirmat', 'Factura și CMR-ul ulterior confirmă transportul; suplimentul e documentat.')).status as st \gset
select t_ok(:'st' = 'confirmat', 'administratorul confirmă');
select t_ok((select confirmed_at is not null and appeal_until > now() + interval '6 days' and decision = 'confirmat' from incidents where id = :'i1'), 'confirmare cu termen de contestare de 7 zile');
select t_ok((select count(*) from company_sanctions where company_id = :'exp' and level = 'avertisment' and status = 'activa') = 1, 'avertisment aplicat automat');
select t_ok((select count(*) from company_sanctions where company_id = :'exp' and level = 'restrictie_publicare' and status = 'propusa') = 1, 'restricția (≥ 5000 € restanți) e doar PROPUSĂ');
select t_ok((select count(*) from company_sanctions where company_id = :'exp' and level = 'suspendare') = 0, 'fără suspendare la un singur incident sub 20 000 €');

-- scor de încredere: public, transparent, fără detalii confidențiale
set role anon; select as_user('');
select company_trust(:'exp') as tr \gset
select t_ok((:'tr'::jsonb->>'scor')::int = 70 and :'tr'::jsonb->>'nivel' = 'atentie' and (:'tr'::jsonb->>'incidente_plata_confirmate_nerezolvate')::int = 1,
            'scor = 100 − 20 (plată confirmată) − 10 (peste 60 de zile) = 70, „atenție”');
select t_ok(:'tr'::jsonb ? 'formula' and not (:'tr'::jsonb::text like '%6000%') and not (:'tr'::jsonb::text like '%RO1602%') and not (:'tr'::jsonb::text like '%F-100%'),
            'scorul public include formula, fără sume, parteneri sau facturi');
select t_ok((company_trust(:'c2')->>'nivel') = 'insuficient' and company_trust(:'c2')->'scor' = 'null'::jsonb, 'fără istoric: „insuficient”, nu un scor inventat');
set role authenticated;

-- restricție aprobată de om → se aplică
select as_user('a1600000-0000-0000-0000-000000000001');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline)
values (private.my_company_id(), auth.uid(), 'Huedin','RO','Graz','AT','prelata',5,800,'licitatie', now() + interval '1 day');
select t_ok(true, 'cât timp restricția e doar propusă, expeditorul poate publica');
select t_ok((select count(*) from company_sanctions where company_id = :'exp') = 2 and (select count(*) from company_sanctions where company_id = :'c1') = 0, 'firma își vede doar propriile sancțiuni');
select as_user('a1600000-0000-0000-0000-000000000009');
select id as s1 from company_sanctions where company_id = :'exp' and level = 'restrictie_publicare' \gset
select t_err(format($q$select admin_decide_sanction(%L, true, 'ok')$q$, :'s1'), 'aprobarea cere motivare');
select (admin_decide_sanction(:'s1', true, 'Restanță confirmată de 6000 €, neachitată.')).status as st \gset
select t_ok(:'st' = 'activa', 'restricția e activă după aprobare');
select as_user('a1600000-0000-0000-0000-000000000001');
select t_err($q$insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline)
  values (private.my_company_id(), auth.uid(), 'Huedin','RO','Wels','AT','prelata',5,800,'licitatie', now() + interval '1 day')$q$, 'restricția de publicare se aplică', '42501');
select t_ok((select count(*) from incident_events where incident_id = :'i1' and event like 'sanctiune%') = 0, 'evenimentele interne (sancțiuni) nu apar părților');

-- contestarea deciziei (o singură dată)
select t_err(format($q$select appeal_incident_decision(%L, 'nu')$q$, :'i1'), 'contestația cere motivare');
select (appeal_incident_decision(:'i1', 'Avem dovada că suplimentul nu a fost agreat; atașăm corespondența.')).status as st \gset
select t_ok(:'st' = 'contestat', 'decizia contestată → „Contestat”');
select as_user('a1600000-0000-0000-0000-000000000009');
select (admin_incident_set_status(:'i1', 'confirmat', 'Reanalizat: corespondența confirmă suplimentul agreat.')).status as st \gset
select as_user('a1600000-0000-0000-0000-000000000001');
select t_err(format($q$select appeal_incident_decision(%L, 'A doua contestație nu este permisă de reguli.')$q$, :'i1'), 'a doua contestație e blocată');
select request_incident_correction(:'i1', 'Data facturii este greșită, corect: 10 a lunii.');
select t_ok((select count(*) from incident_events where incident_id = :'i1' and event = 'cerere_corectare' and details = '{}') = 1, 'cererea de corectare intră în istoric (fără text)');
select as_user('a1600000-0000-0000-0000-000000000002');
select t_ok((select count(*) from incident_messages where body like 'Cerere de corectare%') = 0 and (select count(*) from incident_events where details::text like '%Data facturii%') = 0, 'textul cererii de corectare nu ajunge la cealaltă parte');
select as_user('a1600000-0000-0000-0000-000000000009');
select t_ok((select count(*) from company_sanctions where incident_id = :'i1' and level = 'avertisment') = 1, 'reconfirmarea nu dublează avertismentul');

-- recuperare + rezolvare de către raportor → restricția se ridică automat
select as_user('a1600000-0000-0000-0000-000000000009');
select (admin_incident_set_status(:'i1', 'in_recuperare', 'Dosar trimis partenerului de recuperare.')).status as st \gset
select t_ok(:'st' = 'in_recuperare', '„În recuperare” pentru incident confirmat');
select as_user('a1600000-0000-0000-0000-000000000002');
select t_err(format($q$select log_incident_action(%L, 'export_dosar')$q$, gen_random_uuid()), 'jurnalizare doar pe incidente proprii');
select log_incident_action(:'i1', 'notificare_plata_pdf');
select (reporter_close_incident(:'i1', 'rezolvat', 'Am încasat integral.')).status as st \gset
select t_ok(:'st' = 'rezolvat', 'raportorul marchează rezolvat');
select as_user('a1600000-0000-0000-0000-000000000001');
select t_err(format($q$select log_incident_action(%L, 'notificare_plata_pdf')$q$, :'i1'), 'firma reclamată nu generează notificarea de plată', '42501');
select t_ok((select status from company_sanctions where id = :'s1') = 'ridicata', 'restricția se ridică automat după rezolvare');
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, bid_deadline)
values (private.my_company_id(), auth.uid(), 'Huedin','RO','Wels','AT','prelata',5,800,'licitatie', now() + interval '1 day');
select id as l3 from loads_public where to_city = 'Wels' and created_by = auth.uid() \gset
select t_ok((company_trust(:'exp')->>'scor')::int = 94 and company_trust(:'exp')->>'nivel' = 'bun', 'după rezolvare scorul revine (100 − 6 = 94, „bun”)');
select t_ok((select count(*) from incident_events where incident_id = :'i1') >= 10, 'istoricul complet e păstrat');

-- incident de transport raportat de expeditor; termenul expiră → „În verificare”, NU confirmare automată
select (report_incident(:'l1', 'documente_lipsa', 'Transportatorul nu a trimis CMR-ul original după livrare.')).id as i2 \gset
select (add_incident_document(:'i2', 'corespondenta', :'i2' || '/' || :'exp' || '/mail.png', 'mail.png', 'image/png', 500, repeat('a', 64))).id is not null as _d \gset
select (submit_incident(:'i2')).status as st \gset
reset role;
update incidents set response_due_at = now() + interval '2 hours' where id = :'i2';
select private.incident_deadlines() as n0 \gset
select t_ok(:n0 = 0 and (select count(*) from notifications where dedupe_key like 'inc_reminder:' || :'i2' || '%') = 1, 'reamintire cu < 24 h înainte de termen');
update incidents set response_due_at = now() - interval '1 minute' where id = :'i2';
select private.incident_deadlines() as n1 \gset
select t_ok(:n1 = 1 and (select status = 'in_verificare' and confirmed_at is null from incidents where id = :'i2'), 'termen expirat → „În verificare”, fără confirmare automată');
select t_err('update public.incident_events set event = ''x''', 'istoricul este imuabil', '42501');
set role authenticated;
select as_user('a1600000-0000-0000-0000-000000000009');
select admin_incident_analysis(:'i2') as an2 \gset
select t_ok(:'an2'::jsonb->'duplicate' @> '[{"motiv":"aceeași cursă"}]' and :'an2'::jsonb->'duplicate' @> '[{"motiv":"același document atașat"}]', 'detectare duplicate: aceeași cursă / același document');
select (admin_set_incident_deadline(:'i2', 96)).response_hours = 96 as _h \gset
select t_err(format($q$select admin_set_incident_deadline(%L, 2)$q$, :'i2'), 'termen configurabil, dar între 24 și 720 de ore');
select (admin_incident_settings(48, 10))->>'response_hours' = '48' as _s \gset
select t_ok((admin_incident_stats()->'setari'->>'response_hours')::int = 48, 'termenul implicit e configurabil');
select admin_incident_settings(72, 7) is not null as _s \gset
select t_ok((admin_incident_stats()->'pe_stare'->>'in_verificare')::int >= 1 and admin_incident_stats() ? 'top_firme', 'statistici pentru administrator');

-- restricție de licitare manuală + suspendare (doar de un om)
select (admin_add_sanction(:'c1', 'restrictie_licitare', 'Test: neprezentări repetate, verificate manual.')).id as s2 \gset
select as_user('a1600000-0000-0000-0000-000000000002');
select t_err(format($q$select place_bid(%L, 700)$q$, :'l3'), 'restricția de licitare se aplică', '42501');
select as_user('a1600000-0000-0000-0000-000000000009');
select (admin_lift_sanction(:'s2', 'Ridicată după clarificare.')).status = 'ridicata' as _l \gset
select as_user('a1600000-0000-0000-0000-000000000002');
select (place_bid(:'l3', 700)).id is not null as _b \gset
select t_ok(true, 'după ridicare se poate licita din nou');
select t_err(format($q$select admin_add_sanction(%L, 'suspendare', 'Încercare fără drept de administrator.')$q$, :'exp'), 'doar administratorii sancționează', '42501');
select as_user('a1600000-0000-0000-0000-000000000009');
select (admin_add_sanction(:'c2', 'suspendare', 'Test: caz grav, aprobat de administrator.')).id as s3 \gset
reset role;
select t_ok((select commercial_status from companies where id = :'c2') = 'suspended', 'suspendarea aprobată de om suspendă contul');
set role authenticated;
select as_user('a1600000-0000-0000-0000-000000000009');
select (admin_lift_sanction(:'s3', 'Ridicată – test.')).status = 'ridicata' as _l \gset
reset role;
select t_ok((select commercial_status from companies where id = :'c2') = 'approved', 'ridicarea suspendării reactivează contul');
select t_ok((select count(*) from audit_log where tbl = 'incidents' and row_id = :'i1') >= 5, 'modificările sunt în jurnalul de audit');
