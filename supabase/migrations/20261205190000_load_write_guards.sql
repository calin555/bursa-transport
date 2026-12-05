-- Gardă server-side pentru scrierile DIRECTE (PostgREST) pe loads.
-- Clientul poate crea/edita un anunț, dar NU poate seta statistici, atribuire, statut sau să manipuleze
-- regulile/termenul unei licitații după ce au apărut oferte. RPC-urile (SECURITY DEFINER, rulează ca owner) nu sunt afectate.
create or replace function private.guard_load_write() returns trigger
language plpgsql set search_path = public, private as $$
declare is_auction boolean := new.bid_mode in ('licitatie','licitatie_fix');
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;   -- RPC / cron / service role
  if tg_op = 'INSERT' then
    new.status := 'activ'; new.carrier_company_id := null; new.final_price_eur := null;
    new.bid_count := 0; new.best_bid_eur := null; new.is_demo := false; new.extensions := 0;
    new.awarded_by := null; new.closed_at := null; new.created_at := now(); new.updated_at := now();
    if is_auction and (new.bid_deadline < now() + interval '2 minutes' or new.bid_deadline > now() + interval '60 days') then
      raise exception 'Termenul licitației trebuie să fie între 2 minute și 60 de zile de acum' using errcode = '22023';
    end if;
    return new;
  end if;
  -- UPDATE
  if new.status is distinct from old.status or new.carrier_company_id is distinct from old.carrier_company_id
     or new.final_price_eur is distinct from old.final_price_eur or new.bid_count is distinct from old.bid_count
     or new.best_bid_eur is distinct from old.best_bid_eur or new.extensions is distinct from old.extensions
     or new.is_demo is distinct from old.is_demo or new.source is distinct from old.source then
    raise exception 'Câmp gestionat de server' using errcode = '42501';
  end if;
  if old.status <> 'activ' or old.bid_count > 0 or exists (select 1 from bids where load_id = old.id) then
    if new.bid_mode is distinct from old.bid_mode or new.auction_visibility is distinct from old.auction_visibility
       or new.auto_award is distinct from old.auto_award or new.min_decrement_eur is distinct from old.min_decrement_eur
       or new.book_now_eur is distinct from old.book_now_eur or new.budget_eur is distinct from old.budget_eur then
      raise exception 'Regulile licitației nu se mai pot schimba după primele oferte' using errcode = '42501';
    end if;
    if new.bid_deadline is distinct from old.bid_deadline then
      if old.status <> 'activ' or new.bid_deadline < old.bid_deadline or new.bid_deadline > now() + interval '60 days' then
        raise exception 'După primele oferte termenul poate doar fi prelungit (max. 60 de zile)' using errcode = '42501';
      end if;
    end if;
  elsif is_auction and new.bid_deadline is distinct from old.bid_deadline
        and (new.bid_deadline < now() + interval '2 minutes' or new.bid_deadline > now() + interval '60 days') then
    raise exception 'Termenul licitației trebuie să fie între 2 minute și 60 de zile de acum' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.guard_load_write() from public, anon, authenticated;
drop trigger if exists guard_load_write on loads;
create trigger guard_load_write before insert or update on loads for each row execute function private.guard_load_write();

-- denumirea firmei nu se mai poate schimba după o verificare oficială reușită (ar invalida potrivirea cu ANAF/VIES)
create or replace function private.guard_company_write() returns trigger
language plpgsql set search_path = public, private as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.name is distinct from old.name and (old.cui_verified or old.vies_verified) then
    raise exception 'Denumirea nu se poate schimba după verificarea oficială. Contactează administratorul.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.guard_company_write() from public, anon, authenticated;
drop trigger if exists guard_company_write on companies;
create trigger guard_company_write before update on companies for each row execute function private.guard_company_write();
