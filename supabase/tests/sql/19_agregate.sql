\set ON_ERROR_STOP 1
-- CargoBursa Agregate: flux complet (cerere → ofertă → acceptare → transport → livrare → recenzie), confidențialitate, roluri, plăți, GDPR.
reset role;
create or replace function public.t_err(p_sql text, p_msg text, p_state text default null) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if p_state is not null and sqlstate <> p_state then raise exception 'FAIL: % (SQLSTATE % în loc de %: %)', p_msg, sqlstate, p_state, sqlerrm; end if;
    raise notice 'ok % (%)', p_msg, sqlerrm; return;
  end;
  raise exception 'FAIL: % (nu a eșuat)', p_msg;
end $$;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set cl  'a9900000-0000-0000-0000-000000000001'
\set fu  'a9900000-0000-0000-0000-000000000002'
\set tr  'a9900000-0000-0000-0000-000000000003'
\set cl2 'a9900000-0000-0000-0000-000000000004'
\set dep 'a9900000-0000-0000-0000-000000000005'
\set adm 'a9900000-0000-0000-0000-000000000009'
insert into auth.users(id, email) values (:'cl','agg-client@test.ro'),(:'fu','agg-balastiera@test.ro'),(:'tr','agg-transp@test.ro'),(:'cl2','agg-client2@test.ro'),(:'dep','agg-departe@test.ro'),(:'adm','agg-admin@test.ro');
update profiles set is_admin = true where id = :'adm';

-- ---------- acces direct la tabele ----------
select t_ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'agg\_%' and not c.relrowsecurity), 'RLS activ pe toate tabelele agg_*');
select t_ok(not exists (select 1 from information_schema.role_table_grants where table_name like 'agg\_%' and grantee in ('anon','authenticated')), 'fără drepturi directe pe tabelele agg_*');
set role authenticated; select as_user(:'cl');
select t_err('select * from agg_request_private', 'clientul nu citește direct adresele', '42501');
select t_err('insert into agg_orders default values', 'scriere directă refuzată', '42501');
select t_err($$select private.agg_notify(auth.uid(),'x','x','x','x')$$, 'funcțiile interne nu se pot apela', '42501');
set role anon; select as_user('');
select t_err('select agg_me()', 'agg_me cere autentificare', '42501');
select t_ok((select count(*) from jsonb_array_elements(agg_meta()->'categories') c where c->>'section' = 'agregate') = 10, 'vizitatorul vede cele 10 categorii');
set role authenticated;

