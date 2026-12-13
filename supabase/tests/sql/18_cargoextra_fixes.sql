\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- CargoExtra – corecții: tarife, incident pe livrat, PIN, retenție, ștergerea contului (GDPR), view-uri anon, waypoints, validări.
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
create or replace function public.t_errm(p_sql text, p_msg text, p_pattern text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not like '%' || p_pattern || '%' then raise exception 'FAIL: % (mesaj „%” nu conține „%”)', p_msg, sqlerrm, p_pattern; end if;
    raise notice 'ok % (%)', p_msg, sqlerrm; return;
  end;
  raise exception 'FAIL: % (nu a eșuat)', p_msg;
end $$;
grant execute on function public.t_err(text, text, text), public.t_errm(text, text, text) to anon, authenticated;
create or replace function public.t_route(p_min numeric default 0, p_weight numeric default 30, p_detour int default 5) returns jsonb language sql as $$
  select jsonb_build_object('from_city','Cluj-Napoca','from_country','RO','to_city','München','to_country','DE',
    'waypoints', '[{"name":"Cluj-Napoca","country":"RO","lat":46.77,"lon":23.59},{"name":"Oradea","country":"RO","lat":47.07,"lon":21.92},{"name":"Budapesta","country":"HU","lat":47.50,"lon":19.04},{"name":"Viena","country":"AT","lat":48.21,"lon":16.37},{"name":"München","country":"DE","lat":48.14,"lon":11.58}]'::jsonb,
    'path', '[[46.77,23.59],[47.07,21.92],[47.50,19.04],[48.21,16.37],[48.14,11.58]]'::jsonb,
    'route_source','estimat','depart_at', now() + interval '1 day','arrive_at', now() + interval '3 days','vehicle_type','duba',
    'space_note','Portbagaj separat','max_weight_kg',p_weight,'max_volume_l',500,'max_length_cm',120,'max_width_cm',80,'max_height_cm',80,
    'accepted_categories','["haine","documente","cadouri","obiecte_mici","colete_personale"]'::jsonb,'max_detour_km',p_detour,
    'pickup_at_address',false,'delivery_at_address',false,'meet_at_parking',true,'min_price_eur',p_min,'recurrence','none') $$;
create or replace function public.t_parcel(p_fc text, p_flat float8, p_flon float8, p_tc text, p_tlat float8, p_tlon float8, p_w numeric) returns jsonb language sql as $$
  select jsonb_build_object('from_city',p_fc,'from_country','RO','to_city',p_tc,'to_country','EU','from_lat',p_flat,'from_lon',p_flon,'to_lat',p_tlat,'to_lon',p_tlon,
    'available_from', current_date, 'deliver_by', current_date + 10, 'category','haine',
    'description','Cutie cu haine de iarnă și cărți, împachetată atent în folie.','weight_kg',p_w,'length_cm',40,'width_cm',30,'height_cm',20,
    'declared_value_eur',50,'fragile',false,'budget_eur',60,'pickup_mode','parcare','delivery_mode','parcare','meeting_flexible',true,'content_declared',true,
    'recipient_name','Ion Popescu','recipient_phone','+40700180000') $$;
grant execute on function public.t_route(numeric, numeric, int), public.t_parcel(text, float8, float8, text, float8, float8, numeric) to anon, authenticated;

\set s1 a1800000-0000-0000-0000-000000000001
\set d1 a1800000-0000-0000-0000-000000000003
\set d2 a1800000-0000-0000-0000-000000000004
\set d3 a1800000-0000-0000-0000-000000000005
\set x1 a1800000-0000-0000-0000-000000000006
\set gs a1800000-0000-0000-0000-000000000007
\set gd a1800000-0000-0000-0000-000000000008
\set ad a1800000-0000-0000-0000-000000000009
insert into auth.users(id, email) values
 (:'s1','cf-s1@test.ro'), (:'d1','cf-d1@test.ro'), (:'d2','cf-d2@test.ro'), (:'d3','cf-d3@test.ro'), (:'x1','cf-x1@test.ro'),
 (:'gs','cf-gs@test.ro'), (:'gd','cf-gd@test.ro'), (:'ad','cf-admin@test.ro');
update profiles set is_admin = true where id = :'ad';
update private.app_settings set value = 'true' where key = 'cargoextra_enabled';
update private.app_settings set value = 'true' where key = 'cargoextra_require_verified_driver';

set role authenticated;
select as_user(:'s1'); select extra_upsert_profile('persoana_expeditor', 'Ana P.') is not null as _p \gset
select as_user(:'x1'); select extra_upsert_profile('persoana_expeditor', 'Xenia Z.') is not null as _p \gset
select as_user(:'d1'); select extra_upsert_profile('sofer_independent', 'Dan C.') is not null as _p \gset
select as_user(:'d2'); select extra_upsert_profile('sofer_independent', 'Dorin T.') is not null as _p \gset
select as_user(:'d3'); select extra_upsert_profile('sofer_independent', 'Dumitru V.') is not null as _p \gset
select as_user(:'gs'); select extra_upsert_profile('persoana_expeditor', 'Gabi S.') is not null as _p \gset
select as_user(:'gd'); select extra_upsert_profile('sofer_independent', 'Gelu D.') is not null as _p \gset
select as_user(:'ad');
select admin_extra_verify_profile(:'d1', 'verificat', false, 'ok'); select admin_extra_verify_profile(:'d3', 'verificat', false, 'ok'); select admin_extra_verify_profile(:'gd', 'verificat', false, 'ok');

-- ===== 1. tarife =====
select t_ok(extra_config()->'tariffs'->'pana_5kg' = '[10,20]'::jsonb and extra_config()->'tariffs'->>'maxim' = '250' and extra_config()->'tariffs'->>'peste_30kg_pe_kg' = '1.5', 'seed-ul de tarife a fost convertit la formatul clientului');
select as_user(:'ad');
select t_ok(admin_extra_settings('{"cargoextra_tariffs":{"documente":[5,12],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":60,"peste_30kg_pe_kg":1.5,"maxim":250}}'::jsonb)->'tariffs'->'documente' = '[5,12]'::jsonb, 'admin salvează tarife în formatul clientului');
select t_err($q$select admin_extra_settings('{"cargoextra_tariffs":{"documente":{"min":5,"max":10}}}')$q$, 'formatul vechi (obiect min/max) respins', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_tariffs":{"documente":[12,5],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":60,"peste_30kg_pe_kg":1.5,"maxim":250}}')$q$, 'bandă cu min > max respinsă', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_tariffs":{"documente":[5,10],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":-1,"peste_30kg_pe_kg":1.5,"maxim":250}}')$q$, 'scalar negativ respins', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_tariffs":{"documente":[5,10],"pana_5kg":[10,20],"intre_5_15kg":[20,35],"intre_15_30kg":[35,60],"biciclete":[40,70],"bagaje_mari":[30,50],"peste_30kg_baza":60,"peste_30kg_pe_kg":1.5,"maxim":250,"extra":1}}')$q$, 'cheie necunoscută respinsă', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_tariffs":{"documente":[5,10]}}')$q$, 'chei lipsă respinse', '22023');
-- 15. promo
select t_err($q$select admin_extra_settings('{"cargoextra_promo_zero_until":"2026-02-31"}')$q$, 'dată inexistentă (31 februarie) respinsă', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_promo_zero_until":"2026-13-01"}')$q$, 'lună invalidă respinsă', '22023');
select t_ok(admin_extra_settings('{"cargoextra_promo_zero_until":"2026-12-31"}')->>'promo_zero_until' = '2026-12-31', 'dată validă acceptată');
select admin_extra_settings('{"cargoextra_promo_zero_until":null}') is not null as _s \gset

-- ===== 11/16. nume afișat + reverificare =====
select as_user(:'x1');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'Ana 2')$q$, 'nume cu cifre respins', '22023');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'ana@x.ro')$q$, 'nume cu @ respins', '22023');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'Vezi www site')$q$, 'nume cu www respins', '22023');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'http ana')$q$, 'nume cu http respins', '22023');
select as_user(:'d3');
select t_ok((extra_upsert_profile('sofer_independent', 'Dumitru V.')).verification = 'verificat', 'aceeași denumire păstrează verificarea');
select t_ok((extra_upsert_profile('sofer_independent', 'Dumitru Vasile')).verification = 'neverificat', 'schimbarea numelui unui profil verificat → neverificat');

