-- imitație minimă Supabase: roluri, schema auth, auth.uid(), privilegii implicite ALL
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create publication supabase_realtime;
-- utilitare de test (create după migrații ar primi grant implicit; le definim aici)
create or replace function public.t_ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is distinct from true then raise exception 'FAIL: %', msg; end if; raise notice 'ok %', msg; end $$;
create or replace function public.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
grant execute on function public.t_ok(boolean, text), public.as_user(text) to anon, authenticated;
-- auth.jwt(): revendicările tokenului (în teste: setate cu set_config('request.jwt.claims', ...))
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on function auth.jwt() to anon, authenticated;
alter table auth.users add column if not exists phone text, add column if not exists phone_confirmed_at timestamptz, add column if not exists email_confirmed_at timestamptz;
create or replace function public.as_claims(c jsonb) returns void language sql as $$ select set_config('request.jwt.claims', c::text, false) $$;
grant execute on function public.as_claims(jsonb) to anon, authenticated;
alter table auth.users add column if not exists created_at timestamptz not null default now(), add column if not exists last_sign_in_at timestamptz;
