-- Notificări pentru administratori (clopoțel + email, dacă emailul nu e oprit din cont):
--  • firmă nouă înregistrată;
--  • firmă care a cerut activarea comercială (status → 'pending'), adică are nevoie de verificare în Admin.
-- Firmele demo nu generează notificări.

create or replace function private.notify_admins(p_kind text, p_title text, p_body text, p_link text default '#/admin', p_dedupe text default null)
returns void
language plpgsql security definer set search_path = public, private as $$
declare u record; prov jsonb := private.setting('email_provider');
begin
  for u in
    select p.id, au.email, coalesce(p.email_notifications, true) as want_email
    from profiles p join auth.users au on au.id = p.id
    where p.is_admin
  loop
    begin
      insert into notifications(user_id, kind, title, body, link, dedupe_key)
        values (u.id, p_kind, p_title, p_body, p_link, case when p_dedupe is null then null else p_dedupe || ':' || u.id end);
    exception when unique_violation then
      continue;
    end;
    if u.want_email and u.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (u.id, u.email, 'Bursa Transport: ' || p_title, coalesce(p_body, ''),
                case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end);
    end if;
  end loop;
end $$;
revoke all on function private.notify_admins(text, text, text, text, text) from public, anon, authenticated;

create or replace function private.companies_admin_notify() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare tip text;
begin
  if coalesce(new.is_demo, false) then return new; end if;
  tip := case new.type::text when 'shipper' then 'expeditor' when 'carrier' then 'transportator'
                             when 'forwarder' then 'casă de expediții' when 'both' then 'expeditor și transportator' else new.type::text end;
  if tg_op = 'INSERT' then
    perform private.notify_admins('admin_new_company', 'Firmă nouă înregistrată',
      format('%s (CUI %s, %s) și-a făcut cont. Activarea comercială nu e cerută încă.', new.name, coalesce(new.cui, 'nespecificat'), tip),
      '#/admin', 'admin_new_company:' || new.id);
  elsif new.commercial_status = 'pending' and old.commercial_status is distinct from 'pending' then
    perform private.notify_admins('admin_activation_request', 'Cerere de activare de verificat',
      format('%s (CUI %s, %s) a cerut activarea comercială. Verifică documentele în Admin → Activări.', new.name, coalesce(new.cui, 'nespecificat'), tip),
      '#/admin', 'admin_activation_request:' || new.id || ':' || coalesce(new.commercial_requested_at::text, clock_timestamp()::text));
  end if;
  return new;
end $$;
revoke all on function private.companies_admin_notify() from public, anon, authenticated;

drop trigger if exists companies_admin_notify_ins on public.companies;
create trigger companies_admin_notify_ins after insert on public.companies
  for each row execute function private.companies_admin_notify();
drop trigger if exists companies_admin_notify_upd on public.companies;
create trigger companies_admin_notify_upd after update of commercial_status on public.companies
  for each row execute function private.companies_admin_notify();