-- ===== 14. oferte doar de la șoferi verificați =====
select as_user(:'d1');
select (extra_publish_route(t_route(0, 30, 5))).id as r1 \gset
select as_user(:'s1');
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.7712,23.5934,'Viena',48.2108,16.3702,20))).id as p1 \gset
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,5))).id as p2 \gset
select (extra_publish_parcel(t_parcel('Oradea',47.07,21.92,'Budapesta',47.50,19.04,3))).id as p3 \gset
select (extra_publish_parcel(t_parcel('Viena',48.21,16.37,'München',48.14,11.58,3))).id as p5 \gset
reset role;
select t_ok((select from_lat = 46.77 and from_lon = 23.59 and to_lat = 48.21 and to_lon = 16.37 from extra_parcels where id = :'p1'), '13: coordonatele coletului sunt rotunjite la 2 zecimale');
set role authenticated;
select as_user(:'d2');
select (extra_publish_route(t_route(0, 30, 5))).id as r2 \gset
select t_errm(format($q$select extra_make_offer(%L, %L, 20, 'x')$q$, :'p5', :'r2'), 'profil neverificat nu poate face oferte', 'verificat');
select as_user(:'d1');
select (extra_make_offer(:'p5', :'r1', 20, null)).id is not null as _o \gset
select t_ok(true, 'profil verificat poate face oferte');

