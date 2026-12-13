\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- CargoExtra: RLS, flag, validări, flux comandă cu PIN, capacitate pe segmente, rezervare dublă, urmărire, rating, incident, admin.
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
-- ca t_err, dar verifică și că mesajul erorii conține un fragment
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

-- generatoare de cereri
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
    'recipient_name','Ion Popescu','recipient_phone','+40700170000') $$;
grant execute on function public.t_route(numeric, numeric, int), public.t_parcel(text, float8, float8, text, float8, float8, numeric) to anon, authenticated;

\set s1 a1700000-0000-0000-0000-000000000001
\set s2 a1700000-0000-0000-0000-000000000002
\set d1 a1700000-0000-0000-0000-000000000003
\set d2 a1700000-0000-0000-0000-000000000004
\set x1 a1700000-0000-0000-0000-000000000005
\set ad a1700000-0000-0000-0000-000000000009
insert into auth.users(id, email) values
 (:'s1','cx-s1@test.ro'), (:'s2','cx-s2@test.ro'), (:'d1','cx-d1@test.ro'), (:'d2','cx-d2@test.ro'), (:'x1','cx-x1@test.ro'), (:'ad','cx-admin@test.ro');
update profiles set is_admin = true where id = :'ad';

-- ===== flag oprit: doar administratorii scriu =====
select t_ok((select (extra_config()->>'enabled')::boolean = false and extra_config()->>'commission_pct' = '10' from (select 1) x), 'implicit: CargoExtra oprit, comision 10%');
set role authenticated;
select as_user(:'s1');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'Ana P.')$q$, 'flag oprit → non-admin refuzat la profil', '42501');
select as_user(:'ad');
select extra_upsert_profile('persoana_expeditor', 'Admin T.') is not null as _a \gset
select t_ok(true, 'flag oprit → administratorul poate scrie');
select admin_extra_settings('{"cargoextra_enabled": true}'::jsonb)->>'enabled' = 'true' as _e \gset
select t_ok(:'_e', 'administratorul activează modulul');

-- ===== profiluri =====
select as_user(:'s1'); select extra_upsert_profile('persoana_expeditor', 'Ana P.') is not null as _p \gset
select as_user(:'s2'); select extra_upsert_profile('persoana_expeditor', 'Bogdan M.') is not null as _p \gset
select as_user(:'d1'); select extra_upsert_profile('sofer_independent', 'Dan C.') is not null as _p \gset
select as_user(:'d2'); select extra_upsert_profile('sofer_independent', 'Dorin T.') is not null as _p \gset
select as_user(:'x1'); select extra_upsert_profile('persoana_expeditor', 'Xenia Z.') is not null as _p \gset
select t_err($q$select extra_upsert_profile('administrator', 'Xenia Z.')$q$, 'rol invalid respins', '22023');
select t_err($q$select extra_upsert_profile('firma_transport', 'Xenia Z.')$q$, 'rol de firmă fără firmă respins', '22023');
select t_err($q$select extra_upsert_profile('persoana_expeditor', 'X')$q$, 'nume prea scurt respins', '22023');
select t_ok((select count(*) from extra_profiles) = 1, 'fiecare utilizator își vede doar profilul propriu');
select t_err($q$update public.extra_profiles set verification = 'verificat'$q$, 'verificarea nu se poate seta direct', '42501');
select as_user(:'d1');
select extra_request_verification('Șofer independent, dubă proprie.') is not null as _v \gset
select t_ok((select verification from extra_profiles where user_id = :'d1') = 'in_verificare', 'cerere de verificare → în verificare');
select as_user(:'s1');
select t_err(format($q$select admin_extra_verify_profile(%L, 'verificat', false, 'ok')$q$, :'d1'), 'verificarea profilurilor e doar pentru admin', '42501');
select as_user(:'ad');
select t_ok((select count(*) from jsonb_array_elements(admin_extra_queue()->'profiles') x where x->>'user_id' = :'d1') = 1, 'profilul apare în coada adminului');
select admin_extra_verify_profile(:'d1', 'verificat', false, 'Documente verificate.');
reset role;
select t_ok((select count(*) from notifications where user_id = :'ad' and kind = 'extra') >= 1, 'adminii sunt notificați la cererea de verificare');
set role authenticated;

-- ===== trasee =====
select as_user(:'s1');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route()), 'expeditorul nu publică trasee', '42501');
select as_user(:'d1');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route(0, 30, 7)), 'abatere invalidă respinsă', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"path":[[46.77,23.59]]}'), 'path cu 1 punct respins', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"path":[[46.77,23.59],[100,23.0]]}'), 'latitudine în afara intervalului respinsă', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"path":[[46.77,23.59],[47.0,190.0]]}'), 'longitudine în afara intervalului respinsă', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"waypoints":[{"name":"A","country":"RO","lat":46.7,"lon":23.5}]}'), 'waypoints < 2 respinse', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"arrive_at":"2020-01-01T00:00:00Z"}'), 'sosire înainte de plecare respinsă', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route() || '{"accepted_categories":["arme"]}'), 'categorie neacceptată respinsă', '22023');
select t_err(format($q$select extra_publish_route(%L)$q$, t_route(0, 99999)), 'greutate peste 5000 kg respinsă', '22023');
select (extra_publish_route(t_route(20, 30, 5))).id as r1 \gset
select (extra_publish_route(t_route(0, 30, 5))).id as r3 \gset
select t_ok((select route_km between 1100 and 1150 and route_source = 'estimat' and status = 'activ' from extra_routes where id = :'r1'), 'route_km calculat pe server din path (× 1,22)');
select as_user(:'d2');
select (extra_publish_route(t_route(0, 30, 5))).id as r2 \gset
select t_err(format($q$select extra_set_route_favorite(%L, true)$q$, :'r1'), 'favorit doar pe traseul propriu', '42501');
select as_user(:'d1'); select extra_set_route_favorite(:'r3', true);
select t_ok((select favorite from extra_routes where id = :'r3'), 'traseu favorit');
select (extra_republish_route(:'r3', now() + interval '10 days', now() + interval '12 days')).id as r3b \gset
select t_ok((select status = 'activ' and not favorite from extra_routes where id = :'r3b'), 'republicare: copie nouă activă');
select extra_update_route_status(:'r3b', 'anulat');
select t_ok((select status from extra_routes where id = :'r3b') = 'anulat', 'traseu anulat de proprietar');
select t_err(format($q$select extra_update_route_status(%L, 'activ')$q$, :'r3b'), 'traseul anulat nu se mai reactivează', '22023');

