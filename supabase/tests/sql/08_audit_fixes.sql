\set ON_ERROR_STOP 1
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.as_claims(jsonb) to anon, authenticated;
-- Remedierile din auditul din 6 decembrie 2026
reset role;
-- ---------- C-1: source_url doar https://…facebook.com/ ----------
select t_ok(private.is_fb_url('https://www.facebook.com/groups/123/posts/456/') and private.is_fb_url('https://m.facebook.com/story.php?id=1')
            and private.is_fb_url('https://fb.com/x') and private.is_fb_url(null), 'linkurile Facebook https sunt acceptate');
select t_ok(not private.is_fb_url('javascript:alert(1)') and not private.is_fb_url('JavaScript://www.facebook.com/%0aalert(1)')
            and not private.is_fb_url('data:text/html,<script>') and not private.is_fb_url('http://www.facebook.com/x')
            and not private.is_fb_url('https://facebook.com.evil.ro/x') and not private.is_fb_url('https://evilfacebook.com/x')
            and not private.is_fb_url('https://www.facebook.com/x" onmouseover="a'), 'javascript:, data:, http:, domenii false și ghilimele sunt respinse');

insert into auth.users(id, email) values ('a0d10000-0000-0000-0000-000000000001','audit-ship@test.ro'), ('a0d10000-0000-0000-0000-000000000002','audit-carr@test.ro');
set role authenticated;
select as_user('a0d10000-0000-0000-0000-000000000001');
select (register_company('Audit Expeditor SRL','shipper','RO8001','Cluj','+40700800100','Ana')).id is not null as r \gset
select as_user('a0d10000-0000-0000-0000-000000000002');
select (register_company('Audit Trans SRL','carrier','RO8002','Cluj','+40700800200','Dan')).id is not null as r \gset
reset role; update companies set commercial_status = 'approved' where name like 'Audit %'; set role authenticated;

select as_user('a0d10000-0000-0000-0000-000000000001');
do $$ begin
  insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, source, source_url)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Munchen','DE','prelata',20,1100,'contact','facebook','javascript:alert(document.domain)');
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok încărcare cu link javascript: respinsă';
end $$;
insert into loads(shipper_company_id, created_by, from_city, from_country, to_city, to_country, vehicle_type, weight_t, distance_km, bid_mode, source, source_url)
values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','Munchen','DE','prelata',20,1100,'contact','facebook','https://www.facebook.com/groups/1/posts/2/');
select t_ok((select count(*) from loads_public where created_by = auth.uid() and source_url like 'https://www.facebook.com/%') = 1, 'încărcare cu link Facebook valid acceptată');

select as_user('a0d10000-0000-0000-0000-000000000002');
do $$ begin
  insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source, source_url)
  values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','facebook','data:text/html,<script>alert(1)</script>');
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok camion cu link data: respins';
end $$;
insert into trucks(carrier_company_id, created_by, loc_city, loc_country, vehicle_type, source, source_url)
values (private.my_company_id(), auth.uid(), 'Cluj-Napoca','RO','prelata','facebook','https://www.facebook.com/groups/1/posts/3/');
do $$ begin
  update trucks set source_url = 'javascript:alert(1)' where created_by = auth.uid();
  raise exception 'SHOULD FAIL';
exception when check_violation then raise notice 'ok linkul nu poate fi schimbat ulterior în javascript:';
end $$;

-- ---------- M-4: licența / CMR verificate nu se modifică din client ----------
reset role;
update companies set transport_license = 'LIC-1', license_verified = true, cmr_insurance_eur = 100000, cmr_insurance_valid_until = current_date + 100, cmr_verified = true
 where name = 'Audit Trans SRL';
set role authenticated;
select as_user('a0d10000-0000-0000-0000-000000000002');
do $$ begin
  update companies set transport_license = 'LIC-FALS' where id = private.my_company_id();
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok licența verificată nu se poate înlocui';
end $$;
do $$ begin
  update companies set cmr_insurance_eur = 5000000 where id = private.my_company_id();
  raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok suma CMR verificată nu se poate umfla';
end $$;
update companies set fleet_size = 7 where id = private.my_company_id();
select t_ok((select fleet_size = 7 from companies where id = private.my_company_id()), 'celelalte câmpuri rămân editabile');
reset role;
update companies set license_verified = false where name = 'Audit Trans SRL';
set role authenticated;
select as_user('a0d10000-0000-0000-0000-000000000002');
update companies set transport_license = 'LIC-2' where id = private.my_company_id();
select t_ok((select transport_license = 'LIC-2' from companies where id = private.my_company_id()), 'licența neverificată rămâne editabilă');

-- ---------- M-1: IP-ul clientului ----------
reset role;
select set_config('request.headers', '{"x-forwarded-for":"6.6.6.6, 10.0.0.1","cf-connecting-ip":"1.2.3.4"}', false);
select t_ok(private.client_ip() = '1.2.3.4', 'cf-connecting-ip are prioritate față de X-Forwarded-For');
select set_config('request.headers', '{"x-forwarded-for":"6.6.6.6, 10.0.0.1"}', false);
select t_ok(private.client_ip() = '10.0.0.1', 'fără cf-connecting-ip se ia ultimul hop (pus de proxy), nu primul (pus de client)');
select set_config('request.headers', '', false);
select t_ok(private.client_ip() = '', 'fără antete: IP gol');

-- ---------- M-2: limită de înregistrări per IP ----------
insert into auth.users(id, email) select ('a0d20000-0000-0000-0000-00000000000' || i)::uuid, 'ip' || i || '@test.ro' from generate_series(1, 6) i;
set role authenticated;
select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9"}', false);
do $$ declare i int; begin
  for i in 1..5 loop
    perform set_config('request.jwt.claim.sub', 'a0d20000-0000-0000-0000-00000000000' || i, false);
    perform register_company('IP Firma ' || i || ' SRL', 'carrier', 'RO97' || i, 'Cluj', '+4070097000' || i, 'X');
  end loop;
  raise notice 'ok 5 înregistrări de pe același IP permise';
end $$;
select as_user('a0d20000-0000-0000-0000-000000000006');
do $$ begin
  perform register_company('IP Firma 6 SRL', 'carrier', 'RO976', 'Cluj', '+40700970006', 'X');
  raise exception 'SHOULD FAIL';
exception when sqlstate 'P0429' then raise notice 'ok a 6-a înregistrare de pe același IP blocată';
end $$;
select set_config('request.headers', '{"cf-connecting-ip":"8.8.8.8"}', false);
select t_ok((register_company('IP Firma 6 SRL', 'carrier', 'RO976', 'Cluj', '+40700970006', 'X')).id is not null, 'de pe alt IP înregistrarea merge');
select set_config('request.headers', '', false);
reset role;
