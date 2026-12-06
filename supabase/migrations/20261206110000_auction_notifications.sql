-- Notificări la închiderea licitației, la atribuire, la depășirea ofertei + memento 24h.
-- Jobul existent bursa-close-auctions (la fiecare minut) detectează termenul scurs (inclusiv prelungirea anti-sniping).
-- Cea mai mică ofertă NU câștigă automat; expeditorul alege manual, exceptând auto_award.
-- Emailurile merg în email_outbox; trimiterea e inactivă până la configurarea unui furnizor (RESEND_API_KEY / BREVO_API_KEY).

-- ---------- coloane de idempotență ----------
alter table loads add column if not exists close_notified_at timestamptz;
alter table loads add column if not exists award_notified_at timestamptz;
alter table loads add column if not exists close_reminder_at timestamptz;
create index if not exists loads_close_pending_idx
  on loads (bid_deadline)
  where close_notified_at is null and status = 'activ' and bid_mode in ('licitatie','licitatie_fix');
create index if not exists loads_close_reminder_idx
  on loads (close_notified_at)
  where close_reminder_at is null and close_notified_at is not null and status = 'activ';

alter table notifications add column if not exists dedupe_key text;
create unique index if not exists notifications_dedupe_uq on notifications (dedupe_key) where dedupe_key is not null;

alter table profiles add column if not exists email_notifications boolean not null default true;

-- ---------- formatare (același text ca în src/data/auction-notifications.js) ----------
create or replace function private.money_eur(p numeric) returns text
language sql immutable as $$
  select case
    when p is null then '—'
    when p = trunc(p) then trim(to_char(p, 'FM999999990')) || ' €'
    else replace(trim(to_char(p, 'FM999999990.00')), '.', ',') || ' €'
  end
$$;

create or replace function private.route_label(p_load loads) returns text
language sql immutable as $$
  select coalesce(p_load.from_city, '?') || ' → ' || coalesce(p_load.to_city, '?')
$$;

-- ---------- notificări + coadă email (cu dedupe și opt-out) ----------
drop function if exists private.notify_company(uuid, text, text, text, text);
create or replace function private.notify_company(
  p_company uuid, p_kind text, p_title text, p_body text, p_link text default null, p_dedupe text default null
) returns void
language plpgsql security definer set search_path = public, private as $$
declare u record; prov jsonb := private.setting('email_provider');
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
    if u.want_email and u.email is not null then
      insert into email_outbox(user_id, to_email, subject, body, status)
        values (
          u.id, u.email, 'Bursa Transport: ' || p_title, coalesce(p_body, ''),
          case when prov is null or prov = 'null'::jsonb then 'neconfigurat' else 'queued' end
        );
    end if;
  end loop;
end $$;
revoke all on function private.notify_company(uuid, text, text, text, text, text) from public, anon, authenticated;

-- ---------- închidere (fără atribuire automată) ----------
create or replace function private.notify_auction_close(p_load loads) returns void
language plpgsql security definer set search_path = public, private as $$
declare route text := private.route_label(p_load);
        link text := '#/incarcare/' || p_load.id;
        r record; m int; best_co uuid;