-- ===== colete: validări =====
select as_user(:'s1');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"content_declared":false}'), 'content_declared=false respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"description":"Cutie cu muniție de vânătoare, foarte grea."}'), 'conținut interzis (muniție, cu diacritice) respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"description":"Trimit doua ARME de colectie si un pachet de haine."}'), 'conținut interzis (ARME, majuscule) respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"description":"Un plic cu bani cash pentru rude, nu contează."}'), 'bani cash respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"description":"Conținut necunoscut, ambalat în pungă neagră."}'), 'conținut necunoscut respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"description":"scurt"}'), 'descriere prea scurtă respinsă', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"weight_kg":5000}'), 'greutate peste 1000 kg respinsă', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"category":"explozibili"}'), 'categorie invalidă respinsă', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"deliver_by":"2020-01-01"}'), 'termen în trecut respins', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"from_lat":123}'), 'coordonate invalide respinse', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"pickup_mode":"adresa"}'), 'adresa de preluare obligatorie la mod „adresă”', '22023');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20) || '{"weight_kg":"abc"}'), 'valoare non-numerică respinsă', '22023');

-- ===== colete valide + notificarea „colet pe traseul tău” =====
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,20))).id as p1 \gset
select (extra_publish_parcel(t_parcel('Oradea',47.07,21.92,'München',48.14,11.58,20))).id as p2 \gset
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Iași',47.16,27.59,2))).id as p6 \gset
select t_ok((select code ~ '^CX-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$' and status = 'publicat' from extra_parcels where id = :'p1'), 'cod colet CX-XXXX-XXXX, fără 0/O/1/I');
select as_user(:'s2');
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,25))).id as p3 \gset
select (extra_publish_parcel(t_parcel('Budapesta',47.50,19.04,'München',48.14,11.58,25))).id as p4 \gset
select (extra_publish_parcel(t_parcel('Viena',48.21,16.37,'Cluj-Napoca',46.77,23.59,3))).id as p5 \gset
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Oradea',47.07,21.92,1))).id as p7 \gset
reset role;
select t_ok((select count(*) from notifications where user_id = :'d1' and dedupe_key = 'extra-match:' || :'r1' || ':' || :'p1') = 1, 'șoferul e notificat: colet nou pe traseul lui (dedupe extra-match)');
select t_ok((select count(*) from notifications where user_id = :'d1' and dedupe_key = 'extra-match:' || :'r1' || ':' || :'p6') = 0, 'fără notificare pentru colet în afara abaterii (Iași)');
select t_ok((select count(*) from notifications where user_id = :'d1' and dedupe_key = 'extra-match:' || :'r1' || ':' || :'p5') = 0, 'fără notificare pentru colet în sens opus');
select t_ok((select count(*) from notifications where user_id = :'s1' and dedupe_key like 'extra-match:%') = 0, 'expeditorul nu primește notificări de potrivire');
select t_ok(private.extra_forbidden('Doua arme de colectie') and not private.extra_forbidden('Armătură pentru bicicletă, haine și documente'), 'filtrul se potrivește pe cuvinte');
select t_ok((select p.weight_kg = 20 and pp.pickup_address is null and pp.recipient_name = 'Ion Popescu' from extra_parcels p join extra_parcel_private pp on pp.parcel_id = p.id where p.id = :'p1'), 'datele private salvate separat');
set role authenticated;

-- ===== RLS / vizibilitate înainte de comenzi =====
select as_user(:'x1');
select t_ok((select count(*) from extra_parcels) = 0 and (select count(*) from extra_parcel_private) = 0 and (select count(*) from extra_routes) = 0, 'alt utilizator nu vede colete, date private sau trasee ale altora');
select t_ok((select count(*) from extra_routes_public) = 3, 'traseele active sunt în view-ul public');
select t_ok((select count(*) from extra_parcels_public where description is not null and declared_value_eur is not null) = 7, 'autentificat: descriere și valoare declarată vizibile în view');
select t_ok((select count(*) from extra_parcels_public) = 7, 'toate coletele publicate sunt în view-ul public');
set role anon; select as_user('');
select t_ok((select count(*) from extra_parcels_public) = 7 and (select count(*) from extra_parcels_public where description is not null or declared_value_eur is not null) = 0, 'anon: view-ul public fără descriere și valoare declarată');
select t_ok((select count(*) from extra_routes_public) = 3, 'anon vede view-ul traseelor');
select t_err('select count(*) from public.extra_parcels', 'anon nu citește tabelul de colete', '42501');
select t_err('select count(*) from public.extra_parcel_private', 'anon nu citește datele private', '42501');
select t_err('select count(*) from public.extra_orders', 'anon nu citește comenzile', '42501');
select t_err('select count(*) from public.extra_order_secrets', 'anon nu citește secretele', '42501');
select t_err('select count(*) from public.extra_offers', 'anon nu citește ofertele', '42501');
select t_err($q$select extra_publish_parcel('{}')$q$, 'anon nu publică', '42501');
select t_err('select extra_my_activity()', 'anon nu cere activitatea', '42501');
select t_ok(extra_config()->>'cancel_free_hours' = '24', 'anon citește configurația publică');
set role authenticated;