-- ===== 10. waypoints =====
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"waypoints":[{"name":"A","lat":46.7,"lon":23.5},{"name":"B","country":"RO","lat":46.9,"lon":23.9}]}'), 'waypoint fără country respins', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"waypoints":[{"name":"A","country":"Romania","lat":46.7,"lon":23.5},{"name":"B","country":"RO","lat":46.9,"lon":23.9}]}'), 'country cu mai mult de 2 litere respins', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"waypoints":[{"name":"A","country":"RO","lat":46.7},{"name":"B","country":"RO","lat":46.9,"lon":23.9}]}'), 'waypoint fără lon respins', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"waypoints":[{"name":"A","country":"RO","lat":"46.7","lon":23.5},{"name":"B","country":"RO","lat":46.9,"lon":23.9}]}'), 'lat ca text respins', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || jsonb_build_object('waypoints', jsonb_build_array(jsonb_build_object('name', repeat('x', 81), 'country', 'RO', 'lat', 46.7, 'lon', 23.5), jsonb_build_object('name', 'B', 'country', 'RO', 'lat', 46.9, 'lon', 23.9)))), 'nume de 81 de caractere respins', '22023');
select (extra_publish_route(t_route() || '{"waypoints":[{"name":"Cluj","country":"ro","lat":46.77,"lon":23.59,"html":"<b>x</b>","extra":1},{"name":"Oradea","country":"RO","lat":47.07,"lon":21.92,"phone":"0700"}]}')).id as r4 \gset
select t_ok((select waypoints = '[{"name":"Cluj","country":"RO","lat":46.77,"lon":23.59},{"name":"Oradea","country":"RO","lat":47.07,"lon":21.92}]'::jsonb from extra_routes where id = :'r4'), 'waypoints reconstruite pe server: doar name/country/lat/lon, țară majusculă');
select (extra_republish_route(:'r4', now() + interval '5 days', now() + interval '6 days')).id as r4b \gset
select t_ok((select jsonb_array_length(waypoints) = 2 and not (waypoints::text like '%html%') from extra_routes where id = :'r4b'), 'republicarea păstrează waypoints curate');
select extra_update_route_status(:'r4', 'anulat'); select extra_update_route_status(:'r4b', 'anulat');