-- ---------- roluri ----------
select as_user(:'cl');
select t_err($$select agg_create_request('{}')$$, 'fără cont în modul nu se publică');
select t_err($$select agg_save_member('{"is_client_pf":true}')$$, 'termenii sunt obligatorii');
select agg_save_member('{"is_client_pf":true,"terms":true,"contact_name":"Ion Secret","phone":"0740111222"}') is not null as _r \gset
select t_err($$select agg_save_member('{"is_client_pj":true,"company_name":"X SRL","cui":"12345678"}')$$, 'client PJ: CUI invalid refuzat');
select agg_save_member('{"is_client_pj":true,"company_name":"Client Construct SRL","cui":"RO14399840"}') is not null as _r \gset
select t_ok((agg_me()->'member'->>'is_client_pf')::boolean and (agg_me()->'member'->>'is_client_pj')::boolean, 'rolurile de client PF și PJ se cumulează');
select as_user(:'fu'); select agg_save_member('{"terms":true,"notify":{"cerere_noua":"abc"}}') is not null as _r \gset
select t_ok(agg_me()->'member'->'notify' = '{}', 'preferințe de notificare invalide sunt ignorate');
select t_err($$select agg_save_provider('{"is_supplier":true,"supplier_kinds":["balastiera"],"name":"B","cui":"123","phone":"0740000000","lat":46.8,"lng":23.1,"county":"CJ","locality":"Huedin"}')$$, 'CUI invalid la furnizor');
select agg_save_provider('{"is_supplier":true,"supplier_kinds":["balastiera"],"own_transport":true,"is_transporter":true,"name":"Balastiera Test SRL","cui":"RO1590082","phone":"0740000001","contact_name":"Dan","lat":46.85,"lng":23.10,"county":"CJ","locality":"Huedin","radius_km":60}') is not null as _r \gset
select t_ok((agg_me()->'provider'->>'is_supplier')::boolean and (agg_me()->'provider'->>'is_transporter')::boolean and not (agg_me()->'provider'->>'supplier_verified')::boolean, 'furnizor + transportator cumulat, neverificat la început');
select agg_save_product('{"category":"balast","granulation":"0–63 mm","price_ron":40,"unit":"t","vat_included":false}') as prod \gset
select agg_save_vehicle('{"kind":"camion_8x4","payload_t":20,"volume_m3":16,"county":"CJ","locality":"Huedin","rate_ron":8,"rate_basis":"km"}') as veh \gset
select as_user(:'tr'); select agg_save_member('{"terms":true}') is not null as _r \gset
select t_err($$select agg_save_provider('{"is_transporter":true,"name":"Clona","cui":"1590082","phone":"0740000002","lat":46.77,"lng":23.59,"county":"CJ","locality":"Cluj-Napoca"}')$$, 'același CUI nu se înscrie de două ori', '23505');
select agg_save_provider('{"is_transporter":true,"name":"Trans Test SRL","cui":"361757","phone":"0740000002","lat":46.77,"lng":23.59,"county":"CJ","locality":"Cluj-Napoca"}') is not null as _r \gset
select t_err($$select agg_save_product('{"category":"nisip"}')$$, 'transportatorul nu are catalog de materiale', '42501');
select t_err(format('select agg_save_product(%L)', jsonb_build_object('id', :'prod', 'category', 'balast', 'price_ron', 1)), 'nu poți modifica prețul altei firme');
select as_user(:'dep'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider('{"is_supplier":true,"supplier_kinds":["cariera"],"name":"Cariera Departe SRL","cui":"14841550","phone":"0740000003","lat":44.18,"lng":28.63,"county":"CT","locality":"Constanța"}') is not null as _r \gset

-- ---------- cerere + notificări după distanță ----------
select as_user(:'cl');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','material_transport','category','balast','granulation','0–63 mm','qty',20,'unit','t','county','CJ','locality','Huedin','address','Str. Secretă 7','lat',46.871234,'lng',23.031234,
  'delivery_date', current_date + 5, 'urgent', true, 'truck_access','mare','contact_name','Ion Secret','phone','0740111222','photos', jsonb_build_array(:'cl' || '/poza1.jpg'))) as req \gset
select t_err(format('select agg_create_request(%L)', jsonb_build_object('client_kind','pf','mode','material','category','balast','qty',5,'unit','t','county','CJ','locality','Huedin','address','x','lat',46.8,'lng',23.0,'delivery_date', current_date - 1,'truck_access','mare','contact_name','I','phone','0740111222')), 'data din trecut refuzată', '22023');
select t_err(format('select agg_create_request(%L)', jsonb_build_object('client_kind','pf','mode','material','category','balast','qty',5,'unit','t','county','CJ','locality','<script>x','address','x','lat',46.8,'lng',23.0,'delivery_date', current_date + 1,'truck_access','mare','contact_name','I','phone','0740111222')), 'cod HTML refuzat', '22023');
select as_user(:'fu'); select t_ok(agg_my_notifications()->0->>'kind' = 'cerere_urgenta', 'furnizorul din apropiere este notificat (urgent)');
select as_user(:'tr'); select t_ok(jsonb_array_length(agg_my_notifications()) = 1, 'transportatorul la 40 km este notificat');
select as_user(:'dep'); select t_ok(jsonb_array_length(agg_my_notifications()) = 0, 'furnizorul din Constanța nu este notificat');