-- ===== oferte / contraoferte =====
select as_user(:'d1');
select t_err(format($q$select extra_make_offer(%L, %L, 0, 'x')$q$, :'p1', :'r1'), 'preț 0 respins', '22023');
select t_err(format($q$select extra_make_offer(%L, %L, 70, 'x')$q$, :'p1', :'r2'), 'traseul altcuiva nu poate fi folosit', '42501');
select (extra_make_offer(:'p1', :'r1', 70, 'Pot prelua în Cluj, vineri.')).id as o1 \gset
select t_err(format($q$select extra_make_offer(%L, %L, 65, 'x')$q$, :'p1', :'r1'), 'o singură ofertă deschisă per colet și șofer', '22023');
select t_ok((select status from extra_parcels_public where id = :'p1') = 'oferta_primita', 'colet → oferta_primita');
select t_err(format($q$select extra_accept_offer(%L)$q$, :'o1'), 'autorul nu își acceptă propria ofertă', '42501');
select as_user(:'x1');
select t_err(format($q$select extra_accept_offer(%L)$q$, :'o1'), 'terții nu pot accepta', '42501');
select t_err(format($q$select extra_counter_offer(%L, 50)$q$, :'o1'), 'terții nu pot face contraofertă', '42501');
select t_ok((select count(*) from extra_offers) = 0, 'terții nu văd ofertele');
select as_user(:'s1');
select t_ok((select count(*) from extra_offers) = 1, 'expeditorul vede oferta');
select t_err(format($q$select extra_counter_offer(%L, 0)$q$, :'o1'), 'contraofertă invalidă respinsă', '22023');
select (extra_counter_offer(:'o1', 55)).status as st \gset
select t_ok(:'st' = 'contraoferta', 'contraofertă înregistrată');
select t_err(format($q$select extra_accept_offer(%L)$q$, :'o1'), 'cine a făcut ultima propunere nu o poate accepta', '42501');
select t_err(format($q$select extra_counter_offer(%L, 50)$q$, :'o1'), 'nici nu contraoferă propria propunere', '42501');

-- ===== acceptare: verificare profil șofer (D2 neverificat) =====
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": false}');
select as_user(:'d2');
select (extra_make_offer(:'p7', :'r2', 20, 'Merg prin Oradea.')).id as o7 \gset
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": true}');
select as_user(:'s2');
select t_errm(format($q$select extra_accept_offer(%L)$q$, :'o7'), 'șofer neverificat → acceptare refuzată', 'nu este verificat');
select as_user(:'ad');
select admin_extra_settings('{"cargoextra_require_verified_driver": false}');
select as_user(:'s2');
select (extra_accept_offer(:'o7')).id as or7 \gset
select t_ok((select status = 'rezervat' and confirmed_by_sender and not confirmed_by_driver from extra_orders where id = :'or7'), 'cu setarea oprită, șoferul neverificat primește comanda (rezervat, confirmat de expeditor)');
select t_ok((select count(*) from extra_parcel_private) = 4, 'expeditorul își vede datele private (4 colete)');
select as_user(:'d2');
select t_ok((select count(*) from extra_parcel_private) = 0, 'șoferul nu vede datele private înainte de confirmare');
select extra_confirm_order(:'or7') is not null as _c \gset
select t_ok((select count(*) from extra_parcel_private where parcel_id = :'p7') = 1, 'șoferul vede datele private după confirmare');
select t_err(format($q$select extra_confirm_order(%L)$q$, :'or7'), 'confirmare dublă respinsă', '22023');
select as_user(:'ad');
select admin_extra_settings('{"cargoextra_require_verified_driver": true}');

-- ===== anulare + conținut neconform =====
select as_user(:'s2');
select t_err(format($q$select extra_cancel_order(%L, 'x')$q$, :'or7'), 'motiv de anulare obligatoriu (≥ 5 caractere)', '22023');
select t_ok((select status from extra_parcels where id = :'p7') = 'rezervat', 'colet rezervat');
select t_err(format($q$select extra_cancel_parcel(%L)$q$, :'p7'), 'colet cu comandă nu se anulează direct', '22023');
select (extra_cancel_order(:'or7', 'M-am răzgândit, găsesc alt transport.')).status as st \gset
select t_ok(:'st' = 'anulat' and (select status from extra_parcels where id = :'p7') = 'publicat', 'anulare înainte de preluare → colet republicat');
select t_ok((select cancelled_by = 'client' from extra_orders where id = :'or7'), 'anulat de client');
-- re-rezervare după anulare (unicitatea e doar pe comenzile active)
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": false}');
select as_user(:'d2');
select (extra_make_offer(:'p7', :'r2', 22, null)).id as o7b \gset
select as_user(:'s2');
select (extra_accept_offer(:'o7b')).id as or7b \gset
select t_ok((select count(*) from extra_orders where parcel_id = :'p7') = 2, 'colet anulat poate fi rezervat din nou');
select as_user(:'d2'); select extra_confirm_order(:'or7b') is not null as _c \gset
select extra_advance_order(:'or7b', 'asteapta_preluarea') is not null as _a \gset
select as_user(:'s2'); select pickup_pin as pin7 from extra_order_secrets where order_id = :'or7b' \gset
select as_user(:'d2');
select (extra_confirm_pickup(:'or7b', :'pin7', 1.0, false)).status as st \gset
reset role;
select t_ok(:'st' = 'anulat' and (select cancelled_by = 'sofer' and cancel_reason = 'conținut neconform' and pickup_content_ok = false from extra_orders where id = :'or7b')
            and (select status from extra_parcels where id = :'p7') = 'anulat', 'conținut neconform la preluare → comandă anulată fără penalizare');