-- ===== flux comandă O1 (P1, 20 kg, Cluj → Viena) =====
select (extra_make_offer(:'p1', :'r1', 50, null)).id as o1 \gset
select as_user(:'s1'); select (extra_accept_offer(:'o1')).id as or1 \gset
select as_user(:'d1'); select extra_confirm_order(:'or1') is not null as _c \gset
select extra_advance_order(:'or1', 'asteapta_preluarea') is not null as _a \gset
select as_user(:'s1'); select pickup_pin as pin1, delivery_pin as dpin1, tracking_token as tok1 from extra_order_secrets where order_id = :'or1' \gset
reset role;
select case when :'pin1' = '000000' then '111111' else '000000' end as bad1 \gset
set role authenticated; select as_user(:'d1');
select extra_confirm_pickup(:'or1', :'bad1', 20, true) is not null as _a1 \gset
select extra_confirm_pickup(:'or1', :'bad1', 20, true) is not null as _a2 \gset
select extra_confirm_pickup(:'or1', :'bad1', 20, true) is not null as _a3 \gset
reset role;
select t_ok((select pin_attempts = 3 from extra_order_secrets where order_id = :'or1'), 'trei încercări greșite la preluare înregistrate');
set role authenticated; select as_user(:'d1');
select (extra_confirm_pickup(:'or1', :'pin1', 20, true)).status as st \gset
reset role;
select t_ok(:'st' = 'preluat' and (select pin_attempts = 0 from extra_order_secrets where order_id = :'or1'), '4: preluarea reușită resetează contorul (livrarea are propriile 5 încercări)');
set role authenticated;

-- ===== 2/3. incident deschis nu blochează livrarea =====
select as_user(:'s1');
select (extra_report_incident(:'or1', 'intarziere', 'Șoferul întârzie mult peste ora promisă și nu răspunde.')).id as i1 \gset
select t_ok((select status from extra_orders where id = :'or1') = 'incident', 'incident pe comandă activă → incident');
select as_user(:'d1');
select (extra_confirm_delivery(:'or1', :'dpin1')).status as st \gset
select t_ok(:'st' = 'livrat' and (select status from extra_incidents where id = :'i1') = 'deschis', '3: livrare cu PIN corect chiar dacă există incident deschis (incidentul rămâne deschis)');
select as_user(:'ad');
select admin_extra_decide_incident(:'i1', 'rezolvat', 'Livrarea a avut loc, întârziere minoră.');
select t_ok((select status from extra_orders where id = :'or1') = 'livrat', 'decizia pe incident nu strică statusul „livrat”');
select as_user(:'s1');
select t_errm(format($q$select extra_report_incident(%L, 'intarziere', 'Încerc să raportez întârziere după livrare, nu e permis.')$q$, :'or1'), 'tip nepermis pe comandă livrată', 'comandă livrată');
select (extra_report_incident(:'or1', 'colet_deteriorat', 'Cutia a ajuns deteriorată, cu colțul strivit și conținut ud.')).id as i2 \gset
select t_ok((select status from extra_orders where id = :'or1') = 'livrat', '2: incident pe comandă livrată nu schimbă statusul');
select as_user(:'ad');
select admin_extra_decide_incident(:'i2', 'respins', 'Nu s-au putut confirma pagubele.');
select t_ok((select status from extra_orders where id = :'or1') = 'livrat', 'incident respins pe livrat: status neschimbat');