begin
  if p_load.close_notified_at is not null then return; end if;

  select count(*) into m from bids
   where load_id = p_load.id and status in ('activa','contraoferta');

  if m = 0 then
    perform private.notify_company(
      p_load.shipper_company_id, 'auction_close_empty',
      'Licitația s-a încheiat fără oferte',
      'Licitația pentru ' || route || ' s-a încheiat fără oferte.',
      link, 'close_shipper:' || p_load.id
    );
  else
    select carrier_company_id into best_co from bids
     where load_id = p_load.id and status in ('activa','contraoferta')
     order by price_eur, created_at limit 1;

    perform private.notify_company(
      p_load.shipper_company_id, 'auction_close_shipper',
      'Licitația s-a încheiat. Alege oferta',
      'Licitația pentru ' || route || ' s-a încheiat cu ' || m || ' oferte. Alege oferta câștigătoare.',
      link, 'close_shipper:' || p_load.id
    );

    for r in
      select b.carrier_company_id, b.price_eur,
             row_number() over (order by b.price_eur, b.created_at) as pos
        from bids b
       where b.load_id = p_load.id and b.status in ('activa','contraoferta')
    loop
      if r.carrier_company_id = best_co then
        perform private.notify_company(
          r.carrier_company_id, 'auction_close_best',
          'Licitația s-a încheiat. Ai cea mai bună ofertă',
          'Licitația pentru ' || route || ' s-a încheiat. Ai cea mai bună ofertă (' || private.money_eur(r.price_eur) || '). Aștepți alegerea expeditorului.',
          link, 'close_carrier:' || p_load.id || ':' || r.carrier_company_id
        );
      else
        perform private.notify_company(
          r.carrier_company_id, 'auction_close',
          'Licitația s-a încheiat',
          'Licitația pentru ' || route || ' s-a încheiat. Oferta ta: ' || private.money_eur(r.price_eur)
            || ' (locul ' || r.pos || ' din ' || m || '). Expeditorul alege oferta.',
          link, 'close_carrier:' || p_load.id || ':' || r.carrier_company_id
        );
      end if;
    end loop;
  end if;

  update loads set close_notified_at = clock_timestamp() where id = p_load.id and close_notified_at is null;
end $$;
revoke all on function private.notify_auction_close(loads) from public, anon, authenticated;

create or replace function private.notify_closed_auctions() returns int
language plpgsql security definer set search_path = public, private as $$
declare l loads; n int := 0;
begin
  for l in
    select * from loads
     where status = 'activ'
       and bid_mode in ('licitatie','licitatie_fix')
       and bid_deadline <= clock_timestamp()
       and close_notified_at is null
     for update skip locked
  loop
    perform private.notify_auction_close(l);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.notify_closed_auctions() from public, anon, authenticated;

create or replace function private.notify_close_reminders() returns int
language plpgsql security definer set search_path = public, private as $$
declare l loads; n int := 0; m int; route text;
begin
  for l in
    select * from loads
     where status = 'activ'
       and bid_mode in ('licitatie','licitatie_fix')
       and close_notified_at is not null
       and close_reminder_at is null
       and close_notified_at <= clock_timestamp() - interval '24 hours'
     for update skip locked
  loop
    select count(*) into m from bids where load_id = l.id and status in ('activa','contraoferta');
    if m > 0 then
      route := private.route_label(l);
      perform private.notify_company(
        l.shipper_company_id, 'auction_close_reminder',
        'Alege oferta câștigătoare',
        'Licitația pentru ' || route || ' s-a încheiat ieri și încă nu ai ales o ofertă. Alege oferta câștigătoare.',
        '#/incarcare/' || l.id, 'close_reminder:' || l.id
      );
    end if;
    update loads set close_reminder_at = clock_timestamp() where id = l.id and close_reminder_at is null;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.notify_close_reminders() from public, anon, authenticated;