set role authenticated;
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": true}');

-- ===== ACCEPTARE P1 (contraofertă) → comandă OR1 =====
select as_user(:'d1');
select (extra_accept_offer(:'o1')).id as or1 \gset
select t_ok((select price_eur = 55 and commission_pct = 10 and commission_eur = 5.5 and net_eur = 49.5 and status = 'rezervat' and confirmed_by_driver and not confirmed_by_sender
                    and ref ~ '^CXO-[0-9]{4}-[0-9]{6}$' and pickup_km = 0 and drop_km > 600 and terms_snapshot->>'model' = 'provizoriu – nevalidat juridic' from extra_orders where id = :'or1'),
            'comandă la prețul contraofertei, comision 10%, km calculați pe server, model provizoriu în terms_snapshot');
select t_ok((select count(*) from extra_order_secrets) = 0, 'șoferul nu vede secretele (PIN-uri, token)');
select t_ok((select count(*) from extra_parcel_private where parcel_id = :'p1') = 0, 'șoferul nu vede datele private înainte ca expeditorul să confirme');
select t_err(format($q$select extra_confirm_pickup(%L, '123456', 20, true)$q$, :'or1'), 'preluare imposibilă înainte de confirmarea ambelor părți', '22023');
select as_user(:'s1');
select t_ok((select count(*) from extra_order_secrets) = 1, 'expeditorul își vede secretele');
select extra_confirm_order(:'or1') is not null as _c \gset
select t_ok((select status from extra_orders where id = :'or1') = 'confirmat', 'ambele confirmă → confirmat');
select pickup_pin as pin1, delivery_pin as dpin1, tracking_token as tok1 from extra_order_secrets where order_id = :'or1' \gset
select t_ok(:'pin1' ~ '^[0-9]{6}$' and :'dpin1' ~ '^[0-9]{6}$' and :'tok1' ~ '^[0-9a-f]{32}$', 'PIN-uri de 6 cifre și token de 32 hex');
select t_ok((select count(*) from extra_order_secrets) = 1, 'secrete vizibile doar expeditorului');
select as_user(:'x1');
select t_ok((select count(*) from extra_orders) = 0 and (select count(*) from extra_order_secrets) = 0 and (select count(*) from extra_order_events) = 0 and (select count(*) from extra_parcel_private) = 0, 'alt utilizator nu vede comenzi, secrete, evenimente, date private');
select as_user(:'d1');
select t_ok((select count(*) from extra_parcel_private where parcel_id = :'p1') = 1 and (select count(*) from extra_order_secrets) = 0, 'șoferul vede datele private doar după confirmare; secretele niciodată');
select t_ok((select count(*) from extra_parcels where id = :'p1') = 1, 'șoferul comenzii vede coletul');
select t_ok((select count(*) from extra_offers where parcel_id = :'p1' and status = 'acceptata') = 1, 'oferta e marcată acceptată');

-- ===== rezervare dublă / alte oferte expirate =====
select as_user(:'d2');
select t_err(format($q$select extra_make_offer(%L, %L, 30, 'x')$q$, :'p1', :'r2'), 'coletul rezervat nu mai primește oferte', '22023');

-- ===== capacitate: P2 se suprapune cu P1 pe [Oradea, Viena]; 20 + 20 > 30 =====
select as_user(:'s1');
select t_err(format($q$select extra_request_transport(%L, %L, 10, 'x')$q$, :'r1', :'p2'), 'preț sub minimul traseului respins', '22023');
select (extra_request_transport(:'r1', :'p2', 25, 'Vă rog, Oradea → München.')).id as o2 \gset
select as_user(:'d1');
select t_errm(format($q$select extra_accept_offer(%L)$q$, :'o2'), 'al doilea colet suprapus depășește greutatea → refuzat', 'Capacitatea de greutate');
select t_ok((select status from extra_offers where id = :'o2') = 'activa' and (select status from extra_parcels_public where id = :'p2') = 'oferta_primita', 'refuzul nu schimbă starea (tranzacție atomică)');
select t_ok((select free_weight_kg = 10 from extra_routes_public where id = :'r1'), 'capacitatea rămasă pe cel mai încărcat segment = 10 kg');
select t_ok((select free_weight_kg = 30 from extra_routes_public where id = :'r3'), 'traseul liber are toată capacitatea');