-- ---------- confidențialitate ----------
set role anon; select as_user('');
select t_ok((agg_list_requests('{"lat":46.87,"lng":23.03,"radius":10}')->>'total')::int = 1 and (agg_list_requests('{"lat":44.18,"lng":28.63,"radius":100}')->>'total')::int = 0, 'filtrarea după rază funcționează');
select t_ok((agg_list_requests()::text || agg_get_request(:'req')::text) !~ 'Secret|0740111222|46\.87|a9900000-0000-0000-0000-000000000001|poza1', 'vizitatorul nu vede adresa, telefonul, numele, coordonatele sau contul clientului');
set role authenticated; select as_user(:'fu');
select t_ok(agg_get_request(:'req')::text !~ 'Secret|0740111222|46\.87', 'ofertantul nu vede adresa și contactul înainte de acceptare');
select t_ok(agg_get_request(:'req')->'photos'->>0 like '%poza1.jpg' and private.agg_can_read_file(:'cl' || '/poza1.jpg'), 'ofertantul vede fotografiile cererii');
select as_user(:'cl2'); select agg_save_member('{"terms":true,"is_client_pf":true}') is not null as _r \gset
select t_ok(not private.agg_can_read_file(:'cl' || '/poza1.jpg'), 'alt cont nu deschide fotografiile cererii');

-- ---------- oferte ----------
select as_user(:'fu');
select agg_submit_offer(jsonb_build_object('request_id', :'req', 'material_unit_ron', 40, 'price_unit','t', 'material_ron', 1, 'total_ron', 1, 'transport_basis','cursa','transport_rate_ron',300,'transport_units',1,'vat_mode','exclus','trips',1,'delivery_date',current_date+3,'valid_until',current_date+2,'origin','Râul Crișul Repede','tolerance_pct',10)) as of1 \gset
select t_ok((agg_get_request(:'req')->'my_offer'->>'total_ron')::numeric = 1331.00, 'totalul se calculează pe server: (20×40 + 300) + 21% = 1331');
select as_user(:'tr');
select agg_submit_offer(jsonb_build_object('request_id', :'req', 'material_unit_ron', 55, 'price_unit','t','transport_basis','km','transport_rate_ron',9,'transport_units',50,'vat_mode','inclus','trips',1,'delivery_date',current_date+2,'valid_until',current_date+2,'origin','Balastieră locală')) as of2 \gset
select t_ok(agg_get_request(:'req')::text !~ 'Balastiera Test|1331', 'ofertele concurente nu sunt vizibile celorlalți ofertanți');
select t_ok(jsonb_array_length(agg_my_offers()) = 1, 'fiecare își vede doar propriile oferte');
select t_err(format('select agg_accept_offer(%L, %L, 1550, true)', :'of2', 'transfer'), 'ofertantul nu își poate accepta oferta', '42501');
select as_user(:'cl2'); select t_err(format('select agg_send_message(%L, (select (agg_list_providers()->%L->0->>%L)::uuid), %L)', :'req', 'items', 'id', 'x'), 'un terț nu scrie în conversație', '42501');
select as_user(:'cl');
select t_ok(jsonb_array_length(agg_get_request(:'req')->'offers') = 2, 'clientul compară cele două oferte');
select agg_get_request(:'req')->'offers'->0->>'provider_id' as p1 \gset
select agg_send_message(:'req', :'p1', 'Puteți face 1.250 lei?');
select as_user(:'fu');
select t_ok((agg_me()->>'unread_messages')::int = 1 and agg_get_messages(:'req', :'p1')->'messages'->0->>'body' like 'Puteți%', 'negocierea ajunge la furnizor');
select agg_submit_offer(jsonb_build_object('request_id', :'req', 'material_unit_ron', 38, 'price_unit','t','transport_basis','cursa','transport_rate_ron',280,'transport_units',1,'vat_mode','exclus','trips',1,'delivery_date',current_date+3,'valid_until',current_date+2,'origin','Râul Crișul Repede','tolerance_pct',10)) = :'of1' as same \gset
select t_ok(:'same'::boolean and (agg_get_request(:'req')->'my_offer'->>'revision')::int = 2, 'oferta se actualizează înainte de acceptare');