-- ===== 7. extra_track =====
set role anon; select as_user('');
select extra_track(:'tok1') as tr \gset
select t_ok(:'tr'::jsonb->>'status' = 'livrat' and :'tr'::jsonb->'delivery_pin' = 'null'::jsonb
            and (select count(*) from jsonb_array_elements(:'tr'::jsonb->'events') e where e->>'to_status' = 'incident') = 0
            and (select count(*) from jsonb_array_elements(:'tr'::jsonb->'events') e where e->>'to_status' = 'rezervat') = 1, 'extra_track: fără evenimente incident și fără dubluri (rezervat apare o singură dată)');
reset role;
update extra_orders set delivered_at = now() - interval '40 days' where id = :'or1';
set role anon; select as_user('');
select t_ok(extra_track(:'tok1') is null, 'token expirat (livrat de > 30 de zile) → null');
reset role;
update extra_orders set delivered_at = now() where id = :'or1';
set role authenticated;

-- ===== 4. reset PIN de admin =====
select as_user(:'d1');
select (extra_make_offer(:'p2', :'r1', 25, null)).id as o2 \gset
select as_user(:'s1'); select (extra_accept_offer(:'o2')).id as or2 \gset
select as_user(:'d1'); select extra_confirm_order(:'or2') is not null as _c \gset
select extra_advance_order(:'or2', 'asteapta_preluarea') is not null as _a \gset
select as_user(:'s1'); select pickup_pin as pin2 from extra_order_secrets where order_id = :'or2' \gset
reset role;
select case when :'pin2' = '000000' then '111111' else '000000' end as bad2 \gset
set role authenticated; select as_user(:'d1');
select extra_confirm_pickup(:'or2', :'bad2', 5, true) is not null as _a1 \gset
select extra_confirm_pickup(:'or2', :'bad2', 5, true) is not null as _a2 \gset
select extra_confirm_pickup(:'or2', :'bad2', 5, true) is not null as _a3 \gset
select extra_confirm_pickup(:'or2', :'bad2', 5, true) is not null as _a4 \gset
select extra_confirm_pickup(:'or2', :'bad2', 5, true) is not null as _a5 \gset
select t_err(format($q$select extra_confirm_pickup(%L, %L, 5, true)$q$, :'or2', :'pin2'), 'comandă blocată după 5 greșeli', '42501');
select t_err(format($q$select admin_extra_reset_pin(%L)$q$, :'or2'), 'doar adminul resetează PIN-ul', '42501');
select as_user(:'s1');
select t_err(format($q$select admin_extra_reset_pin(%L)$q$, :'or2'), 'nici expeditorul nu resetează PIN-ul', '42501');
select as_user(:'ad');
select admin_extra_reset_pin(:'or2');
select as_user(:'d1');
select t_ok((select pin_error is null from extra_orders where id = :'or2'), 'pin_error șters după resetare');
select (extra_confirm_pickup(:'or2', :'pin2', 5, true)).status as st \gset
select t_ok(:'st' = 'preluat', 'după resetare, preluarea cu PIN corect funcționează');
reset role;
select t_ok((select count(*) from extra_order_events where order_id = :'or2' and event = 'pin_resetat' and actor_role = 'admin' and actor_user = :'ad') = 1
            and (select count(*) from audit_log where tbl = 'extra_orders' and row_id = :'or2' and actor = :'ad') >= 1, 'resetarea PIN e în istoric și în jurnalul de audit');
set role authenticated;

-- ===== 5. detaliu colet =====
select as_user(:'x1');
select t_ok(extra_parcel_detail(:'p3')->>'role' = 'viewer' and not (extra_parcel_detail(:'p3')->'parcel' ? 'company_id') and not (extra_parcel_detail(:'p3')->'parcel' ? 'hidden_reason')
            and extra_parcel_detail(:'p3')->'parcel'->>'code' is not null, 'viewer: coloane explicite, fără company_id/hidden_reason');
