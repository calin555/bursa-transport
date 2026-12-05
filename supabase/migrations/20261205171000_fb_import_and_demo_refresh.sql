-- 1) anunțurile preluate manual din Facebook de un utilizator logat: permise, dar doar „contact” (fără licitație)
drop policy if exists loads_insert on loads;
create policy loads_insert on loads for insert to authenticated
  with check (shipper_company_id = (select private.my_company_id()) and created_by = (select auth.uid()) and status = 'activ'
              and carrier_company_id is null and (source = 'platforma' or (source = 'facebook' and bid_mode = 'contact')));
drop policy if exists trucks_insert on trucks;
create policy trucks_insert on trucks for insert to authenticated
  with check (carrier_company_id = (select private.my_company_id()) and source in ('platforma','facebook'));
drop policy if exists trucks_update on trucks;
create policy trucks_update on trucks for update to authenticated
  using (carrier_company_id = (select private.my_company_id())) with check (carrier_company_id = (select private.my_company_id()));

-- 2) datele DEMO rămân „vii”: termenele expirate de >12h și datele trecute se mută înainte (zilnic, pg_cron)
create or replace function private.refresh_demo() returns void
language sql security definer set search_path = public, private as $$
  update loads set bid_deadline = bid_deadline + make_interval(days => ceil(extract(epoch from now() - bid_deadline) / 86400)::int + 2),
                   load_date = greatest(load_date, current_date) + 2, unload_date = greatest(unload_date, current_date) + 4, updated_at = now()
   where is_demo and status = 'activ' and bid_deadline < now() - interval '12 hours';
  update loads set load_date = current_date + 1, unload_date = current_date + 3
   where is_demo and status = 'activ' and load_date < current_date;
  update trucks set avail_date = current_date + 1 + (abs(hashtext(id::text)) % 6) where is_demo and avail_date < current_date;
$$;
revoke execute on function private.refresh_demo() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule('bursa-refresh-demo') where exists (select 1 from cron.job where jobname = 'bursa-refresh-demo');
select cron.schedule('bursa-refresh-demo', '15 2 * * *', 'select private.refresh_demo()');
