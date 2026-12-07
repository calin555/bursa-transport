-- Expeditor anonim până la atribuire.
-- Înainte și în timpul licitației transportatorul vede ruta, marfa, greutatea, termenul de plată și REPUTAȚIA
-- expeditorului (rating, curse finalizate, firmă verificată), dar NU identitatea și nici contactul lui.
-- Identitatea (shipper_company_id / created_by) se vede doar de: expeditorul însuși, transportatorul atribuit,
-- administratori. Anunțurile „doar contact” și cele preluate din Facebook nu sunt anonime (contactul e scopul lor).
-- Contactul (telefon, persoană) era deja ascuns: load_contact() îl dă doar părților după atribuire.
-- Partea 1 (aditivă, compatibilă cu frontend-ul vechi). Revocările directe vin în 20261207081000_anonymous_shipper_after_frontend.sql,
-- de aplicat DUPĂ publicarea frontend-ului care citește din loads_public / load_messages.

-- true = identitatea expeditorului se ascunde pentru utilizatorul curent
create or replace function private.shipper_hidden(p_source text, p_bid_mode text, p_shipper uuid, p_carrier uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_source = 'platforma' and p_bid_mode <> 'contact'
     and not coalesce(private.my_company_id() in (p_shipper, p_carrier), false)
     and not private.is_admin()
$$;
revoke all on function private.shipper_hidden(text, text, uuid, uuid) from public;
grant execute on function private.shipper_hidden(text, text, uuid, uuid) to anon, authenticated;

-- ajutor pentru politici: încărcarea aparține unei firme de test (fără a citi coloana ascunsă)
create or replace function private.load_is_test(p_load uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.company_is_test(l.shipper_company_id) from public.loads l where l.id = p_load), false)
$$;
revoke all on function private.load_is_test(uuid) from public;
grant execute on function private.load_is_test(uuid) to anon, authenticated;

-- ajutor pentru politici: încărcarea e a firmei mele
create or replace function private.is_my_load(p_load uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.loads l where l.id = p_load and l.shipper_company_id = private.my_company_id())
$$;
revoke all on function private.is_my_load(uuid) from public;
grant execute on function private.is_my_load(uuid) to authenticated;

-- ajutor pentru politici: licitația încărcării e publică
create or replace function private.load_auction_public(p_load uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.loads l where l.id = p_load and l.auction_visibility = 'public')
$$;
revoke all on function private.load_auction_public(uuid) from public;
grant execute on function private.load_auction_public(uuid) to anon, authenticated;

-- interval pentru numere de reputație (0, 1–5, 6–20, 21–50, peste 50)
create or replace function private.count_band(n int) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(n, 0) = 0 then '0' when n <= 5 then '1–5' when n <= 20 then '6–20' when n <= 50 then '21–50' else 'peste 50' end
$$;
grant execute on function private.count_band(int) to anon, authenticated;

-- ---------- citire anunțuri: view cu identitatea mascată ----------
-- View fără security_invoker (rulează ca proprietar) ca să poată citi coloanele revocate mai jos;
-- reproduce filtrul politicii loads_read (firmele de test se văd doar de cine are voie).
drop view if exists public.loads_public;
create view public.loads_public as
-- reputația expeditorilor pe intervale; se arată doar dacă cel puțin 3 expeditori au aceeași combinație
-- (altfel s-ar putea potrivi cu valorile exacte din companies_public)
with rep as (
  select c.id,
         (select round(avg(r.stars) * 2) / 2 from public.ratings r where r.company_id = c.id) as avg_half,
         private.count_band((select count(*)::int from public.ratings r where r.company_id = c.id)) as rating_band,
         private.count_band(coalesce(c.completed_count, 0)) as completed_band,
         coalesce(c.cui_verified or c.vies_verified, false) as verified
  from public.companies c where c.type <> 'carrier'
), repk as (
  select rep.*, count(*) over (partition by avg_half, rating_band, completed_band, verified) as k from rep
)
select l.id,
       case when h.hidden then null else l.shipper_company_id end as shipper_company_id,
       case when h.hidden then null else l.created_by end as created_by,
       l.from_city, l.from_country, l.to_city, l.to_country, l.load_date, l.unload_date, l.load_window, l.unload_window,
       l.weight_t, l.volume_m3, l.pallets, l.vehicle_type, l.distance_km, l.budget_eur, l.bid_mode, l.bid_deadline, l.book_now_eur,
       l.payment_terms_days, l.notes, l.status, l.carrier_company_id, l.final_price_eur, l.source, l.source_url, l.source_group,
       l.source_author, l.source_text, l.source_posted_at, l.bid_count, l.best_bid_eur, l.is_demo, l.created_at, l.updated_at,
       l.auction_visibility, l.auto_award, l.min_decrement_eur, l.extensions, l.closed_at, l.load_type, l.ldm,
       h.hidden as shipper_anonymous,
       (not h.hidden or coalesce(k.k, 0) >= 3) as shipper_reputation_shown,
       case when not h.hidden or k.k >= 3 then k.avg_half end as shipper_rating_avg,
       case when not h.hidden or k.k >= 3 then k.rating_band end as shipper_rating_band,
       case when not h.hidden or k.k >= 3 then k.completed_band end as shipper_completed_band,
       case when not h.hidden or k.k >= 3 then k.verified end as shipper_verified