-- ---------- acceptare ----------
select as_user(:'cl');
select t_err(format('select agg_accept_offer(%L, %L, 1331, true)', :'of1', 'transfer'), 'preț schimbat între timp: acceptarea cere reconfirmare', '40001');
select t_err(format('select agg_accept_offer(%L, %L, 1258.40, true)', :'of1', 'card'), 'cardul nu e disponibil fără procesator', '22023');
select t_err(format('select agg_accept_offer(%L, %L, 1258.40, true)', :'of1', 'termen'), 'plata la termen doar pentru firme', '22023');
select t_err(format('select agg_accept_offer(%L, %L, 1258.40, false)', :'of1', 'numerar'), 'condițiile de recalculare trebuie acceptate', '22023');
select agg_accept_offer(:'of1', 'numerar', 1258.40, true) as ord \gset
select t_err(format('select agg_accept_offer(%L, %L, 1550, true)', :'of2', 'transfer'), 'a doua acceptare este blocată');
select t_ok(agg_get_order(:'ord')->>'pin' ~ '^[0-9]{6}$' and agg_get_order(:'ord')->>'commission_ron' is null, 'clientul primește PIN; comisionul nu i se afișează');
select agg_get_order(:'ord')->>'pin' as pin \gset
select as_user(:'tr'); select t_ok(agg_get_order(:'ord') is null, 'ofertantul respins nu vede comanda');
select t_ok(not private.agg_can_read_file(:'cl' || '/poza1.jpg'), 'ofertantul respins pierde accesul la fotografii');
select as_user(:'fu');
select t_ok(agg_get_order(:'ord')->'client_contact'->>'address' = 'Str. Secretă 7' and agg_get_order(:'ord')->>'pin' is null, 'furnizorul ales vede adresa, dar nu PIN-ul');
select t_ok((agg_get_order(:'ord')->>'commission_ron')::numeric = 0, 'comision 0% la lansare');

-- ---------- transport, livrare, recalculare ----------
select t_err(format('select agg_order_action(%L, %L)', :'ord', 'transport'), 'nu se sare peste confirmare și încărcare');
select agg_order_action(:'ord', 'confirma')->>'ok' as _r \gset
select agg_order_action(:'ord', 'incarcare')->>'ok' as _r \gset
select agg_order_action(:'ord', 'cantitate', '{"qty":"21.5"}')->>'ok' as _r \gset
select t_ok((agg_get_order(:'ord')->>'total_final_ron')::numeric = round((38*21.5+280)*1.21, 2), 'recalculare în toleranță: se plătește cantitatea cântărită');
select agg_order_action(:'ord', 'cantitate', '{"qty":"25"}')->>'ok' as _r \gset
select t_ok((agg_get_order(:'ord')->>'total_final_ron')::numeric = round((38*22+280)*1.21, 2) and (agg_get_order(:'ord')->>'qty_over')::boolean, 'peste toleranță: totalul rămâne plafonat până acceptă clientul');
select as_user(:'cl'); select agg_order_action(:'ord', 'accepta_diferenta')->>'ok' as _r \gset
select t_ok((agg_get_order(:'ord')->>'total_final_ron')::numeric = round((38*25+280)*1.21, 2), 'cu acordul clientului se plătește toată cantitatea');
select as_user(:'fu'); select agg_add_order_file(:'ord', 'bon_cantar', :'fu' || '/bon-cantar.jpg', 'bon.jpg');
select t_err(format('select agg_add_order_file(%L, %L, %L, %L)', :'ord', 'aviz', :'cl' || '/altul.pdf', 'x'), 'nu poți înregistra fișierul altcuiva', '42501');
select agg_order_action(:'ord', 'transport')->>'ok' as _r \gset
select t_ok(agg_order_action(:'ord', 'livrat_pin', '{"pin":"abc"}')->>'ok' = 'false' and agg_get_order(:'ord')->>'status' = 'in_transport', 'PIN greșit: comanda rămâne în transport');
select t_err(format('select agg_order_action(%L, %L)', :'ord', 'livrat_client'), 'furnizorul nu confirmă în locul clientului', '42501');
select t_ok(agg_order_action(:'ord', 'livrat_pin', jsonb_build_object('pin', :'pin'))->>'ok' = 'true', 'livrare confirmată cu PIN');
select t_err(format('select agg_order_action(%L, %L)', :'ord', 'finalizeaza'), 'furnizorul nu finalizează imediat');
select t_err(format('select agg_add_review(%L, 5, null)', :'ord'), 'furnizorul nu își scrie singur recenzia', '42501');
select agg_order_action(:'ord', 'plata_primita')->>'ok' as _r \gset
select as_user(:'cl'); select t_ok(private.agg_can_read_file(:'fu' || '/bon-cantar.jpg'), 'clientul deschide bonul de cântar');
select agg_order_action(:'ord', 'finalizeaza')->>'ok' as _r \gset
select agg_add_review(:'ord', 5, 'Livrare la timp');
select t_err(format('select agg_add_review(%L, 1, null)', :'ord'), 'o singură recenzie pe comandă');
select t_ok(agg_get_order(:'ord')->>'status' = 'finalizat' and agg_get_order(:'ord')->'payment'->>'status' = 'incasata', 'comanda este finalizată și plata încasată');
set role anon; select as_user('');
select t_ok((agg_get_provider(:'p1')->'rating'->>'avg')::numeric = 5 and agg_get_provider(:'p1')::text !~ '0740000001', 'recenzia e publică; telefonul furnizorului nu');
select t_ok((agg_market('{"lat":46.87,"lng":23.03,"category":"balast"}')->'prices'->0->>'min')::numeric = 48.40, 'prețurile din piață sunt afișate cu TVA');
set role authenticated; select as_user(:'fu'); select t_ok(agg_get_order(:'ord')->>'client_contact' is null, 'după finalizare, datele clientului nu mai sunt afișate');

