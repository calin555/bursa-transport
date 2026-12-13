-- Tip vehicul multiplu + cod poștal pe anunțuri.
--  loads.vehicle_types / trucks.vehicle_types  text[]  (toate tipurile acceptate; vehicle_type = primul, pentru compatibilitate: indexuri, view-uri, statistici)
--  loads.from_postal_code / to_postal_code     text    cod poștal opțional la încărcare / descărcare
--  trucks.loc_postal_code / dest_postal_code   text    cod poștal opțional la locația curentă / destinație
-- Pur aditivă: site-ul vechi continuă să funcționeze (vehicle_type rămâne scris/citit ca până acum).

alter table public.loads  add column if not exists vehicle_types text[] not null default '{}';
alter table public.loads  add column if not exists from_postal_code text;
alter table public.loads  add column if not exists to_postal_code text;
alter table public.trucks add column if not exists vehicle_types text[] not null default '{}';
alter table public.trucks add column if not exists loc_postal_code text;
alter table public.trucks add column if not exists dest_postal_code text;

-- Coduri poștale RO / UE / UK: 3–16 caractere, litere, cifre, spațiu sau cratimă (ex. 405400, 41844, SW1A 1AA, 1011 AB, 2000-123)
alter table public.loads drop constraint if exists loads_from_postal_code_chk, drop constraint if exists loads_to_postal_code_chk,
  drop constraint if exists loads_vehicle_types_chk;
alter table public.loads
  add constraint loads_from_postal_code_chk check (from_postal_code is null or (char_length(from_postal_code) between 3 and 16 and from_postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]*[A-Za-z0-9]$')),
  add constraint loads_to_postal_code_chk   check (to_postal_code   is null or (char_length(to_postal_code)   between 3 and 16 and to_postal_code   ~ '^[A-Za-z0-9][A-Za-z0-9 -]*[A-Za-z0-9]$')),
  add constraint loads_vehicle_types_chk    check (cardinality(vehicle_types) <= 8);
alter table public.trucks drop constraint if exists trucks_loc_postal_code_chk, drop constraint if exists trucks_dest_postal_code_chk,
  drop constraint if exists trucks_vehicle_types_chk;
alter table public.trucks
  add constraint trucks_loc_postal_code_chk  check (loc_postal_code  is null or (char_length(loc_postal_code)  between 3 and 16 and loc_postal_code  ~ '^[A-Za-z0-9][A-Za-z0-9 -]*[A-Za-z0-9]$')),
  add constraint trucks_dest_postal_code_chk check (dest_postal_code is null or (char_length(dest_postal_code) between 3 and 16 and dest_postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]*[A-Za-z0-9]$')),
  add constraint trucks_vehicle_types_chk    check (cardinality(vehicle_types) <= 8);

-- Normalizare: cod poștal fără spații în plus, litere mari, gol => null.
create or replace function private.norm_postal(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '')
$$;

-- Sincronizare vehicle_type (primul tip, enum) <-> vehicle_types (lista completă) + normalizarea codurilor poștale.
--  * clienții noi trimit vehicle_types => vehicle_type = primul element
--  * clienții vechi trimit doar vehicle_type (insert sau schimbare la update) => vehicle_types = {vehicle_type}
create or replace function private.sync_vehicle_and_postal() returns trigger
language plpgsql set search_path = '' as $$
declare valid text[] := (select coalesce(array_agg(e::text), '{}') from unnest(enum_range(null::public.vehicle_type)) e);
        v text[]; bad text;
begin
  if tg_op = 'UPDATE' and new.vehicle_types is not distinct from old.vehicle_types and new.vehicle_type is distinct from old.vehicle_type then
    new.vehicle_types := case when new.vehicle_type is null then '{}'::text[] else array[new.vehicle_type::text] end;
  else
    -- fără duplicate, păstrând ordinea alegerii; tipurile necunoscute sunt respinse cu mesaj clar
    select coalesce(array_agg(t order by o), '{}') into v
      from (select t, min(o) as o from unnest(coalesce(new.vehicle_types, '{}'::text[])) with ordinality as u(t, o) where t is not null group by t) d;
    select t into bad from unnest(v) t where t <> all (valid) limit 1;
    if bad is not null then raise exception 'Tip de vehicul invalid: %', bad using errcode = '22023'; end if;
    if cardinality(v) = 0 and new.vehicle_type is not null then v := array[new.vehicle_type::text]; end if;
    new.vehicle_types := v;
    new.vehicle_type := case when cardinality(v) = 0 then null else v[1]::public.vehicle_type end;
  end if;
  if tg_table_name = 'loads' then
    new.from_postal_code := private.norm_postal(new.from_postal_code); new.to_postal_code := private.norm_postal(new.to_postal_code);
  else
    new.loc_postal_code := private.norm_postal(new.loc_postal_code); new.dest_postal_code := private.norm_postal(new.dest_postal_code);
  end if;
  return new;
end $$;

drop trigger if exists sync_vehicle_and_postal on public.loads;
create trigger sync_vehicle_and_postal before insert or update on public.loads for each row execute function private.sync_vehicle_and_postal();
drop trigger if exists sync_vehicle_and_postal on public.trucks;
create trigger sync_vehicle_and_postal before insert or update on public.trucks for each row execute function private.sync_vehicle_and_postal();

-- Anunțurile existente: lista = tipul unic de până acum (fără a declanșa audit / notificări / validări pentru o simplă migrare de date)
alter table public.loads  disable trigger user;
alter table public.trucks disable trigger user;
update public.loads  set vehicle_types = array[vehicle_type::text] where vehicle_type is not null and cardinality(vehicle_types) = 0;
update public.trucks set vehicle_types = array[vehicle_type::text] where vehicle_type is not null and cardinality(vehicle_types) = 0;
alter table public.loads  enable trigger user;
alter table public.trucks enable trigger user;

-- Permisiuni pe coloane noi (loads/trucks au revoke general + grant pe coloane)
grant select (vehicle_types, from_postal_code, to_postal_code) on public.loads to anon, authenticated;
grant update (vehicle_types, from_postal_code, to_postal_code) on public.loads to authenticated;
grant select (vehicle_types, loc_postal_code, dest_postal_code) on public.trucks to anon, authenticated;

-- loads_public: aceleași coloane ca până acum + cele noi la sfârșit (create or replace păstrează grant-urile)
create or replace view public.loads_public as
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
       case when not h.hidden or k.k >= 3 then k.verified end as shipper_verified,
       l.vehicle_types, l.from_postal_code, l.to_postal_code
from public.loads l
left join repk k on k.id = l.shipper_company_id
cross join lateral (select private.shipper_hidden(l.source::text, l.bid_mode::text, l.shipper_company_id, l.carrier_company_id) as hidden) h
where not private.company_is_test(l.shipper_company_id) or private.viewer_sees_tests();
