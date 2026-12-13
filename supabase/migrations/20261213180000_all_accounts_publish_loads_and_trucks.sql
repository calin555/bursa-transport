-- Toate conturile pot publica ATÂT încărcări (curse), CÂT ȘI camioane libere: expeditor, transportator, casă de expediții și administrator.
-- Tipul firmei NU mai limitează publicarea. Rămân neschimbate: proprietatea (doar firma proprie își editează/șterge anunțurile),
-- firma blocată, activarea comercială (gate_commercial), validările de conținut și protecția împotriva licitării la propria încărcare.
-- Licitarea / rezervarea rămân pentru transportatori și case de expediții (au licență + CMR verificate); în plus, administratorii
-- (cu firmă activă) pot licita și rezerva la încărcările ALTOR firme și pot porni conversații — fără să poată licita la propriile încărcări.

-- 1) Politicile de INSERT: fără nicio condiție pe tipul firmei (doar firma proprie, fără câmpuri gestionate de server).
drop policy if exists loads_insert on public.loads;
create policy loads_insert on public.loads for insert to authenticated
  with check (shipper_company_id = (select private.my_company_id()) and created_by = (select auth.uid()) and status = 'activ'
              and carrier_company_id is null and awarded_by is null
              and (source = 'platforma' or (source = 'facebook' and bid_mode = 'contact')));
drop policy if exists trucks_insert on public.trucks;
create policy trucks_insert on public.trucks for insert to authenticated
  with check (carrier_company_id = (select private.my_company_id()) and source in ('platforma','facebook'));

-- 2) Administratorii pot licita / rezerva / porni conversații indiferent de tipul firmei lor (garda „propria încărcare" rămâne).
CREATE OR REPLACE FUNCTION private._check_bid_allowed(l loads, me uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
begin
  if l.id is null then raise exception 'Încărcarea nu există'; end if;
  if private.my_company_type() not in ('carrier','both') and not private.is_admin() then raise exception 'Doar transportatorii pot licita'; end if;
  if l.shipper_company_id = me then raise exception 'Nu poți licita la propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('licitatie','licitatie_fix') or l.bid_deadline <= clock_timestamp() then raise exception 'Licitația este închisă'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.book_now(p_load_id uuid)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare me uuid := private.assert_active_company(); l loads; b bids;
begin
  perform private.rate_limit('book_now', 10, interval '1 minute');
  if private.my_company_type() not in ('carrier','both') and not private.is_admin() then raise exception 'Doar transportatorii pot rezerva'; end if;
  select * into l from loads where id = p_load_id for update;
  if not found then raise exception 'Încărcarea nu există'; end if;
  if l.shipper_company_id = me then raise exception 'Nu poți rezerva propria încărcare'; end if;
  if l.status <> 'activ' or l.bid_mode not in ('fix','licitatie_fix') or l.book_now_eur is null then raise exception 'Încărcarea nu mai poate fi rezervată'; end if;
  update bids set status = 'retrasa' where load_id = p_load_id and carrier_company_id = me and status in ('activa','contraoferta');
  insert into bids(load_id, carrier_company_id, created_by, price_eur, note, is_book_now)
    values (p_load_id, me, auth.uid(), l.book_now_eur, 'Rezervă acum', true) returning * into b;
  return private._award(l, b, l.book_now_eur, 'book_now');
end $function$;

CREATE OR REPLACE FUNCTION public.start_conversation(p_load_id uuid, p_counterpart uuid, p_body text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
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

  if l.bid_mode <> 'contact' and not exists (select 1 from bookings b where b.load_id = l.id)
     and coalesce((private.setting('anonymous_shipper') #>> '{}')::boolean, true) then
    if me = l.shipper_company_id then
      raise exception 'Până la atribuire rămâi anonim: răspunde public, pe pagina încărcării.' using errcode = '42501';
    end if;
    raise exception 'Nu poți porni o conversație cu această firmă pentru această încărcare.' using errcode = '42501';
  end if;

  if exists (select 1 from bookings b where b.load_id = l.id
              and ((b.shipper_company_id = me and b.carrier_company_id = p_counterpart) or (b.carrier_company_id = me and b.shipper_company_id = p_counterpart))) then
    allowed := true;
    select bid_id into v_bid from bookings where load_id = l.id;
  elsif p_counterpart = l.shipper_company_id and l.status = 'activ' and (my_type in ('carrier','both','forwarder') or private.is_admin()) then
    allowed := true;
    select id into v_bid from bids where load_id = l.id and carrier_company_id = me order by created_at desc limit 1;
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
end $function$;