-- ---------- atribuire: câștigător / necâștigători ----------
create or replace function private.notify_auction_award(p_load_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare l loads; w bids; route text; link text; r record;
begin
  select * into l from loads where id = p_load_id;
  if not found or l.award_notified_at is not null then return; end if;
  select * into w from bids where load_id = p_load_id and status = 'acceptata' order by updated_at desc limit 1;
  if not found then
    update loads set award_notified_at = clock_timestamp() where id = p_load_id and award_notified_at is null;
    return;
  end if;
  route := private.route_label(l);
  link := '#/incarcare/' || l.id;
  perform private.notify_company(
    w.carrier_company_id, 'auction_won',
    'Ai câștigat licitația',
    'Expeditorul a ales oferta ta de ' || private.money_eur(coalesce(l.final_price_eur, w.price_eur)) || ' la licitația ' || route || '.',
    link, 'award_won:' || l.id
  );
  for r in
    select distinct on (b.carrier_company_id) b.carrier_company_id, b.price_eur
      from bids b
     where b.load_id = l.id and b.carrier_company_id is distinct from w.carrier_company_id
       and b.status = 'respinsa'
     order by b.carrier_company_id, b.updated_at desc
  loop
    perform private.notify_company(
      r.carrier_company_id, 'auction_lost',
      'Oferta ta nu a fost aleasă',
      'Licitația pentru ' || route || ' s-a atribuit. Oferta ta de ' || private.money_eur(r.price_eur) || ' nu a fost aleasă.',
      link, 'award_lost:' || l.id || ':' || r.carrier_company_id
    );
  end loop;
  update loads set award_notified_at = clock_timestamp(),
                   close_notified_at = coalesce(close_notified_at, clock_timestamp())
   where id = l.id and award_notified_at is null;
end $$;
revoke all on function private.notify_auction_award(uuid) from public, anon, authenticated;

create or replace function private._award(p_load loads, p_bid bids, p_price numeric, p_by text) returns bookings
language plpgsql security definer set search_path = public, private as $$
declare bk bookings;
begin
  if exists (select 1 from bookings where load_id = p_load.id) then raise exception 'Încărcarea a fost deja atribuită'; end if;
  update bids set status = 'acceptata', price_eur = p_price, updated_at = clock_timestamp() where id = p_bid.id;
  update bids set status = 'respinsa', updated_at = clock_timestamp() where load_id = p_load.id and id <> p_bid.id and status in ('activa','contraoferta');
  update proxy_bids set active = false where load_id = p_load.id;
  update loads set status = 'atribuit', carrier_company_id = p_bid.carrier_company_id, final_price_eur = p_price, awarded_by = p_by,
                   closed_at = clock_timestamp(), updated_at = clock_timestamp() where id = p_load.id;
  insert into bookings(load_id, bid_id, shipper_company_id, carrier_company_id, price_eur, distance_km)
    values (p_load.id, p_bid.id, p_load.shipper_company_id, p_bid.carrier_company_id, p_price, p_load.distance_km) returning * into bk;
  insert into load_status_events(load_id, status, by_company_id) values (p_load.id, 'atribuit', coalesce(private.my_company_id(), p_load.shipper_company_id));
  perform private.notify_auction_award(p_load.id);
  return bk;
end $$;
revoke all on function private._award(loads, bids, numeric, text) from public, anon, authenticated;

-- ---------- depășire ofertă (trigger pe insert/update preț) ----------
create or replace function private.notify_outbid() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare l loads; best numeric; route text; p_link text; r record; prev notifications; dedupe text; msg text; sealed boolean;
begin
  if tg_op = 'UPDATE' and new.price_eur is not distinct from old.price_eur then return new; end if;
  if new.status not in ('activa','contraoferta') then return new; end if;

  select * into l from loads where id = new.load_id;
  if not found or l.status <> 'activ' then return new; end if;
  if l.bid_mode not in ('licitatie','licitatie_fix') then return new; end if;
  if l.bid_deadline is not null and l.bid_deadline <= clock_timestamp() then return new; end if;

  select min(price_eur) into best from bids
   where load_id = new.load_id and status in ('activa','contraoferta');
  if best is distinct from new.price_eur then return new; end if;

  route := private.route_label(l);
  p_link := '#/incarcare/' || l.id;
  sealed := coalesce(l.auction_visibility, 'public') <> 'public';

  for r in
    select b.carrier_company_id, b.price_eur
      from bids b
     where b.load_id = new.load_id
       and b.carrier_company_id is distinct from new.carrier_company_id
       and b.status in ('activa','contraoferta')
  loop
    msg := case when sealed then
      'Ai fost depășit la licitația ' || route || '. A fost depusă o ofertă mai bună decât a ta (' || private.money_eur(r.price_eur) || ').'
    else
      'Ai fost depășit la licitația ' || route || ': cea mai bună ofertă e acum ' || private.money_eur(best)
        || ' (a ta: ' || private.money_eur(r.price_eur) || ').'
    end;
    dedupe := 'outbid:' || l.id || ':' || r.carrier_company_id || ':' || private.money_eur(best);

    select * into prev from notifications
     where company_id = r.carrier_company_id and kind = 'auction_outbid' and notifications.link = p_link
       and read_at is null and created_at > clock_timestamp() - interval '60 seconds'
     order by created_at desc limit 1;
    if found then
      update notifications
         set title = 'Ai fost depășit', body = msg, dedupe_key = dedupe
       where id = prev.id;
    else
      perform private.notify_company(
        r.carrier_company_id, 'auction_outbid', 'Ai fost depășit', msg, p_link, dedupe
      );
    end if;
  end loop;
  return new;
exception when others then
  return new;  -- notificarea nu are voie să blocheze oferta
end $$;

drop trigger if exists notify_outbid on bids;
create trigger notify_outbid after insert or update of price_eur on bids
  for each row execute function private.notify_outbid();

-- ---------- jobul de închidere: auto-award (neschimbat ca semantică) + notificări ----------
create or replace function private.close_expired_auctions() returns int
language plpgsql security definer set search_path = public, private as $$
declare l loads; b bids; n int := 0;
begin
  for l in select * from loads where status = 'activ' and auto_award and bid_mode in ('licitatie','licitatie_fix')
            and bid_deadline <= clock_timestamp() for update skip locked loop
    select * into b from bids where load_id = l.id and status in ('activa','contraoferta') order by price_eur, created_at limit 1 for update;
    if found then perform private._award(l, b, b.price_eur, 'auto'); n := n + 1; end if;
  end loop;
  perform private.notify_closed_auctions();
  perform private.notify_close_reminders();
  return n;
end $$;
revoke all on function private.close_expired_auctions() from public, anon, authenticated;

-- Demo: nu redeschide licitațiile pe care a licitat o firmă reală sau care au fost deja anunțate ca închise.
create or replace function private.refresh_demo() returns void
language sql security definer set search_path = public, private as $$
  update loads set bid_deadline = bid_deadline + make_interval(days => ceil(extract(epoch from now() - bid_deadline) / 86400)::int + 2),
                   load_date = greatest(load_date, current_date) + 2, unload_date = greatest(unload_date, current_date) + 4, updated_at = now()
   where is_demo and status = 'activ' and bid_deadline < now() - interval '12 hours'
     and close_notified_at is null
     and not exists (
       select 1 from bids b join companies c on c.id = b.carrier_company_id
        where b.load_id = loads.id and c.is_demo = false
     );
  update loads set load_date = current_date + 1, unload_date = current_date + 3
   where is_demo and status = 'activ' and load_date < current_date
     and close_notified_at is null
     and not exists (
       select 1 from bids b join companies c on c.id = b.carrier_company_id
        where b.load_id = loads.id and c.is_demo = false
     );
  update trucks set avail_date = current_date + 1 + (abs(hashtext(id::text)) % 6) where is_demo and avail_date < current_date;
$$;
revoke execute on function private.refresh_demo() from public, anon, authenticated;

-- ---------- opt-out email + citire pe rând ----------
create or replace function public.set_email_notifications(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null then raise exception 'Neautentificat'; end if;
  update profiles set email_notifications = coalesce(p_enabled, true) where id = auth.uid();
  return coalesce(p_enabled, true);
end $$;

create or replace function public.mark_notification_read(p_id bigint) returns void
language sql security definer set search_path = public, private as $$
  update notifications set read_at = clock_timestamp()
   where id = p_id and user_id = auth.uid() and read_at is null
$$;

revoke all on function public.set_email_notifications(boolean), public.mark_notification_read(bigint) from public, anon;
grant execute on function public.set_email_notifications(boolean), public.mark_notification_read(bigint) to authenticated;

-- Realtime: clopoțelul se actualizează când apare o notificare (RLS: doar rândurile proprii)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table notifications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ---------- trimitere email: inactivă fără furnizor / secrete ----------
create or replace function private.request_email_flush() returns int
language plpgsql security definer set search_path = public, private as $$
declare prov jsonb; url text; secret text;
begin
  prov := private.setting('email_provider');
  if prov is null or prov = 'null'::jsonb or prov = '""'::jsonb then return 0; end if;
  if to_regprocedure('net.http_post(text, jsonb, jsonb, jsonb, integer)') is null
     and to_regprocedure('extensions.http_post(text, jsonb, jsonb, jsonb, integer)') is null then
    return 0;
  end if;
  begin
    select decrypted_secret into url from vault.decrypted_secrets where name = 'email_flush_url' limit 1;
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'email_flush_secret' limit 1;
  exception when others then
    return 0;
  end;
  if url is null or secret is null then return 0; end if;
  perform net.http_post(
    url := url,
    body := '{}'::jsonb,
    params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-email-flush-secret', secret),
    timeout_milliseconds := 8000
  );
  return 1;
exception when others then
  return 0;
end $$;
revoke all on function private.request_email_flush() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'bursa-flush-email') then
      perform cron.unschedule('bursa-flush-email');
    end if;
    perform cron.schedule('bursa-flush-email', '* * * * *', 'select private.request_email_flush()');
  end if;
end $$;

-- ---------- backfill: licitații închise în ultimele 7 zile, o singură dată ----------
do $$
declare l loads; lid uuid;
begin
  for l in
    select * from loads
     where bid_mode in ('licitatie','licitatie_fix')
       and close_notified_at is null
       and bid_deadline is not null
       and bid_deadline <= clock_timestamp()
       and bid_deadline >= clock_timestamp() - interval '7 days'
       and status = 'activ'
  loop
    perform private.notify_auction_close(l);
  end loop;

  for lid in
    select id from loads
     where award_notified_at is null
       and status in ('atribuit','in_tranzit','livrat')
       and bid_mode in ('licitatie','licitatie_fix')
       and coalesce(closed_at, updated_at, created_at) >= clock_timestamp() - interval '7 days'
  loop
    perform private.notify_auction_award(lid);
  end loop;
end $$;


-- email_notifications apare în my_onboarding (frontend-ul vechi ignoră câmpul nou)
create or replace function public.my_onboarding() returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare pr profiles; c companies; steps jsonb := '[]'; s text; req text[]; all_steps text[] := array['terms','email','phone','registry','representative','representation','licence','cmr'];
        acct company_bank_accounts; cl company_claims;
begin
  if auth.uid() is null then return null; end if;
  select * into pr from profiles where id = auth.uid();
  select * into c from companies where id = pr.company_id;
  select * into cl from company_claims where user_id = auth.uid() order by created_at desc limit 1;
  if c.id is not null then
    req := private.required_steps(c.id);
    foreach s in array all_steps loop
      if s = any(req) or s = 'phone' then
        steps := steps || jsonb_build_object('key', s, 'required', s = any(req), 'status', private.step_status(c.id, s));
      end if;
    end loop;
    select * into acct from company_bank_accounts where company_id = c.id and status <> 'inlocuit' order by created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'profile', jsonb_build_object('first_name', pr.first_name, 'last_name', pr.last_name, 'phone', pr.phone,
                                  'email_verified', pr.email_verified_at is not null, 'phone_verified', pr.phone_verified_at is not null,
                                  'has_password', pr.has_password, 'terms_version', pr.terms_version, 'terms_accepted_at', pr.terms_accepted_at,
                                  'email_notifications', coalesce(pr.email_notifications, true)),
    'company', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'type', c.type, 'country', c.vat_country, 'cui', c.cui,
                                  'reg_com', c.reg_com, 'registered_address', c.registered_address, 'legal_data', c.legal_data,
                                  'commercial_status', c.commercial_status, 'commercial_note', c.commercial_note,
                                  'financial_status', c.financial_status, 'blocked', c.blocked) end,
    'steps', steps,
    'claim', case when cl.id is null then null else jsonb_build_object('status', cl.status, 'company_name', (select name from companies where id = cl.company_id), 'note', cl.note) end,
    'bank', case when acct.id is null then null else jsonb_build_object('iban_masked', left(acct.iban, 4) || ' •••• ' || right(acct.iban, 4), 'holder', acct.holder_name, 'status', acct.status, 'created_at', acct.created_at) end,
    'sms_enabled', coalesce(private.setting('sms_enabled'), 'false'::jsonb) = 'true'::jsonb,
    'terms_version', private.setting('terms_version') #>> '{}',
    'unread_notifications', (select count(*) from notifications where user_id = auth.uid() and read_at is null),
    'draft', (select jsonb_build_object('step', step, 'data', data, 'updated_at', updated_at) from onboarding_drafts where user_id = auth.uid())
  );
end $$;