select as_user(:'s1');
select t_ok((select bool_and((o->>'driver_verified')::boolean) from jsonb_array_elements(extra_parcel_detail(:'p5')->'offers') o) is true and extra_parcel_detail(:'p5')->'parcel' ? 'company_id', 'expeditor: oferte cu driver_verified; coloane complete');
select as_user(:'d2');
reset role; update private.app_settings set value = 'false' where key = 'cargoextra_require_verified_driver';
set role authenticated; select as_user(:'d2');
select (extra_make_offer(:'p3', :'r2', 20, null)).id as o3 \gset
reset role; update private.app_settings set value = 'true' where key = 'cargoextra_require_verified_driver';
set role authenticated; select as_user(:'s1');
select t_ok((select count(*) from jsonb_array_elements(extra_parcel_detail(:'p3')->'offers') o where (o->>'driver_verified')::boolean = false) = 1, 'ofertă de la șofer neverificat marcată driver_verified = false');

-- ===== 6. coada adminului include coletele/traseele ascunse =====
select as_user(:'ad');
select admin_extra_moderate('parcel', :'p5', true, 'Test moderare anunț.') is not null as _m \gset
select t_ok((select count(*) from jsonb_array_elements(admin_extra_queue()->'parcels') x where x->>'id' = :'p5' and x->>'status' = 'ascuns') = 1, 'coada adminului conține coletul ascuns');
select admin_extra_moderate('route', :'r2', true, 'Test moderare traseu.');
select t_ok((select count(*) from jsonb_array_elements(admin_extra_queue()->'routes') x where x->>'id' = :'r2' and x->>'status' = 'ascuns') = 1, 'coada adminului conține traseul ascuns');
select admin_extra_moderate('route', :'r2', false, null); select admin_extra_moderate('parcel', :'p5', false, null);

-- ===== 3. rating + 11. view-uri publice pentru anon =====
select as_user(:'s1');
select (extra_rate(:'or1', 5, '{"punctualitate":5}', 'Excelent.')).id as rt1 \gset
select t_err('select count(*) from public.extra_ratings', '12: recenziile nu se citesc direct din tabel', '42501');
select t_ok((select count(*) from jsonb_array_elements(extra_my_activity()->'ratings') r where r ? 'flagged_abuse' or r ? 'admin_note' or r ? 'hidden') = 0
            and (select count(*) from jsonb_array_elements(extra_my_activity()->'ratings') r where r->>'id' = :'rt1' and r->>'stars' = '5' and r ? 'dispute_status' and r ? 'disputed' and r ? 'comment' and r ? 'order_id' and r ? 'rater_user' and r ? 'ratee_user') = 1,
            'my_activity: recenzii cu coloane sigure');
set role anon; select as_user('');
select t_ok((select count(*) from extra_routes_public where driver_user is not null or driver_name is not null or space_note is not null) = 0 and (select count(*) from extra_routes_public) >= 1, 'anon: fără driver_user, driver_name, space_note în traseele publice');
select t_ok((select count(*) from extra_parcels_public where sender_user is not null) = 0 and (select count(*) from extra_parcels_public) >= 1, 'anon: fără sender_user în colete');
select t_ok((select rating_avg = 5 and rating_count = 1 and driver_verified from extra_routes_public where id = :'r1'), 'view trasee: rating_avg/rating_count/driver_verified');
set role authenticated; select as_user(:'x1');
select t_ok((select driver_user is not null and driver_name = 'Dan C.' and space_note is not null from extra_routes_public where id = :'r1') and (select sender_user is not null from extra_parcels_public where id = :'p3'), 'autentificat: datele de identificare sunt vizibile');
select as_user(:'d1');
select t_ok((extra_user_rating(:'d1')->>'count')::int = 1, 'extra_user_rating numără recenzia vizibilă');

