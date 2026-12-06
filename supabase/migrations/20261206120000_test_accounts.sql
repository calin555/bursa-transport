-- Conturi de test: flag is_test pe firmă, vizibil în interfață ca „Cont de test”,
-- exclus din listările și statisticile publice (anonimi și utilizatori care nu sunt de test).
-- Conturile de test se văd între ele și rămân vizibile administratorilor.

alter table companies add column if not exists is_test boolean not null default false;
comment on column companies.is_test is 'Firmă de test (nu e o companie reală verificată). Afișată ca „Cont de test”; exclusă din statistici și listări publice.';
create index if not exists companies_is_test_idx on companies(id) where is_test;

create or replace function private.viewer_sees_tests() returns boolean
language sql stable security definer set search_path = public, private as $$
  select private.is_admin()
      or exists (
        select 1 from profiles p
        join companies c on c.id = p.company_id
        where p.id = auth.uid() and c.is_test
      )
$$;

create or replace function private.company_is_test(p_id uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce((select is_test from companies where id = p_id), false)
$$;

revoke all on function private.viewer_sees_tests(), private.company_is_test(uuid) from public;
grant execute on function private.viewer_sees_tests(), private.company_is_test(uuid) to anon, authenticated;

-- Nu se poate comuta is_test din rolul client (authenticated / anon)
create or replace function private.protect_is_test() returns trigger
language plpgsql set search_path = public, private as $$
begin
  if tg_op = 'UPDATE' and new.is_test is distinct from old.is_test and current_user in ('authenticated', 'anon') then
    raise exception 'Indicatorul de cont de test nu poate fi schimbat din aplicație' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.is_test and current_user in ('authenticated', 'anon') then
    raise exception 'Indicatorul de cont de test nu poate fi setat din aplicație' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists protect_is_test on companies;
create trigger protect_is_test before insert or update on companies for each row execute function private.protect_is_test();

-- RLS: anunțurile și firmele de test sunt vizibile doar altor conturi de test și administratorilor
drop policy if exists companies_read on companies;
create policy companies_read on companies for select using (
  not is_test or private.viewer_sees_tests()
);

drop policy if exists loads_read on loads;
create policy loads_read on loads for select using (
  not private.company_is_test(shipper_company_id) or private.viewer_sees_tests()
);

drop policy if exists trucks_read on trucks;
create policy trucks_read on trucks for select using (
  not private.company_is_test(carrier_company_id) or private.viewer_sees_tests()
);

drop policy if exists ratings_read on ratings;
create policy ratings_read on ratings for select using (
  not private.company_is_test(company_id) or private.viewer_sees_tests()
);

drop policy if exists messages_read on messages;
create policy messages_read on messages for select to authenticated using (
  not exists (select 1 from loads l where l.id = messages.load_id and private.company_is_test(l.shipper_company_id))
  or private.viewer_sees_tests()
);

drop policy if exists status_read on load_status_events;
create policy status_read on load_status_events for select using (
  not exists (select 1 from loads l where l.id = load_status_events.load_id and private.company_is_test(l.shipper_company_id))
  or private.viewer_sees_tests()
);

grant select (is_test) on companies to anon, authenticated;

drop view if exists companies_public;
create view companies_public with (security_invoker = true) as
select c.id, c.name, c.official_name, c.type, c.city, c.country, c.vat_country, c.cui, c.cui_verified, c.vies_verified,
       c.transport_license, c.license_verified, c.cmr_insurance_eur, c.cmr_insurance_valid_until, c.cmr_verified,
       c.iban_verified, c.representative_verified, c.fleet_size, c.days_to_pay_avg, c.on_time_pct, c.credit_score,
       c.completed_count as completed, c.member_since, c.is_demo, c.is_test, c.blocked, c.created_at,
       (select round(avg(r.stars)::numeric, 1) from ratings r where r.company_id = c.id) as rating_avg,
       (select count(*) from ratings r where r.company_id = c.id) as rating_count
from companies c;
revoke all on companies_public from anon, authenticated;
grant select on companies_public to anon, authenticated;

-- admin: marchează / demarchează o firmă ca fiind de test (nu înseamnă verificare ANAF / VIES)
create or replace function public.admin_set_is_test(p_company uuid, p_is_test boolean) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  update companies set is_test = p_is_test where id = p_company;
  if not found then raise exception 'Firma nu există'; end if;
end $$;
revoke all on function public.admin_set_is_test(uuid, boolean) from public, anon;
grant execute on function public.admin_set_is_test(uuid, boolean) to authenticated;

-- coada de activare include is_test, ca insigna să apară și în Admin
create or replace function public.admin_onboarding_queue() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(x order by x->>'requested_at'), '[]') from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'country', c.vat_country, 'cui', c.cui, 'risk', c.risk_score,
               'status', c.commercial_status, 'note', c.commercial_note, 'requested_at', c.commercial_requested_at, 'is_test', c.is_test,
               'steps', (select jsonb_object_agg(s, private.step_status(c.id, s)) from unnest(private.required_steps(c.id)) s),
               'open_signals', (select count(*) from fraud_signals f where f.company_id = c.id and f.status = 'open')) x
        from companies c where c.commercial_status in ('none','pending','suspended') and not c.is_demo) q),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', cl.id, 'company', co.name, 'company_id', co.id, 'email', u.email, 'submitted', cl.submitted, 'created_at', cl.created_at) order by cl.created_at), '[]')
               from company_claims cl join companies co on co.id = cl.company_id join auth.users u on u.id = cl.user_id where cl.status = 'review'),
    'signals', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'company', co.name, 'company_id', f.company_id, 'kind', f.kind, 'severity', f.severity, 'details', f.details, 'created_at', f.created_at) order by f.created_at desc), '[]')
               from fraud_signals f left join companies co on co.id = f.company_id where f.status = 'open'),
    'gdpr', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'email', u.email, 'kind', g.kind, 'note', g.note, 'created_at', g.created_at) order by g.created_at), '[]')
             from gdpr_requests g join auth.users u on u.id = g.user_id where g.status = 'open'),
    'rejected', (select count(*) from companies where commercial_status = 'rejected' and not is_demo and not is_test),
    'outbox_pending', (select count(*) from email_outbox where status in ('queued','neconfigurat'))
  );
end $$;
