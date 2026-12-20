-- Notificările de închidere a licitației („Licitația s-a încheiat…”) rămân doar în site (clopoțel), fără email.
-- Restul notificărilor (cereri de ofertă, atribuiri, cont, IBAN, documente, incidente, reminder alegere ofertă) trimit email ca înainte.
create or replace function private.notify_company(
  p_company uuid, p_kind text, p_title text, p_body text, p_link text default null, p_dedupe text default null
) returns void
language plpgsql security definer set search_path = public, private as $$
declare u record; prov jsonb := private.setting('email_provider');
        site_only boolean := p_kind in ('auction_close_empty','auction_close_shipper','auction_close_best','auction_close');
begin
  if p_company is null then return; end if;
  if p_dedupe is not null and exists (select 1 from notifications where dedupe_key = p_dedupe) then return; end if;
  for u in
    select p.id, au.email, coalesce(p.email_notifications, true) as want_email
    from profiles p join auth.users au on au.id = p.id
    where p.company_id = p_company
  loop
    begin
      insert into notifications(user_id, company_id, kind, title, body, link, dedupe_key)
        values (u.id, p_company, p_kind, p_title, p_body, p_link, p_dedupe);
    exception when unique_violation then
      return;
    end;
    if not site_only and u.want_email and u.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (
          u.id, u.email, 'CargoBursa: ' || p_title, coalesce(p_body, ''),
          case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end
        );
    end if;
  end loop;
end $$;
revoke all on function private.notify_company(uuid, text, text, text, text, text) from public, anon, authenticated;