-- ===== 9. retenție 90 de zile =====
reset role;
select t_ok((select count(*) from cron.job where jobname = 'bursa-extra-purge') = 1, 'jobul pg_cron de retenție e programat');
alter table extra_parcels disable trigger touch;
update extra_parcels set updated_at = now() - interval '100 days' where id in (:'p1', :'p3');
alter table extra_parcels enable trigger touch;
select private.extra_purge_private() as purged \gset
select t_ok(:purged = 1, 'purge: doar coletul livrat și îmbătrânit a fost curățat (p3 publicat rămâne)');
select t_ok((select pickup_address is null and delivery_address is null and recipient_name is null and recipient_phone is null from extra_parcel_private where parcel_id = :'p1')
            and (select recipient_name is not null from extra_parcel_private where parcel_id = :'p3'), 'adresele și destinatarul sunt șterse doar la coletul încheiat de > 90 de zile');
select t_ok(private.extra_purge_private() = 0, 'purge e idempotent');

-- ===== 8. ștergerea contului (GDPR) =====
set role authenticated;
select as_user(:'gd'); select (extra_publish_route(t_route(0, 30, 5))).id as gr \gset
select as_user(:'gs'); select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,4))).id as gp \gset
select as_user(:'gd'); select (extra_make_offer(:'gp', :'gr', 30, null)).id as go \gset
select as_user(:'gs'); select (extra_accept_offer(:'go')).id as gor \gset
select as_user(:'gd'); select extra_confirm_order(:'gor') is not null as _c \gset
select extra_send_message(:'gp', :'gd', 'Bună ziua, ajung mâine la Cluj.') is not null as _m \gset
select as_user(:'gs'); select pickup_pin as gpin, delivery_pin as gdpin from extra_order_secrets where order_id = :'gor' \gset
select as_user(:'gd');
select (extra_confirm_pickup(:'gor', :'gpin', 4, true)).status = 'preluat' as _p \gset
select (extra_confirm_delivery(:'gor', :'gdpin')).status = 'livrat' as _l \gset
select as_user(:'gs'); select extra_rate(:'gor', 5, '{}', 'Foarte bine.') is not null as _r \gset
select as_user(:'gd'); select extra_rate(:'gor', 4, '{}', null) is not null as _r \gset
reset role;
delete from auth.users where id = :'gd';
select t_ok((select driver_user is null from extra_orders where id = :'gor') and (select driver_user is null from extra_routes where id = :'gr')
            and (select driver_user is null from extra_offers where id = :'go') and (select count(*) from extra_messages where parcel_id = :'gp' and author_user is null and driver_user is null) = 1
            and (select count(*) from extra_ratings where order_id = :'gor' and rater_user is null) = 1 and (select count(*) from extra_ratings where order_id = :'gor' and ratee_user is null) = 1,
            'ștergerea șoferului: comanda, traseul, oferta, mesajul și recenziile rămân anonimizate');
select t_ok((select count(*) from extra_profiles where user_id = :'gd') = 0 and (select count(*) from extra_order_events where actor_user = :'gd') = 0
            and (select count(*) from extra_order_events where order_id = :'gor') >= 4, 'profilul dispare; evenimentele rămân, cu actorul anonimizat');
select t_ok((select recipient_name is not null from extra_parcel_private where parcel_id = :'gp'), 'datele destinatarului rămân cât expeditorul există');
delete from auth.users where id = :'gs';
select t_ok((select sender_user is null from extra_orders where id = :'gor') and (select sender_user is null from extra_parcels where id = :'gp')
            and (select recipient_name is null and pickup_address is null from extra_parcel_private where parcel_id = :'gp')
            and (select count(*) from extra_profiles where user_id = :'gs') = 0, 'ștergerea expeditorului: coletul anonimizat, adresele și destinatarul șterse');
select t_err(format($q$update extra_order_events set event = 'x' where order_id = %L$q$, :'gor'), 'evenimentele rămân imuabile în rest', '42501');
select t_err(format($q$delete from extra_order_events where order_id = %L$q$, :'gor'), 'evenimentele nu se șterg direct', '42501');