-- ---------- plafon numerar, anulare, dispută ----------
select as_user(:'cl');
select agg_create_request(jsonb_build_object('client_kind','pj','mode','material','category','nisip','qty',10,'unit','m3','county','CJ','locality','Huedin','address','Str. Alta 1','lat',46.87,'lng',23.03,'delivery_date', current_date + 5,'truck_access','mic','contact_name','Ion','phone','0740111222')) as req2 \gset
select as_user(:'tr'); select t_err(format('select agg_submit_offer(%L)', jsonb_build_object('request_id', :'req2')), 'transportatorul nu ofertează la „doar material”', '42501');
select as_user(:'fu');
select agg_submit_offer(jsonb_build_object('request_id', :'req2', 'material_unit_ron', 400, 'price_unit','t','qty',16,'vat_mode','neplatitor','delivery_date',current_date+3,'valid_until',current_date+2,'origin','X')) as of3 \gset
select as_user(:'cl');
select t_err(format('select agg_accept_offer(%L, %L, 6400, true)', :'of3', 'numerar'), 'plafonul de numerar pentru firme este aplicat', '22023');
select agg_accept_offer(:'of3', 'termen', 6400, true) as ord2 \gset
select as_user(:'fu'); select t_err(format('select agg_order_action(%L, %L)', :'ord2', 'anuleaza'), 'anularea cere motiv', '22023');
select agg_order_action(:'ord2', 'anuleaza', '{"reason":"Utilaj defect"}')->>'ok' as _r \gset
select as_user(:'cl'); select t_ok(agg_get_request(:'req2')->>'status' = 'oferte_primite', 'renunțarea furnizorului redeschide cererea');
select as_user(:'fu'); select agg_submit_offer(jsonb_build_object('request_id', :'req2', 'material_unit_ron', 100, 'price_unit','m3','vat_mode','neplatitor','delivery_date',current_date+3,'valid_until',current_date+2,'origin','X')) as of4 \gset
select as_user(:'cl'); select agg_accept_offer(:'of4', 'transfer', 1000, true) as ord3 \gset
select as_user(:'fu'); select agg_order_action(:'ord3', 'confirma')->>'ok' as _r \gset
select as_user(:'cl'); select agg_order_action(:'ord3', 'disputa', '{"reason":"Material greșit"}')->>'ok' as _r \gset
select agg_get_order(:'ord3')->>'pin' as pin3 \gset

