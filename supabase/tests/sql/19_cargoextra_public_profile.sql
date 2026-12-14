\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- CargoExtra – profil public, limbi, mesaje către șoferi cu traseu activ, repostare colet.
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
grant execute on function public.t_err(text, text, text) to anon, authenticated;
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
    'recipient_name','Ion Popescu','recipient_phone','+40700190000') $$;
grant execute on function public.t_route(numeric, numeric, int), public.t_parcel(text, float8, float8, text, float8, float8, numeric) to anon, authenticated;

\set s1 a1900000-0000-0000-0000-000000000001
\set s2 a1900000-0000-0000-0000-000000000002
\set d1 a1900000-0000-0000-0000-000000000003
\set d2 a1900000-0000-0000-0000-000000000004
\set n1 a1900000-0000-0000-0000-000000000005
\set ad a1900000-0000-0000-0000-000000000009
insert into auth.users(id, email) values
 (:'s1','pp-s1@test.ro'), (:'s2','pp-s2@test.ro'), (:'d1','pp-d1@test.ro'), (:'d2','pp-d2@test.ro'), (:'n1','pp-n1@test.ro'), (:'ad','pp-admin@test.ro');
update profiles set is_admin = true where id = :'ad';
update private.app_settings set value = 'true' where key = 'cargoextra_enabled';
update private.app_settings set value = 'false' where key = 'cargoextra_require_verified_driver';

set role authenticated;
select as_user(:'s1'); select extra_upsert_profile('persoana_expeditor', 'Ana P.') is not null as _p \gset
select as_user(:'s2'); select extra_upsert_profile('persoana_expeditor', 'Sara M.') is not null as _p \gset
select as_user(:'d1'); select extra_upsert_profile('sofer_independent', 'Dan C.') is not null as _p \gset
select as_user(:'d2'); select extra_upsert_profile('sofer_independent', 'Dorin T.') is not null as _p \gset
select extra_request_verification('Document secret de verificare') is not null as _p \gset

-- ===== 1. limbi =====
select as_user(:'d1');
select t_ok((select languages from extra_profiles where user_id = :'d1') = '{}', 'implicit limbile sunt goale');
select t_ok((select languages from extra_set_languages(array['RO',' en ','ro','De','en'])) = array['ro','en','de'], 'dedupe, litere mici, ordine păstrată');
select t_err($q$select extra_set_languages(array['ro','xx'])$q$, 'cod de limbă necunoscut respins', '22023');
select t_err($q$select extra_set_languages(array['ro','en','de','it','es','fr','hu','pl','bg'])$q$, 'mai mult de 8 limbi respins', '22023');
select t_ok(cardinality((select languages from extra_set_languages(array['ro','en','de','it','es','fr','hu','pl']))) = 8, '8 limbi acceptate');
select t_err($q$select extra_set_languages(null)$q$, 'lista null respinsă', '22023');
select t_err($q$select extra_set_languages(array['ro',null])$q$, 'element null respins', '22023');
select t_ok(cardinality((select languages from extra_set_languages(array[]::text[]))) = 0, 'lista goală e permisă');
select extra_set_languages(array['ro','en']) is not null as _l \gset
-- constrângerea de pe tabel (ocolind RPC)
reset role;
select t_err($q$update extra_profiles set languages = array['zz'] where true$q$, 'CHECK pe coloană respinge coduri necunoscute', '23514');
select t_err($q$update extra_profiles set languages = array['ro','ro','ro','ro','ro','ro','ro','ro','ro'] where true$q$, 'CHECK pe coloană respinge >8 elemente', '23514');
set role authenticated;
-- doar propriul rând
select as_user(:'d2');
select extra_set_languages(array['fr']) is not null as _l \gset
reset role;
select t_ok((select languages from extra_profiles where user_id = :'d1') = array['ro','en'] and (select languages from extra_profiles where user_id = :'d2') = array['fr'], 'rândul altui utilizator a rămas neschimbat');
set role authenticated;
select as_user(:'n1');
select t_err($q$select extra_set_languages(array['ro'])$q$, 'fără profil CargoExtra nu poate seta limbi', '42501');
set role anon; select as_user('');
select t_err($q$select extra_set_languages(array['ro'])$q$, 'anon nu poate seta limbi', '42501');
set role authenticated;