from public.loads l
left join repk k on k.id = l.shipper_company_id
cross join lateral (select private.shipper_hidden(l.source::text, l.bid_mode::text, l.shipper_company_id, l.carrier_company_id) as hidden) h
where not private.company_is_test(l.shipper_company_id) or private.viewer_sees_tests();
revoke all on public.loads_public from public, anon, authenticated;
grant select on public.loads_public to anon, authenticated;

-- politicile care citeau shipper_company_id trec prin funcții ajutătoare
drop policy if exists loads_update on public.loads;
create policy loads_update on public.loads for update to authenticated
  using (private.is_my_load(id) and status = 'activ'
         and not exists (select 1 from public.bids b where b.load_id = loads.id and b.status <> 'retrasa'))
  with check (private.is_my_load(id) and status = 'activ' and carrier_company_id is null);   -- shipper_company_id nu e în grant update
drop policy if exists loads_delete on public.loads;
create policy loads_delete on public.loads for delete to authenticated
  using (private.is_my_load(id) and status = 'activ'
         and not exists (select 1 from public.bids b where b.load_id = loads.id and b.status <> 'retrasa'));

drop policy if exists loads_read on public.loads;
create policy loads_read on public.loads for select using (not private.load_is_test(id) or private.viewer_sees_tests());

drop policy if exists bids_read on public.bids;
create policy bids_read on public.bids for select to authenticated using (
  carrier_company_id = (select private.my_company_id()) or (select private.is_admin())
  or private.is_my_load(load_id) or private.load_auction_public(load_id));
drop policy if exists bid_events_read on public.bid_events;
create policy bid_events_read on public.bid_events for select to authenticated using (
  carrier_company_id = (select private.my_company_id()) or (select private.is_admin())
  or private.is_my_load(load_id) or private.load_auction_public(load_id));
drop policy if exists status_read on public.load_status_events;
create policy status_read on public.load_status_events for select using (not private.load_is_test(load_id) or private.viewer_sees_tests());

-- ---------- întrebări publice pe încărcare: expeditorul apare ca „Expeditor” ----------
drop view if exists public.load_messages;
create view public.load_messages as
select m.id, m.load_id,
       case when m.company_id = l.shipper_company_id and private.shipper_hidden(l.source::text, l.bid_mode::text, l.shipper_company_id, l.carrier_company_id)
            then null else m.company_id end as company_id,
       (m.company_id = l.shipper_company_id) as from_shipper,
       m.body, m.created_at
from public.messages m
join public.loads l on l.id = m.load_id
where auth.uid() is not null
  and (not private.company_is_test(l.shipper_company_id) or private.viewer_sees_tests());
revoke all on public.load_messages from public, anon, authenticated;
grant select on public.load_messages to authenticated;

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated using (
  not private.load_is_test(load_id) or private.viewer_sees_tests()
);

