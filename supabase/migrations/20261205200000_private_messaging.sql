-- =====================================================================
-- Mesagerie privată între firme (aditiv: tabele noi, fără modificări la cele existente)
--  * conversații la nivel de firmă, legate opțional de o încărcare / ofertă
--  * citire: doar firmele participante (+ administratorii, pentru moderare)
--  * scriere: DOAR prin RPC validat (rate limit, respingere XSS, firme blocate), cu audit
--  * Realtime: notificare „company:<id>” cu id-uri (fără conținut); datele se recitesc prin RLS
-- Cine poate porni o conversație:
--  * transportatorul → expeditorul unei încărcări DESCHISE (despre acea încărcare)
--  * expeditorul → orice transportator care a ofertat la încărcarea lui
--  * după atribuire: ambele părți ale cursei
-- =====================================================================

create table if not exists conversations (
  id               uuid primary key default gen_random_uuid(),
  load_id          uuid references loads(id) on delete set null,
  bid_id           uuid references bids(id) on delete set null,
  company_low      uuid not null references companies(id),
  company_high     uuid not null references companies(id),
  created_by_company uuid not null references companies(id),
  created_at       timestamptz not null default clock_timestamp(),
  last_message_at  timestamptz,
  constraint conv_pair_order check (company_low < company_high)
);
create unique index if not exists conversations_pair_load_uq
  on conversations (coalesce(load_id, '00000000-0000-0000-0000-000000000000'::uuid), company_low, company_high);
create index if not exists conversations_low_idx on conversations(company_low);
create index if not exists conversations_high_idx on conversations(company_high);
create index if not exists conversations_load_idx on conversations(load_id);
create index if not exists conversations_bid_idx on conversations(bid_id);
create index if not exists conversations_creator_idx on conversations(created_by_company);

create table if not exists conversation_participants (
  conversation_id  uuid not null references conversations(id) on delete cascade,
  company_id       uuid not null references companies(id),
  last_read_at     timestamptz not null default '-infinity',
  joined_at        timestamptz not null default clock_timestamp(),
  primary key (conversation_id, company_id)
);
create index if not exists conv_participants_company_idx on conversation_participants(company_id);

create table if not exists conversation_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations(id) on delete cascade,
  sender_company_id uuid not null references companies(id),
  sender_user_id   uuid references auth.users(id),
  body             text not null check (char_length(body) between 1 and 2000),
  created_at       timestamptz not null default clock_timestamp()
);
create index if not exists conv_messages_conv_idx on conversation_messages(conversation_id, created_at);
create index if not exists conv_messages_sender_idx on conversation_messages(sender_company_id);
create index if not exists conv_messages_user_idx on conversation_messages(sender_user_id);

-- ---------- helper: firma mea participă la conversație? ----------
create or replace function private.is_conv_participant(p_conv uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from conversation_participants where conversation_id = p_conv and company_id = private.my_company_id())
$$;

-- ---------- RLS ----------
alter table conversations enable row level security;
alter table conversation_participants enable row level security;
alter table conversation_messages enable row level security;

drop policy if exists conversations_read on conversations;
create policy conversations_read on conversations for select to authenticated
  using ((select private.is_admin()) or private.is_conv_participant(id));
drop policy if exists conv_participants_read on conversation_participants;
create policy conv_participants_read on conversation_participants for select to authenticated
  using ((select private.is_admin()) or private.is_conv_participant(conversation_id));
drop policy if exists conv_messages_read on conversation_messages;
create policy conv_messages_read on conversation_messages for select to authenticated
  using ((select private.is_admin()) or private.is_conv_participant(conversation_id));

-- fără scriere directă: totul prin RPC (security definer)
revoke all on conversations, conversation_participants, conversation_messages from anon, authenticated;
grant select on conversations, conversation_participants, conversation_messages to authenticated;

-- mesajele sunt imuabile (nici editare, nici ștergere individuală; ștergerea în cascadă a conversației rămâne posibilă pentru service role)
drop trigger if exists conv_messages_immutable on conversation_messages;
create trigger conv_messages_immutable before update on conversation_messages for each row execute function private.forbid_change();

-- audit (jurnalul existent, citit doar de admin)
do $$ declare t text; begin
  foreach t in array array['conversations','conversation_messages'] loop
    execute format('drop trigger if exists audit on %I', t);
    execute format('create trigger audit after insert or update or delete on %I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------- Realtime: anunță firmele participante (doar id-uri) ----------
create or replace function private.notify_conversation() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare c record;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return null; end if;
  for c in select company_id from conversation_participants where conversation_id = new.conversation_id loop
    perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id, 'table', 'conversation_messages'),
                          'change', 'company:' || c.company_id, false);
  end loop;
  return null;
