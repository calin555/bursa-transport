\set ON_ERROR_STOP 1
-- Agregate pe constructbursa.ro: emailurile de notificare au linkul și numele din setări (agg_site_url, agg_brand).
reset role;
grant execute on function public.t_ok(boolean, text) to anon, authenticated;
\set u 'a9980000-0000-0000-0000-000000000001'
insert into auth.users(id, email) values (:'u', 'u-cb@test.ro');
insert into public.agg_members(user_id) values (:'u') on conflict do nothing;
select public.t_ok((select value #>> '{}' from private.app_settings where key = 'agg_site_url') = 'https://constructbursa.ro/', 'adresa implicită e constructbursa.ro');
select private.agg_notify(:'u', 'cerere', 'Cerere nouă: Nisip, 10 tone', 'Text', '#/cerere/1');
select public.t_ok((select subject from public.email_outbox where to_email = 'u-cb@test.ro' order by id desc limit 1) = 'ConstructBursa: Cerere nouă: Nisip, 10 tone', 'subiect cu ConstructBursa');
select public.t_ok((select body from public.email_outbox where to_email = 'u-cb@test.ro' order by id desc limit 1) like '%Detalii: https://constructbursa.ro/#/cerere/1', 'link spre constructbursa.ro');
update private.app_settings set value = '"https://cargobursa.ro/dev/agregate/"' where key = 'agg_site_url';
select private.agg_notify(:'u', 'cerere', 'Alta', 'Text', '#/cerere/2');
select public.t_ok((select body from public.email_outbox where to_email = 'u-cb@test.ro' order by id desc limit 1) like '%https://cargobursa.ro/dev/agregate/#/cerere/2', 'adresa se poate schimba (previzualizarea dev)');
update private.app_settings set value = '"https://constructbursa.ro/"' where key = 'agg_site_url';
