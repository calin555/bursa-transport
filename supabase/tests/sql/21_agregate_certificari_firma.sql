\set ON_ERROR_STOP 1
-- Agregate: certificări și documente la nivel de firmă (orice rol), vizibilitate, notificare admin, coș de fișiere.
reset role;
grant execute on function public.t_ok(boolean, text), public.as_user(text), public.t_err(text, text, text) to anon, authenticated;
\set tr 'a9930000-0000-0000-0000-000000000001'
\set ot 'a9930000-0000-0000-0000-000000000002'
\set adm 'a9930000-0000-0000-0000-000000000009'
insert into auth.users(id, email) values (:'tr','c-transp@test.ro'),(:'ot','c-altul@test.ro'),(:'adm','c-admin@test.ro');
update profiles set is_admin = true where id = :'adm';
select t_cui('770201') as c1 \gset
set role authenticated;

-- transportator nou (fără stații): trimite certificări la înscriere
select as_user(:'tr'); select agg_save_member('{"terms":true}') is not null as _r \gset
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','Transport Cert SRL','cui',:'c1','phone','0740000031','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca',
  'certificates','Licență transport marfă nr. 123','docs',jsonb_build_array(:'tr' || '/licenta.pdf'))) is not null as _r \gset
select agg_me()->'provider'->>'id' as pid \gset
select t_ok((agg_me()->'provider'->>'certificates') = 'Licență transport marfă nr. 123' and jsonb_array_length(agg_me()->'provider'->'docs') = 1, 'firma nouă își salvează certificările și documentele');
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('is_transporter',true,'name','Transport Cert SRL','cui',:'c1','phone','0740000031','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca','docs',jsonb_build_array(:'ot' || '/strain.pdf'))),
  'nu poate atașa fișierele altui utilizator', '42501');
select t_err(format('select agg_save_provider(%L)', jsonb_build_object('is_transporter',true,'name','Transport Cert SRL','cui',:'c1','phone','0740000031','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca',
  'docs',(select jsonb_agg(:'tr' || '/doc' || g || '.pdf') from generate_series(1, 9) g))), 'cel mult 8 documente', '22023');

-- adaugă un document nou: admin notificat; scoate unul: ajunge în coșul de fișiere
select agg_save_provider(jsonb_build_object('is_transporter',true,'name','Transport Cert SRL','cui',:'c1','phone','0740000031','lat',46.77,'lng',23.59,'county','CJ','locality','Cluj-Napoca',
  'certificates','Licență + asigurare CMR','docs',jsonb_build_array(:'tr' || '/cmr.pdf'))) is not null as _r \gset
reset role;
select t_ok(exists (select 1 from agg_notifications n where n.user_id = :'adm' and n.title = 'Certificări noi de verificat'), 'adminul e anunțat când firma adaugă documente noi');
select t_ok(exists (select 1 from agg_file_trash where path = :'tr' || '/licenta.pdf'), 'documentul scos ajunge în coșul de fișiere');
set role authenticated;

-- vizibilitate: alt utilizator autentificat vede documentele firmei; anonimul nu
select as_user(:'ot');
select t_ok(private.agg_can_read_file(:'tr' || '/cmr.pdf'), 'utilizatorii autentificați pot deschide certificările firmei');
select t_ok((agg_get_provider(:'pid')->>'certificates') = 'Licență + asigurare CMR', 'pagina firmei arată certificările');
reset role; select as_user('');
select t_ok(not private.agg_can_read_file(:'tr' || '/cmr.pdf'), 'vizitatorii neautentificați nu pot deschide documentele');
set role authenticated;

-- admin: lista de firme include certificările
select as_user(:'adm');
select t_ok((select x->>'certificates' from jsonb_array_elements(agg_admin_list('firme', 'Transport Cert')) x limit 1) = 'Licență + asigurare CMR', 'adminul vede certificările în lista de firme');
reset role;