exception when others then return null;
end $$;
drop trigger if exists notify_conversation on conversation_messages;
create trigger notify_conversation after insert on conversation_messages for each row execute function private.notify_conversation();

-- ---------- RPC: trimite mesaj ----------
create or replace function private._post_message(p_conv uuid, p_me uuid, p_body text) returns conversation_messages
language plpgsql security definer set search_path = public, private as $$
declare m conversation_messages; t text := btrim(coalesce(p_body, ''));
begin
  if t = '' then raise exception 'Scrie un mesaj.'; end if;
  perform private.assert_clean(t, 'mesaj', 2000);
  if exists (select 1 from conversation_participants cp join companies co on co.id = cp.company_id
              where cp.conversation_id = p_conv and cp.company_id <> p_me and co.blocked) then
    raise exception 'Cealaltă firmă este blocată temporar; nu îi poți trimite mesaje.' using errcode = '42501';
  end if;
  perform private.rate_limit('dm_minute', 20, interval '1 minute');
  perform private.rate_limit('dm_day', 500, interval '1 day');
  insert into conversation_messages(conversation_id, sender_company_id, sender_user_id, body) values (p_conv, p_me, auth.uid(), t) returning * into m;
  update conversations set last_message_at = m.created_at where id = p_conv;
  update conversation_participants set last_read_at = m.created_at where conversation_id = p_conv and company_id = p_me;
  return m;
end $$;

create or replace function public.send_direct_message(p_conversation_id uuid, p_body text) returns conversation_messages
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.assert_active_company();
begin
  if not exists (select 1 from conversation_participants where conversation_id = p_conversation_id and company_id = me) then
    raise exception 'Nu participi la această conversație.' using errcode = '42501';
  end if;
  return private._post_message(p_conversation_id, me, p_body);
end $$;

-- ---------- RPC: pornește (sau redeschide) o conversație despre o încărcare ----------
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

  -- după atribuire: doar părțile cursei
  if exists (select 1 from bookings b where b.load_id = l.id
              and ((b.shipper_company_id = me and b.carrier_company_id = p_counterpart) or (b.carrier_company_id = me and b.shipper_company_id = p_counterpart))) then
    allowed := true;
    select bid_id into v_bid from bookings where load_id = l.id;
  -- transportator → expeditorul unei încărcări deschise
  elsif p_counterpart = l.shipper_company_id and l.status = 'activ' and my_type in ('carrier','both') then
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

-- ---------- RPC: marchează ca citit ----------
create or replace function public.mark_conversation_read(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.my_company_id();
begin
  update conversation_participants set last_read_at = clock_timestamp() where conversation_id = p_conversation_id and company_id = me;
end $$;

-- ---------- RPC: lista conversațiilor mele (cu necitite) ----------
create or replace function public.my_conversations() returns table (
  id uuid, load_id uuid, bid_id uuid, counterpart_id uuid, counterpart_name text, counterpart_blocked boolean,
  last_message_at timestamptz, last_body text, last_sender uuid, unread int, created_at timestamptz)
language sql stable security definer set search_path = public, private as $$
  select c.id, c.load_id, c.bid_id, o.id, o.name, o.blocked, c.last_message_at,
         (select left(m.body, 160) from conversation_messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
         (select m.sender_company_id from conversation_messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
         (select count(*)::int from conversation_messages m where m.conversation_id = c.id and m.sender_company_id <> p.company_id and m.created_at > p.last_read_at),
         c.created_at
  from conversation_participants p
  join conversations c on c.id = p.conversation_id
  join companies o on o.id = case when c.company_low = p.company_id then c.company_high else c.company_low end
  where p.company_id = private.my_company_id()
  order by coalesce(c.last_message_at, c.created_at) desc
  limit 300
$$;

create or replace function public.unread_message_count() returns int
language sql stable security definer set search_path = public, private as $$
  select coalesce(count(*)::int, 0) from conversation_participants p
  join conversation_messages m on m.conversation_id = p.conversation_id and m.sender_company_id <> p.company_id and m.created_at > p.last_read_at
  where p.company_id = private.my_company_id()
$$;

-- ---------- permisiuni ----------
revoke execute on function private.is_conv_participant(uuid), private._post_message(uuid, uuid, text), private.notify_conversation() from public, anon, authenticated;
grant execute on function private.is_conv_participant(uuid) to authenticated;   -- folosit în politici RLS
revoke execute on function public.send_direct_message(uuid, text), public.start_conversation(uuid, uuid, text), public.mark_conversation_read(uuid),
  public.my_conversations(), public.unread_message_count() from public, anon;
grant execute on function public.send_direct_message(uuid, text), public.start_conversation(uuid, uuid, text), public.mark_conversation_read(uuid),
  public.my_conversations(), public.unread_message_count() to authenticated;