-- ===== 2. profil public =====
set role anon; select as_user('');
select t_err(format($q$select extra_public_profile(%L)$q$, :'d1'), 'anon nu vede profilul public', '42501');
set role authenticated;
select as_user(:'s1');
select t_ok(extra_public_profile(:'d1') ->> 'display_name' = 'Dan C.'
        and extra_public_profile(:'d1') ->> 'role' = 'sofer_independent'
        and extra_public_profile(:'d1') ->> 'kind' = 'persoana'
        and (extra_public_profile(:'d1') ->> 'member_since')::int = extract(year from now())::int
        and (extra_public_profile(:'d1') -> 'verified') = 'false'::jsonb
        and extra_public_profile(:'d1') -> 'languages' = '["ro","en"]'::jsonb
        and extra_public_profile(:'d1') ->> 'code' = 'CX-A19000', 'forma profilului public (câmpuri de bază)');
select t_ok((extra_public_profile(:'d1') ->> 'rating_count')::int = 0 and extra_public_profile(:'d1') -> 'rating_avg' = 'null'::jsonb
        and (extra_public_profile(:'d1') ->> 'delivered_as_driver')::int = 0 and (extra_public_profile(:'d1') ->> 'active_routes')::int = 0, 'contoare zero, rating null');
select t_ok((select array_agg(k order by k) from jsonb_object_keys(extra_public_profile(:'d1')) k)
          = array['active_routes','code','delivered_as_driver','display_name','kind','languages','member_since','rating_avg','rating_count','role','user_id','verified'], 'exact cheile contractului, fără date private');
select t_ok(extra_public_profile(:'d1')::text !~* 'verification_note|Document secret|email|phone|cui|company_id|pp-d1', 'nicio dată privată în profil');
select t_ok(extra_public_profile(:'n1') is null, 'null când utilizatorul nu are profil CargoExtra');
select as_user(:'d1');
select (extra_publish_route(t_route(0, 30, 5))).id as r1 \gset
select as_user(:'s1');
select t_ok((extra_public_profile(:'d1') ->> 'active_routes')::int = 1, 'active_routes numără traseele active');
reset role;
update extra_profiles set verification = 'verificat' where user_id = :'d1';
update extra_profiles set role = 'firma_transport' where user_id = :'d2';
set role authenticated; select as_user(:'s1');
select t_ok((extra_public_profile(:'d1') -> 'verified') = 'true'::jsonb and extra_public_profile(:'d2') ->> 'kind' = 'firma', 'verified și kind=firma după schimbare');
-- flag oprit
reset role;
update private.app_settings set value = 'false' where key = 'cargoextra_enabled';
set role authenticated; select as_user(:'s1');
select t_err(format($q$select extra_public_profile(%L)$q$, :'d1'), 'flag oprit: non-admin respins', '42501');
select as_user(:'ad');
select t_ok(extra_public_profile(:'d1') is not null, 'flag oprit: adminul vede profilul');
reset role;
update private.app_settings set value = 'true' where key = 'cargoextra_enabled';
set role authenticated;