-- ---------- administrare ----------
select t_err($$select agg_admin_stats()$$, 'statisticile sunt doar pentru administratori', '42501');
select t_err($$select agg_admin_set('config','{}')$$, 'configurarea este doar pentru administratori', '42501');
select as_user(:'adm');
select t_ok(jsonb_array_length(agg_my_notifications()) >= 1, 'administratorul este anunțat (firme noi, dispute)');
select agg_admin_set('disputa', jsonb_build_object('id', :'ord3', 'status', 'reia', 'note', 'Se înlocuiește materialul'));
select agg_admin_set('verifica', jsonb_build_object('id', :'p1', 'role', 'furnizor', 'ok', true));
select t_ok((agg_get_provider(:'p1')->>'supplier_verified')::boolean and not (agg_get_provider(:'p1')->>'verified')::boolean, 'verificare pe fiecare rol');
select t_err($$select agg_admin_set('plata','{"code":"card","enabled":true}')$$, 'cardul nu se activează fără procesator');
select agg_admin_set('config', '{"commission_mode":"procent","commission_pct":5,"commission_fixed_ron":0,"subscription_ron":0,"vat_rate":21,"require_verified":true}');
select t_ok((agg_admin_stats(30)->>'value_ron')::numeric = round((38*25+280)*1.21, 2) and agg_admin_stats(30)->'materials'->0->>'name' = 'Balast', 'statistici: valoare și cantități tranzacționate');
select t_ok(jsonb_array_length(agg_admin_list('firme')) = 3 and jsonb_array_length(agg_admin_list('comenzi','Test')) = 3 and jsonb_array_length(agg_admin_list('recenzii')) = 1, 'listele de administrare');
select agg_admin_set('suspenda', jsonb_build_object('id', :'tr', 'on', true, 'reason', 'Oferte false'));
select as_user(:'tr'); select t_err($$select agg_save_vehicle('{"kind":"alt","payload_t":3,"county":"CJ","locality":"Dej"}')$$, 'contul suspendat nu mai poate acționa', '42501');
set role anon; select as_user(''); select t_ok((agg_list_providers()->>'total')::int = 2, 'firma suspendată dispare din catalog'); set role authenticated;

-- comision 5% pe o comandă nouă + verificare obligatorie
select as_user(:'cl');
select agg_create_request(jsonb_build_object('client_kind','pf','mode','transport','category','nisip','qty',2,'unit','curse','county','CJ','locality','Huedin','address','Str. 3','lat',46.87,'lng',23.03,'pickup_county','CJ','pickup_locality','Gilău','delivery_date', current_date + 5,'truck_access','mare','contact_name','Ion','phone','0740111222')) as req4 \gset
select as_user(:'fu'); select agg_submit_offer(jsonb_build_object('request_id', :'req4','transport_basis','cursa','transport_rate_ron',500,'transport_units',2,'vat_mode','inclus','trips',2,'delivery_date',current_date+3,'valid_until',current_date+2)) as of5 \gset
select as_user(:'cl'); select agg_accept_offer(:'of5', 'transfer', 1000, true) as ord4 \gset
select as_user(:'fu'); select t_ok((agg_get_order(:'ord4')->>'commission_ron')::numeric = 50, 'comision procentual aplicat comenzilor noi');
-- blocarea PIN-ului după 5 încercări
select agg_order_action(:'ord4', 'confirma')->>'ok' as _r \gset
select agg_order_action(:'ord4', 'incarcare')->>'ok' as _r \gset
select agg_order_action(:'ord4', 'transport')->>'ok' as _r \gset
select count(agg_order_action(:'ord4', 'livrat_pin', '{"pin":"x"}')) from generate_series(1, 5) as _r \gset
select as_user(:'cl'); select agg_get_order(:'ord4')->>'pin' as pin4 \gset
select as_user(:'fu'); select t_ok(agg_order_action(:'ord4', 'livrat_pin', jsonb_build_object('pin', :'pin4'))->>'ok' = 'false', 'PIN blocat după 5 încercări');
select as_user(:'cl'); select t_ok(agg_order_action(:'ord4', 'livrat_client')->>'ok' = 'true', 'clientul confirmă din aplicație');

-- ---------- ștergerea contului ----------
reset role; select as_user('');
select t_ok((select sum(s.amount_ron) from agg_payment_splits s join agg_payments y on y.id = s.payment_id where y.order_id = :'ord4') = 1000, 'împărțirea plății însumează totalul');
select private.erase_account(:'cl') is not null as _r \gset
select t_ok(not exists (select 1 from agg_request_private where address like 'Str.%' or phone = '0740111222' or contact_name like 'Ion%'), 'ștergerea contului curăță adresele și contactele');
select t_ok(exists (select 1 from agg_orders where id = :'ord' and client_id is null) and exists (select 1 from agg_file_trash where path like '%poza1.jpg'), 'istoricul comenzilor rămâne anonim; fișierele sunt puse la șters');
select private.erase_account(:'fu') is not null as _r \gset
select t_ok((select name = 'Cont șters' and cui is null and not active from agg_providers where id = :'p1'), 'furnizorul șters este anonimizat');