-- ===== sens opus și abatere =====
select (extra_make_offer(:'p5', :'r3', 30, 'Viena → Cluj?')).id as o5 \gset
select (extra_make_offer(:'p6', :'r3', 30, 'Iași?')).id as o6 \gset
select as_user(:'s2');
select t_errm(format($q$select extra_accept_offer(%L)$q$, :'o5'), 'colet în sens opus refuzat', 'sens opus');
select as_user(:'s1');
select t_errm(format($q$select extra_accept_offer(%L)$q$, :'o6'), 'colet în afara abaterii refuzat', 'abaterea maximă');

-- ===== segmente disjuncte: P3 [Cluj, Oradea) + P4 [Budapesta, München) cu 25 kg, capacitate 30 =====
select as_user(:'d1');
select (extra_make_offer(:'p3', :'r3', 40, null)).id as o3 \gset
select (extra_make_offer(:'p4', :'r3', 50, null)).id as o4 \gset
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": false}');
select as_user(:'d2');
select (extra_make_offer(:'p3', :'r2', 35, null)).id as o3b \gset
select as_user(:'ad'); select admin_extra_settings('{"cargoextra_require_verified_driver": true}');
select as_user(:'s2');
select (extra_accept_offer(:'o3')).id as or3 \gset
select (extra_accept_offer(:'o4')).id as or4 \gset
select t_ok((select count(*) from extra_orders where route_id = :'r3' and status = 'rezervat') = 2, 'două colete pe segmente disjuncte, aceeași greutate → ambele acceptate');
select t_ok((select status from extra_offers where id = :'o3b') = 'expirata', 'oferta concurentă pe același colet a expirat la acceptare');
select t_err(format($q$select extra_accept_offer(%L)$q$, :'o3b'), 'a doua ofertă pe același colet nu mai poate fi acceptată', '22023');
reset role;
select t_err(format($q$insert into extra_orders(parcel_id, offer_id, driver_user, sender_user, price_eur, commission_pct, commission_eur, net_eur, pickup_km, drop_km, weight_kg, volume_l, terms_version, terms_snapshot)
  select parcel_id, %L, driver_user, sender_user, price_eur, commission_pct, commission_eur, net_eur, pickup_km, drop_km, weight_kg, volume_l, terms_version, terms_snapshot from extra_orders where id = %L$q$, :'o3b', :'or3'),
  'unicitatea pe colet (plasă de siguranță) blochează rezervarea dublă', '23505');
set role authenticated;

-- ===== mesagerie =====
select as_user(:'d1');
select extra_send_message(:'p1', :'d1', 'Bună! Vă sun vineri dimineața pentru predare.') is not null as _m \gset
select t_err(format($q$select extra_send_message(%L, %L, 'x')$q$, :'p2', :'d2'), 'nu poți scrie într-un fir al altcuiva', '42501');
select as_user(:'x1');
select t_ok((select count(*) from extra_messages) = 0, 'terții nu văd mesajele');
select t_err(format($q$select extra_thread(%L, %L)$q$, :'p1', :'d1'), 'terții nu citesc firul', '42501');
select as_user(:'s1');
select t_ok(jsonb_array_length(extra_thread(:'p1', :'d1')) = 1, 'expeditorul citește firul');
select t_ok((select (x->>'unread')::int = 1 from jsonb_array_elements(extra_my_activity()->'threads') x limit 1), 'fir cu 1 mesaj necitit în activitate');
select extra_send_message(:'p1', :'d1', 'Perfect, vă aștept.') is not null as _m \gset
select extra_mark_thread_read(:'p1', :'d1');
select t_ok((select count(*) from extra_messages where read_at is not null) = 1, 'marcare citit doar pentru mesajele celeilalte părți');
select t_err($q$update public.extra_messages set body = 'modificat'$q$, 'mesajele nu se modifică direct', '42501');
reset role;
select t_err($q$update extra_messages set body = 'modificat'$q$, 'mesajele sunt imuabile (cu excepția read_at)', '42501');
select t_ok((select count(*) from notifications where user_id = :'d1' and dedupe_key like 'extra-msg:%') = 1, 'notificare de mesaj (cu dedupe pe oră)');
set role authenticated;

-- ===== detaliu colet =====
select as_user(:'x1');
select t_ok(extra_parcel_detail(:'p6')->>'role' = 'viewer' and not (extra_parcel_detail(:'p6') ? 'offers') and extra_parcel_detail(:'p6')->'private' = 'null'::jsonb and extra_parcel_detail(:'p6')->'order' = 'null'::jsonb, 'detaliu public pentru terți: fără oferte și date private');
select t_err(format($q$select extra_parcel_detail(%L)$q$, :'p1'), 'colet rezervat: detaliul nu e accesibil terților', '42501');
select as_user(:'s1');
select t_ok(extra_parcel_detail(:'p1')->>'role' = 'sender' and extra_parcel_detail(:'p1') ? 'offers' and extra_parcel_detail(:'p1') ? 'secrets' and extra_parcel_detail(:'p1')->'private'->>'recipient_name' = 'Ion Popescu', 'expeditorul vede oferte, secrete și date private');
select as_user(:'d1');
select t_ok(extra_parcel_detail(:'p1')->>'role' = 'driver' and not (extra_parcel_detail(:'p1') ? 'secrets') and extra_parcel_detail(:'p1')->'private'->>'recipient_name' = 'Ion Popescu', 'șoferul confirmat vede datele private, dar nu secretele');
select t_ok(not (extra_parcel_detail(:'p3') ? 'secrets') and extra_parcel_detail(:'p3')->'private' = 'null'::jsonb, 'șoferul cu comandă neconfirmată de el: fără date private');
select t_ok((select count(*) from jsonb_array_elements(extra_my_activity()->'orders') x where x->>'my_role' = 'sofer' and (x->'parcel'->>'code') is not null) >= 3
            and jsonb_array_length(extra_my_activity()->'secrets') = 0
            and (select count(*) from jsonb_array_elements(extra_my_activity()->'orders') x where x->>'private' is not null) = 1, 'my_activity (șofer): comenzi cu info colet, fără secrete, date private doar pe comanda confirmată');