-- ===== 3. mesaje către șoferi cu traseu activ =====
select as_user(:'s1');
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,5))).id as p1 \gset
select (extra_send_message(:'p1', :'d1', 'Bună, mai aveți loc pe traseu?')).id is not null as _m \gset
select t_ok((select count(*) from extra_thread(:'p1', :'d1') ) = 1, 'expeditorul a pornit discuția cu un șofer cu traseu activ');
select as_user(:'d1');
select t_ok(jsonb_array_length(extra_thread(:'p1', :'d1')) = 1, 'șoferul vede mesajul');
select as_user(:'s1');
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p1', :'d2'), 'șofer fără traseu activ: discuție nouă respinsă', '22023');
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p1', :'s1'), 'nu poți porni discuție cu tine însuți', '22023');
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p1', :'n1'), 'utilizator fără traseu: respins', '22023');
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p1', gen_random_uuid()), 'uuid inexistent: respins', '22023');
select as_user(:'s2');
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p1', :'d1'), 'alt utilizator nu participă la discuție', '42501');
select as_user(:'s1');
-- colet închis (anulat): fir nou respins, fir existent neafectat
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,4))).id as p2 \gset
select extra_cancel_parcel(:'p2') is null as _c \gset
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p2', :'d1'), 'colet anulat: discuție nouă respinsă', '22023');
select extra_cancel_parcel(:'p1') is null as _c \gset
select (extra_send_message(:'p1', :'d1', 'Mai trimit un mesaj pe firul existent')).id is not null as _m \gset
select t_ok(jsonb_array_length(extra_thread(:'p1', :'d1')) = 2, 'fir existent rămâne utilizabil după anularea coletului');
-- traseul șoferului anulat: nu mai poate fi contactat
select as_user(:'d1'); select extra_update_route_status(:'r1', 'anulat') is null as _x \gset
select as_user(:'s1');
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,4))).id as p3 \gset
select t_err(format($q$select extra_send_message(%L, %L, 'Salut')$q$, :'p3', :'d1'), 'șofer fără traseu activ (anulat): respins', '22023');

-- ===== 4. repostare colet =====
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,4))).id as p4 \gset
select t_ok((select available_from from extra_repost_parcel(:'p4', current_date + 3, current_date + 20)) = current_date + 3, 'repostare cu date valide');
select t_ok((select deliver_by from extra_parcels where id = :'p4') = current_date + 20, 'termenul de livrare actualizat');
select t_ok((select available_from from extra_repost_parcel(:'p4', current_date, current_date + 120)) = current_date, 'limita de 120 de zile acceptată');
select t_err(format($q$select extra_repost_parcel(%L, current_date + 1, current_date + 121)$q$, :'p4'), 'peste 120 de zile respins', '22023');
select t_err(format($q$select extra_repost_parcel(%L, current_date - 1, current_date + 5)$q$, :'p4'), 'preluare în trecut respinsă', '22023');
select t_err(format($q$select extra_repost_parcel(%L, current_date + 5, current_date + 4)$q$, :'p4'), 'livrare înainte de preluare respinsă', '22023');
select t_err(format($q$select extra_repost_parcel(%L, null, current_date + 4)$q$, :'p4'), 'dată lipsă respinsă', '22023');
select t_err(format($q$select extra_repost_parcel(%L, current_date, current_date + 4)$q$, gen_random_uuid()), 'colet inexistent respins', '42501');
select as_user(:'s2');
select t_err(format($q$select extra_repost_parcel(%L, current_date, current_date + 4)$q$, :'p4'), 'doar proprietarul poate reposta', '42501');
select as_user(:'d2');
select t_err(format($q$select extra_repost_parcel(%L, current_date, current_date + 4)$q$, :'p4'), 'șoferul nu poate reposta', '42501');
select as_user(:'s1');
select t_err(format($q$select extra_repost_parcel(%L, current_date, current_date + 4)$q$, :'p1'), 'colet anulat nu poate fi repostat', '22023');
-- ofertele rămân neatinse
select as_user(:'d1');
select (extra_publish_route(t_route(0, 30, 5))).id as r2 \gset
select (extra_make_offer(:'p4', :'r2', 30, null)).id as o1 \gset
select as_user(:'s1');
select extra_repost_parcel(:'p4', current_date + 1, current_date + 9) is not null as _r \gset
select t_ok((select status from extra_offers where id = :'o1') = 'activa' and (select status from extra_parcels where id = :'p4') = 'oferta_primita', 'repostarea păstrează oferta și statusul');
-- colet rezervat nu mai poate fi repostat
