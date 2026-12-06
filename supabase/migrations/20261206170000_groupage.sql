-- Grupaj (LTL): încărcătura poate ocupa doar o parte din camion, iar camioanele pot anunța spațiul liber.
--  loads.load_type  'complet' (camion întreg, implicit) | 'grupaj' (parțial)
--  loads.ldm        metri de podea ocupați (opțional; o semiremorcă standard are 13,6 m)
--  trucks.free_pallets / trucks.free_ldm   spațiu liber pentru grupaj (gol = camion gol / nespecificat)
-- Tariful mediu pe rută (lane_rates) se calculează doar din curse complete: €/km la grupaj nu e comparabil.

alter table public.loads add column if not exists load_type text not null default 'complet';
alter table public.loads add column if not exists ldm numeric(4,1);
alter table public.loads drop constraint if exists loads_load_type_chk;
alter table public.loads add constraint loads_load_type_chk check (load_type in ('complet', 'grupaj'));
alter table public.loads drop constraint if exists loads_ldm_chk;
alter table public.loads add constraint loads_ldm_chk check (ldm is null or (ldm > 0 and ldm <= 13.6));

alter table public.trucks add column if not exists free_pallets int;
alter table public.trucks add column if not exists free_ldm numeric(4,1);
alter table public.trucks drop constraint if exists trucks_free_pallets_chk;
alter table public.trucks add constraint trucks_free_pallets_chk check (free_pallets is null or (free_pallets between 1 and 40));
alter table public.trucks drop constraint if exists trucks_free_ldm_chk;
alter table public.trucks add constraint trucks_free_ldm_chk check (free_ldm is null or (free_ldm > 0 and free_ldm <= 13.6));

-- Drepturi pe coloane, la fel ca pentru celelalte câmpuri publice ale anunțurilor (RLS rămâne neschimbat).
grant select (load_type, ldm) on public.loads to anon, authenticated;
grant update (load_type, ldm) on public.loads to authenticated;
grant select (free_pallets, free_ldm) on public.trucks to anon, authenticated;

-- Tipul încărcăturii nu se mai poate schimba după primele oferte (ofertele au fost date pe alt tip de cursă).
create or replace function private.guard_load_type() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;   -- RPC / cron / service role
  if new.load_type is distinct from old.load_type
     and (old.status <> 'activ' or old.bid_count > 0 or exists (select 1 from public.bids b where b.load_id = old.id)) then
    raise exception 'Tipul încărcăturii (complet / grupaj) nu se mai poate schimba după primele oferte' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.guard_load_type() from public, anon, authenticated;
drop trigger if exists guard_load_type on public.loads;
create trigger guard_load_type before update of load_type on public.loads for each row execute function private.guard_load_type();

-- Tarif mediu pe rută: doar curse complete.
create or replace view public.lane_rates with (security_invoker = true) as
select l.from_country, l.to_country, l.vehicle_type,
       count(*) as n,
       round(avg(l.final_price_eur / l.distance_km)::numeric, 2) as avg_eur_km,
       round(min(l.final_price_eur / l.distance_km)::numeric, 2) as min_eur_km,
       round(max(l.final_price_eur / l.distance_km)::numeric, 2) as max_eur_km
from public.loads l
where l.status in ('atribuit','in_tranzit','livrat') and l.final_price_eur > 0 and l.distance_km > 0
  and l.updated_at > now() - interval '30 days'
  and l.load_type = 'complet'
group by 1, 2, 3;