select as_user(:'s1');
select t_ok(jsonb_array_length(extra_my_activity()->'secrets') = 1 and jsonb_array_length(extra_my_activity()->'parcels') = 3 and jsonb_array_length(extra_my_activity()->'offers') >= 2, 'my_activity (expeditor): secrete proprii, colete, oferte');

-- ===== fluxul comenzii OR1: PIN, preluare, livrare =====
select as_user(:'d1');
select t_err(format($q$select extra_advance_order(%L, 'in_tranzit')$q$, :'or1'), 'tranziție nepermisă (confirmat → in_tranzit)', '22023');
select extra_advance_order(:'or1', 'asteapta_preluarea') is not null as _a \gset
select t_err(format($q$select extra_advance_order(%L, 'livrat')$q$, :'or1'), 'livrarea nu se setează direct (doar cu PIN)', '22023');
reset role;
select case when :'pin1' = '000000' then '111111' else '000000' end as badpin \gset
set role authenticated; select as_user(:'d1');
select (extra_confirm_pickup(:'or1', :'badpin', 20, true)).status as st \gset
select t_ok(:'st' = 'asteapta_preluarea' and (select pin_error like 'PIN incorect%' from extra_orders where id = :'or1'), 'PIN greșit la preluare: comanda rămâne neschimbată, cu pin_error');
select t_err(format($q$select extra_confirm_pickup(%L, %L, 0, true)$q$, :'or1', :'pin1'), 'greutate invalidă respinsă', '22023');
select as_user(:'s1');
select t_ok((select pin_attempts = 1 from extra_order_secrets where order_id = :'or1'), 'încercarea greșită a fost înregistrată (persistă)');
select as_user(:'x1');
select t_err(format($q$select extra_confirm_pickup(%L, %L, 20, true)$q$, :'or1', :'pin1'), 'doar șoferul comenzii preia', '42501');
select as_user(:'s1');
select t_err(format($q$select extra_confirm_pickup(%L, %L, 20, true)$q$, :'or1', :'pin1'), 'expeditorul nu confirmă preluarea', '42501');
select as_user(:'d1');
select (extra_confirm_pickup(:'or1', :'pin1', 19.6, true)).status as st \gset
select t_ok(:'st' = 'preluat' and (select pickup_weight_kg = 19.6 and pin_error is null and pickup_confirmed_at is not null from extra_orders where id = :'or1'), 'PIN corect → preluat');
select t_err(format($q$select extra_cancel_order(%L, 'Vreau să anulez acum.')$q$, :'or1'), 'anulare după preluare refuzată', '22023');
select as_user(:'s1');
select t_err(format($q$select extra_cancel_order(%L, 'Vreau să anulez acum.')$q$, :'or1'), 'anulare după preluare refuzată și pentru client', '22023');
select t_err(format($q$select extra_rate(%L, 5, '{}', 'x')$q$, :'or1'), 'rating înainte de livrare refuzat', '22023');
select as_user(:'d1');
select extra_advance_order(:'or1', 'in_tranzit') is not null as _a \gset
-- urmărire (anon)
set role anon; select as_user('');
select extra_track(:'tok1') as tr \gset
select t_ok(:'tr'::jsonb->>'status' = 'in_tranzit' and :'tr'::jsonb->>'delivery_pin' = :'dpin1' and :'tr'::jsonb->>'code' is not null and :'tr'::jsonb->>'from_city' = 'Cluj-Napoca', 'extra_track cu token corect: status și PIN de livrare');
select t_ok(not (:'tr'::jsonb::text ~* '(popescu|\+40700|pickup_pin|recipient|address|phone)'), 'extra_track nu expune nume, telefoane, adrese sau PIN-ul de preluare');
select t_ok(extra_track('00000000000000000000000000000000') is null and extra_track('abc') is null and extra_track(null) is null, 'extra_track cu token greșit/invalid → null');
set role authenticated; select as_user(:'d1');
select (extra_confirm_delivery(:'or1', case when :'dpin1' = '000000' then '111111' else '000000' end)).status as st \gset
select t_ok(:'st' = 'in_tranzit', 'PIN de livrare greșit: neschimbat');
select (extra_confirm_delivery(:'or1', :'dpin1')).status as st \gset
select t_ok(:'st' = 'livrat' and (select delivered_at is not null from extra_orders where id = :'or1') and (select status from extra_parcels where id = :'p1') = 'livrat', 'PIN corect → livrat, colet livrat');
select t_err(format($q$select extra_confirm_delivery(%L, %L)$q$, :'or1', :'dpin1'), 'a doua livrare refuzată', '22023');

