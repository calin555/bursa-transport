-- Contactele camioanelor: vizibile doar firmelor activate comercial (sau proprietarului / adminului), verificat în DB.
-- Coada admin include și firmele care nu au cerut încă activarea; cererile GDPR se pot închide din Admin.

create or replace function public.truck_contacts(p_ids uuid[]) returns table (id uuid, contact_name text, phone text)
language sql stable security definer set search_path = public, private as $$
  select t.id, t.contact_name, t.phone from trucks t
   where t.id = any(p_ids[1:1000])
     and (t.carrier_company_id = private.my_company_id()
          or private.is_admin()
          or exists (select 1 from companies c where c.id = private.my_company_id() and c.commercial_status = 'approved' and not c.blocked))
$$;
revoke execute on function public.truck_contacts(uuid[]) from public, anon;
grant execute on function public.truck_contacts(uuid[]) to authenticated;

create or replace function public.admin_resolve_gdpr(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  if p_status not in ('done','rejected') then raise exception 'Stare invalidă'; end if;
  perform private.assert_clean(p_note, 'notă', 1000);
  update gdpr_requests set status = p_status, done_at = clock_timestamp(), note = coalesce(nullif(p_note, ''), note) where id = p_id and status = 'open';
  if not found then raise exception 'Cererea nu există sau a fost deja rezolvată'; end if;
end $$;
revoke execute on function public.admin_resolve_gdpr(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_gdpr(uuid, text, text) to authenticated;

create or replace function public.admin_onboarding_queue() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  return jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(x order by x->>'requested_at'), '[]') from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'country', c.vat_country, 'cui', c.cui, 'risk', c.risk_score,
               'status', c.commercial_status, 'note', c.commercial_note, 'requested_at', c.commercial_requested_at,
               'steps', (select jsonb_object_agg(s, private.step_status(c.id, s)) from unnest(private.required_steps(c.id)) s),
               'open_signals', (select count(*) from fraud_signals f where f.company_id = c.id and f.status = 'open')) x
        from companies c where c.commercial_status in ('none','pending','suspended') and not c.is_demo) q),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', cl.id, 'company', co.name, 'company_id', co.id, 'email', u.email, 'submitted', cl.submitted, 'created_at', cl.created_at) order by cl.created_at), '[]')
               from company_claims cl join companies co on co.id = cl.company_id join auth.users u on u.id = cl.user_id where cl.status = 'review'),
    'signals', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'company', co.name, 'company_id', f.company_id, 'kind', f.kind, 'severity', f.severity, 'details', f.details, 'created_at', f.created_at) order by f.created_at desc), '[]')
               from fraud_signals f left join companies co on co.id = f.company_id where f.status = 'open'),
    'gdpr', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'email', u.email, 'kind', g.kind, 'note', g.note, 'created_at', g.created_at) order by g.created_at), '[]')
               from gdpr_requests g join auth.users u on u.id = g.user_id where g.status = 'open'),
    'rejected', (select count(*) from companies where commercial_status = 'rejected' and not is_demo),
    'outbox_pending', (select count(*) from email_outbox where status in ('queued','neconfigurat'))
  );
end $$;