-- ---------- fără conversații private înainte de atribuire ----------
create or replace function public.start_conversation(p_load_id uuid, p_counterpart uuid, p_body text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := private.assert_active_company();
  my_type company_type := (select type from companies where id = me);
  l loads; other companies; conv uuid; lo uuid; hi uuid; v_bid uuid; allowed boolean := false;
begin
  if p_counterpart is null or p_counterpart = me then raise exception 'Alege firma cu care vrei să vorbești.'; end if;
  select * into other from companies where id = p_counterpart;
  if not found then raise exception 'Firma nu există.'; end if;
  if other.blocked then raise exception 'Firma este blocată temporar; nu îi poți trimite mesaje.' using errcode = '42501'; end if;
  select * into l from loads where id = p_load_id;
  if not found then raise exception 'Încărcarea nu există.'; end if;
  if l.source <> 'platforma' or l.shipper_company_id is null then raise exception 'Anunțurile preluate din Facebook nu au mesagerie internă.'; end if;

  -- expeditor anonim până la atribuire: înaintea oricărei comparații cu p_counterpart, cu ACELAȘI mesaj ca la refuzul
  -- obișnuit, ca funcția să nu devină un oracol („e firma X expeditorul?”)
  -- (setarea internă anonymous_shipper=false există doar pentru testele vechi de mesagerie; implicit regula e activă)
  if l.bid_mode <> 'contact' and not exists (select 1 from bookings b where b.load_id = l.id)
     and coalesce((private.setting('anonymous_shipper') #>> '{}')::boolean, true) then
    if me = l.shipper_company_id then
      raise exception 'Până la atribuire rămâi anonim: răspunde public, pe pagina încărcării.' using errcode = '42501';
    end if;
    raise exception 'Nu poți porni o conversație cu această firmă pentru această încărcare.' using errcode = '42501';
  end if;

  -- după atribuire: doar părțile cursei
  if exists (select 1 from bookings b where b.load_id = l.id
              and ((b.shipper_company_id = me and b.carrier_company_id = p_counterpart) or (b.carrier_company_id = me and b.shipper_company_id = p_counterpart))) then
    allowed := true;
    select bid_id into v_bid from bookings where load_id = l.id;
  -- transportator → expeditorul unei încărcări deschise
  elsif p_counterpart = l.shipper_company_id and l.status = 'activ' and my_type in ('carrier','both','forwarder') then
    allowed := true;
    select id into v_bid from bids where load_id = l.id and carrier_company_id = me order by created_at desc limit 1;
  -- expeditor → un transportator care a ofertat la încărcarea lui
  elsif me = l.shipper_company_id and exists (select 1 from bids where load_id = l.id and carrier_company_id = p_counterpart) then
    allowed := true;
    select id into v_bid from bids where load_id = l.id and carrier_company_id = p_counterpart order by created_at desc limit 1;
  end if;
  if not allowed then
    raise exception 'Nu poți porni o conversație cu această firmă pentru această încărcare.' using errcode = '42501';
  end if;

  lo := least(me, p_counterpart); hi := greatest(me, p_counterpart);
  select id into conv from conversations where coalesce(load_id, '00000000-0000-0000-0000-000000000000'::uuid) = l.id and company_low = lo and company_high = hi;
  if conv is null then
    perform private.rate_limit('dm_start', 30, interval '1 hour');
    insert into conversations(load_id, bid_id, company_low, company_high, created_by_company) values (l.id, v_bid, lo, hi, me)
      on conflict do nothing returning id into conv;
    if conv is null then
      select id into conv from conversations where coalesce(load_id, '00000000-0000-0000-0000-000000000000'::uuid) = l.id and company_low = lo and company_high = hi;
    else
      insert into conversation_participants(conversation_id, company_id) values (conv, me), (conv, p_counterpart) on conflict do nothing;
    end if;
  elsif v_bid is not null then
    update conversations set bid_id = v_bid where id = conv and bid_id is distinct from v_bid;
  end if;
  if nullif(btrim(coalesce(p_body, '')), '') is not null then perform private._post_message(conv, me, p_body); end if;
  return conv;
end $$;


-- O conversație privată ar dezvălui firma expeditorului. Până la atribuire întrebările se pun public pe încărcare.
create or replace function private.guard_conversation_anonymity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.loads;
begin
  if new.load_id is null then return new; end if;
  select * into l from public.loads where id = new.load_id;
  if found and l.source = 'platforma' and l.bid_mode <> 'contact'
     and not exists (select 1 from public.bookings b where b.load_id = l.id) then
    raise exception 'Până la atribuire expeditorul rămâne anonim: pune întrebarea public, pe pagina încărcării.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.guard_conversation_anonymity() from public, anon, authenticated;
drop trigger if exists guard_conversation_anonymity on public.conversations;
create trigger guard_conversation_anonymity before insert on public.conversations
  for each row execute function private.guard_conversation_anonymity();

