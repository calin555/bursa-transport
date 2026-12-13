\set ON_ERROR_STOP 1
-- Contor de vizite fără cookies + numele CargoBursa în emailuri
reset role;
insert into auth.users(id, email) values ('a8000000-0000-0000-0000-000000000001','sv-user@test.ro'), ('a8000000-0000-0000-0000-000000000009','sv-admin@test.ro');
update profiles set is_admin = true where id = 'a8000000-0000-0000-0000-000000000009';

set role anon;
select set_config('request.headers', '{"user-agent":"Mozilla/5.0 (iPhone)"}', false);
select public.record_site_visit('/', 'email', 'expeditori-cluj', 'mail.google.com');
select public.record_site_visit('/', 'email', 'expeditori-cluj', 'mail.google.com');
select public.record_site_visit('/incarcaturi', 'Email', 'Expeditori-Cluj<script>', null);
select public.record_site_visit('', null, null, null);                         -- cale goală: ignorat
select public.record_site_visit('/<script>alert(1)</script>', null, null, null); -- caractere nepermise: ignorat
select public.record_site_visit(repeat('/a', 60), null, null, null);           -- prea lungă: ignorat
select public.record_site_visit('/', null, null, 'evil host/with path');       -- referrer invalid → gol
select set_config('request.headers', '{"user-agent":"Googlebot/2.1"}', false);
select public.record_site_visit('/', null, null, null);                        -- robot: ignorat
select set_config('request.headers', '', false);
do $$ begin perform 1 from public.site_visits_daily; raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok anon nu citește direct tabelul de vizite'; end $$;
do $$ begin perform * from public.admin_site_traffic(30); raise exception 'SHOULD FAIL';
exception when insufficient_privilege or raise_exception then raise notice 'ok anon nu vede raportul de trafic'; end $$;

reset role;
select t_ok((select visits from site_visits_daily where path = '/' and utm_source = 'email' and utm_campaign = 'expeditori-cluj' and referrer_host = 'mail.google.com') = 2, 'vizitele din aceeași zi/sursă se adună');
select t_ok((select visits from site_visits_daily where path = '/incarcaturi' and utm_source = 'email' and utm_campaign = 'expeditori-clujscript') = 1, 'UTM-ul e curățat (litere mici, fără caractere speciale)');
select t_ok((select count(*) from site_visits_daily where path not in ('/', '/incarcaturi')) = 0, 'căile goale, prea lungi sau cu caractere nepermise sunt ignorate');
select t_ok((select visits from site_visits_daily where path = '/' and utm_source = '' and referrer_host = '') = 1, 'referrer invalid se salvează gol; robotul nu e numărat');
select t_ok((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'site_visits_daily'
             and column_name ~ '(ip|user_agent|cookie|session|user_id|device|fingerprint)') = 0, 'tabelul nu are coloane cu date personale');

set role authenticated;
select as_user('a8000000-0000-0000-0000-000000000001');
do $$ begin perform * from public.admin_site_traffic(30); raise exception 'SHOULD FAIL';
exception when insufficient_privilege then raise notice 'ok utilizatorul obișnuit nu vede traficul'; end $$;
select as_user('a8000000-0000-0000-0000-000000000009');
select t_ok((select sum(visits) from public.admin_site_traffic(30)) = 4, 'administratorul vede traficul agregat');
reset role;
select t_ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.prosrc like '%''Bursa Transport: ''%'), 'emailurile de notificare folosesc numele CargoBursa');
select t_ok(exists (select 1 from pg_proc p where p.prosrc like '%''CargoBursa: ''%'), 'prefixul CargoBursa e în funcțiile de notificare');