-- ===== rating =====
select as_user(:'x1');
select t_err(format($q$select extra_rate(%L, 5, '{}', 'x')$q$, :'or1'), 'doar părțile evaluează', '42501');
select as_user(:'s1');
select t_err(format($q$select extra_rate(%L, 6, '{}', 'x')$q$, :'or1'), 'nota trebuie să fie 1–5', '22023');
select t_err(format($q$select extra_rate(%L, 5, '{"plata":5}', 'x')$q$, :'or1'), 'criteriu din alt rol respins', '22023');
select t_err(format($q$select extra_rate(%L, 5, '{"punctualitate":9}', 'x')$q$, :'or1'), 'criteriu peste 5 respins', '22023');
select (extra_rate(:'or1', 5, '{"punctualitate":5,"comunicare":5,"stare_colet":4,"respectare_pret":5}', 'Totul a mers perfect.')).id as rt1 \gset
select t_err(format($q$select extra_rate(%L, 4, '{}', 'x')$q$, :'or1'), 'dublu rating refuzat', '22023');
select as_user(:'d1');
select (extra_rate(:'or1', 4, '{"descriere_corecta":5,"plata":4}', null)).ratee_role as rr \gset
select t_ok(:'rr' = 'client', 'șoferul evaluează clientul (rol client)');
set role anon; select as_user('');
select t_ok((extra_user_rating(:'d1')->>'count')::int = 1 and (extra_user_rating(:'d1')->>'avg')::numeric = 5 and (extra_user_rating(:'d1')->>'delivered')::int = 1, 'extra_user_rating (anon): medie, număr, livrări');
set role authenticated;
select as_user(:'x1');
select t_err('select count(*) from public.extra_ratings', 'recenziile nu se citesc direct din tabel', '42501');
select as_user(:'s1');
select t_err(format($q$select extra_dispute_rating(%L, 'Nu e a mea.')$q$, :'rt1'), 'autorul nu își contestă recenzia', '42501');
select as_user(:'d1');
select t_err(format($q$select extra_dispute_rating(%L, 'x')$q$, :'rt1'), 'motivul contestării e obligatoriu', '22023');
select extra_dispute_rating(:'rt1', 'Nota nu reflectă situația reală.');
select as_user(:'ad');
select t_ok((select count(*) from jsonb_array_elements(admin_extra_queue()->'ratings') x where x->>'id' = :'rt1') = 1, 'recenzia contestată apare în coada adminului');
select admin_extra_resolve_rating(:'rt1', true, 'Recenzie ascunsă după analiză.');
select t_ok((extra_user_rating(:'d1')->>'count')::int = 0, 'recenzia ascunsă nu mai contează în agregat');

-- ===== PIN: blocare după 5 încercări greșite (OR4) =====
select as_user(:'d1'); select extra_confirm_order(:'or4') is not null as _c \gset
select extra_confirm_order(:'or3') is not null as _c \gset
select extra_advance_order(:'or4', 'asteapta_preluarea') is not null as _a \gset
reset role;
select pickup_pin as pin4, case when pickup_pin = '000000' then '111111' else '000000' end as bad4 from extra_order_secrets where order_id = :'or4' \gset
set role authenticated; select as_user(:'d1');
select extra_confirm_pickup(:'or4', :'bad4', 25, true) is not null as _a1 \gset
select extra_confirm_pickup(:'or4', :'bad4', 25, true) is not null as _a2 \gset
select extra_confirm_pickup(:'or4', :'bad4', 25, true) is not null as _a3 \gset
select extra_confirm_pickup(:'or4', :'bad4', 25, true) is not null as _a4 \gset
select t_ok((select pin_error like '%Încercări rămase: 1%' from extra_orders where id = :'or4'), 'după 4 greșeli: o încercare rămasă');
select extra_confirm_pickup(:'or4', :'bad4', 25, true) is not null as _a5 \gset
select t_ok((select pin_error like '%blocată%' and status = 'asteapta_preluarea' from extra_orders where id = :'or4'), 'a 5-a greșeală blochează comanda');
select t_err(format($q$select extra_confirm_pickup(%L, %L, 25, true)$q$, :'or4', :'pin4'), 'după 5 greșeli: refuz chiar și cu PIN corect', '42501');
reset role;
select t_ok((select count(*) from notifications where user_id = :'ad' and dedupe_key = 'extra-pin:' || :'or4' || ':' || :'ad') = 1, 'adminii sunt notificați la blocarea PIN-ului');
select t_ok((select pin_attempts = 5 from extra_order_secrets where order_id = :'or4'), 'pin_attempts = 5');
set role authenticated;

-- ===== incident (OR3) =====
select as_user(:'x1');
select t_err(format($q$select extra_report_incident(%L, 'colet_pierdut', 'Descriere suficient de lungă pentru incident.')$q$, :'or3'), 'doar părțile raportează incidente', '42501');
select as_user(:'s2');
select t_err(format($q$select extra_report_incident(%L, 'colet_pierdut', 'scurt')$q$, :'or3'), 'descriere prea scurtă respinsă', '22023');
select t_err(format($q$select extra_report_incident(%L, 'altceva', 'Descriere suficient de lungă pentru incident.')$q$, :'or3'), 'tip de incident invalid respins', '22023');
select (extra_report_incident(:'or3', 'intarziere', 'Șoferul nu a ajuns la ora stabilită și nu răspunde.')).id as i1 \gset
select t_ok((select status from extra_orders where id = :'or3') = 'incident', 'incident → comanda trece în „incident”');
select as_user(:'d1');
select extra_respond_incident(:'i1', 'Am avut o defecțiune, ajung mâine.');
select t_ok((select status = 'raspuns_primit' from extra_incidents where id = :'i1'), 'răspunsul celeilalte părți');
select as_user(:'s2');
select t_err(format($q$select extra_respond_incident(%L, 'Reporterul nu poate răspunde.')$q$, :'i1'), 'reporterul nu răspunde la propriul incident', '42501');
select t_err(format($q$select admin_extra_decide_incident(%L, 'rezolvat', 'ok ok ok')$q$, :'i1'), 'decizia e doar a adminului', '42501');
select as_user(:'ad');
select t_err(format($q$select admin_extra_decide_incident(%L, 'rezolvat', 'x')$q$, :'i1'), 'decizia cere motivare', '22023');
select admin_extra_decide_incident(:'i1', 'rezolvat', 'Părțile s-au înțeles, livrare reprogramată.');
select t_ok((select status from extra_orders where id = :'or3') = 'confirmat', 'incident rezolvat → comanda revine la statusul anterior');

-- ===== administrare =====
select as_user(:'s1');
select t_err($q$select admin_extra_stats()$q$, 'statisticile sunt doar pentru admin', '42501');
select t_err($q$select admin_extra_queue()$q$, 'coada de moderare e doar pentru admin', '42501');
select t_err($q$select admin_extra_settings('{"cargoextra_enabled": false}')$q$, 'setările sunt doar pentru admin', '42501');
select t_err(format($q$select admin_extra_moderate('parcel', %L, true, 'Motiv de test')$q$, :'p6'), 'moderarea e doar pentru admin', '42501');
select as_user(:'ad');
select t_err($q$select admin_extra_settings('{"cheie_necunoscuta": 1}')$q$, 'setare necunoscută respinsă', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_commission_pct": 99}')$q$, 'comision peste 50% respins', '22023');
select t_err($q$select admin_extra_settings('{"cargoextra_enabled": "da"}')$q$, 'tip invalid respins', '22023');
select admin_extra_settings('{"cargoextra_commission_pct": 12, "cargoextra_promo_zero_until": "2099-01-01"}')->>'commission_pct' = '12' as _s \gset
select t_ok(:'_s', 'admin modifică comisionul și promoția');
select admin_extra_settings('{"cargoextra_commission_pct": 10, "cargoextra_promo_zero_until": null}') is not null as _s \gset
select admin_extra_stats() as st \gset
select t_ok((:'st'::jsonb->>'parcels_published')::int = 7 and (:'st'::jsonb->>'parcels_transported')::int = 1 and :'st'::jsonb ? 'top_routes' and :'st'::jsonb ? 'orders_by_status'
            and (:'st'::jsonb->>'commissions_eur')::numeric = 5.5 and (:'st'::jsonb->>'incidents_open')::int = 0, 'admin_extra_stats: colete, livrate, comisioane, incidente, top rute');
select t_ok((select count(*) from extra_orders) >= 5 and (select count(*) from extra_order_secrets) >= 4 and (select count(*) from extra_incidents) = 1, 'adminul vede comenzi, secrete, incidente');
select admin_extra_moderate('parcel', :'p6', true, 'Test moderare anunț.');
select t_ok((select status from extra_parcels where id = :'p6') = 'ascuns' and (select count(*) from extra_parcels_public where id = :'p6') = 0, 'anunț ascuns dispare din view-ul public');
select admin_extra_moderate('parcel', :'p6', false, null);
select t_ok((select status from extra_parcels where id = :'p6') = 'publicat', 'anunț re-afișat');
select t_err(format($q$select admin_extra_moderate('parcel', %L, true, 'Motiv de test')$q$, :'p4'), 'colet cu comandă nu se ascunde', '22023');

-- ===== scrieri directe interzise =====
select as_user(:'s1');
select t_err($q$insert into public.extra_orders(parcel_id) values (gen_random_uuid())$q$, 'insert direct în comenzi interzis', '42501');
select t_err($q$update public.extra_orders set price_eur = 1$q$, 'update direct în comenzi interzis', '42501');
select t_err($q$delete from public.extra_offers$q$, 'delete direct pe oferte interzis', '42501');
select t_err($q$update public.extra_order_secrets set pickup_pin = '000000'$q$, 'secretele nu se modifică direct', '42501');
select t_err($q$insert into public.extra_parcels(code) values ('CX-AAAA-BBBB')$q$, 'insert direct în colete interzis', '42501');
select t_err($q$insert into public.extra_ratings(order_id) values (gen_random_uuid())$q$, 'insert direct în rating-uri interzis', '42501');
reset role;
select t_err($q$update extra_order_events set event = 'x'$q$, 'evenimentele comenzii sunt imuabile', '42501');
select t_ok((select count(*) from audit_log where tbl = 'extra_orders') >= 5 and (select count(*) from audit_log where tbl = 'extra_parcels') >= 7, 'modificările sunt în jurnalul de audit');
select t_ok((select count(*) from extra_order_events where order_id = :'or1') >= 6, 'istoricul comenzii e păstrat');

-- ===== flag oprit din nou =====
update private.app_settings set value = 'false' where key = 'cargoextra_enabled';
set role authenticated;
select as_user(:'s1');
select t_err(format($q$select extra_publish_parcel(%L)$q$, t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,2)), 'flag oprit → publicarea e refuzată non-adminului', '42501');
select t_err(format($q$select extra_make_offer(%L, %L, 10, null)$q$, :'p6', :'r1'), 'flag oprit → oferta refuzată', '42501');
select as_user(:'ad');
select (extra_publish_parcel(t_parcel('Cluj-Napoca',46.77,23.59,'Viena',48.21,16.37,2))).id is not null as _ok \gset
select t_ok(:'_ok', 'flag oprit → administratorul poate publica');
