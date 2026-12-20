-- Ștergerea GDPR, completări după auditul de securitate:
--  • firmele demo nu se șterg și nu se anonimizează niciodată (utilizatorul doar se desprinde de ele);
--  • datele de contact se curăță și de pe camioanele rămase;
--  • documentele de verificare se șterg din stocare ÎNAINTE de ștergerea contului: adminul cere lista căilor
--    (admin_gdpr_doc_paths), le șterge din bucket, apoi apelează admin_erase_account.
create or replace function private.erase_account(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  cid uuid; sole boolean := false; paths text[] := '{}'; company_state text := 'fără firmă';
  r record; l record; n_loads int := 0; n_trucks int := 0;
begin
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'Contul nu există (poate a fost deja șters)';
  end if;
  perform set_config('bursa.gdpr_erase', 'on', true);

  select company_id into cid from profiles where id = p_user;
  if cid is not null then
    sole := not exists (select 1 from profiles where company_id = cid and id <> p_user)
            and not exists (select 1 from companies where id = cid and is_demo);
    company_state := case when sole then 'firmă'
                          when exists (select 1 from companies where id = cid and is_demo) then 'firmă demo păstrată'
                          else 'firmă păstrată (are alți membri)' end;
  end if;

  if cid is not null and sole then
    select coalesce(array_agg(storage_path), '{}') into paths from company_documents where company_id = cid;
    -- oferte și licitare automată pe licitații încă deschise
    delete from proxy_bids pb using loads x where pb.load_id = x.id and pb.carrier_company_id = cid and x.status = 'activ';
    for r in select b.id from bids b join loads x on x.id = b.load_id where b.carrier_company_id = cid and x.status = 'activ' loop
      begin delete from bids where id = r.id; exception when foreign_key_violation or restrict_violation then null; end;
    end loop;
    -- anunțurile proprii neatribuite (active / anulate) și camioanele
    for l in select id from loads where shipper_company_id = cid and carrier_company_id is null and status in ('activ', 'anulat') loop
      begin delete from loads where id = l.id; n_loads := n_loads + 1; exception when foreign_key_violation or restrict_violation then null; end;
    end loop;
    for l in select id from trucks where carrier_company_id = cid loop
      begin delete from trucks where id = l.id; n_trucks := n_trucks + 1; exception when foreign_key_violation or restrict_violation then null; end;
    end loop;
    -- întrebările publice ale firmei pe anunțuri
    delete from messages where company_id = cid;
    -- date de contact rămase pe cursele cu istoric
    update loads set contact_name = null, phone = null where shipper_company_id = cid and (contact_name is not null or phone is not null);
    update trucks set contact_name = null, phone = null where carrier_company_id = cid and (contact_name is not null or phone is not null);
    -- documente, verificări, conturi bancare (date personale / de identificare)
    delete from company_documents where company_id = cid;
    delete from company_verifications where company_id = cid;
    delete from company_bank_accounts where company_id = cid;
    -- firma: ștearsă dacă nu are istoric, altfel anonimizată
    update profiles set company_id = null where id = p_user;
    begin
      delete from companies where id = cid;
      company_state := 'firmă ștearsă';
    exception when foreign_key_violation or restrict_violation then
      update companies set name = 'Firmă ștearsă', official_name = null, phone = null, contact_name = null,
        registered_address = null, legal_data = '{}'::jsonb, transport_license = null, blocked = true,
        blocked_reason = 'Cont șters la cererea titularului (GDPR)'
      where id = cid;
      company_state := 'firmă anonimizată (are curse cu istoric)';
    end;
  end if;

  -- referințele rămase la utilizator în schema public: NULL unde se poate, altfel rândul se șterge
  for r in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as notnull
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_class k on k.oid = c.conrelid join pg_namespace s on s.oid = k.relnamespace
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and array_length(c.conkey, 1) = 1
      and c.confdeltype in ('a', 'r') and s.nspname = 'public'
  loop
    if r.notnull then execute format('delete from %s where %I = $1', r.tbl, r.col) using p_user;
    else execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using p_user;
    end if;
  end loop;

  delete from auth.users where id = p_user;   -- în cascadă: profil, consimțăminte, notificări, favorite, ciorne etc.

  -- jurnalul de audit: fără date personale despre cont / firmă (rămân doar operațiile și momentele lor)
  update audit_log set old_data = null, new_data = null
   where row_id = p_user::text
      or (old_data->>'user_id') = p_user::text or (new_data->>'user_id') = p_user::text
      or (cid is not null and sole and (row_id = cid::text or (old_data->>'company_id') = cid::text or (new_data->>'company_id') = cid::text));
  if cid is not null and sole then
    update audit_log set old_data = old_data - 'contact_name' - 'phone', new_data = new_data - 'contact_name' - 'phone'
     where tbl = 'loads' and ((old_data->>'shipper_company_id') = cid::text or (new_data->>'shipper_company_id') = cid::text);
  end if;
  update audit_log set actor = null where actor = p_user;

  perform set_config('bursa.gdpr_erase', 'off', true);
  return jsonb_build_object('company', company_state, 'loads_deleted', n_loads, 'trucks_deleted', n_trucks, 'storage_paths', to_jsonb(paths));
end $$;
revoke all on function private.erase_account(uuid) from public, anon, authenticated;

create or replace function public.admin_gdpr_doc_paths(p_request uuid) returns text[]
language plpgsql stable security definer set search_path = public, private as $$
declare g gdpr_requests; cid uuid;
begin
  if not private.is_admin() then raise exception 'Doar administratorii' using errcode = '42501'; end if;
  select * into g from gdpr_requests where id = p_request;
  if not found or g.status <> 'open' or g.kind <> 'delete' or g.user_id is null then return '{}'; end if;
  select company_id into cid from profiles where id = g.user_id;
  if cid is null or exists (select 1 from profiles where company_id = cid and id <> g.user_id)
     or exists (select 1 from companies where id = cid and is_demo) then return '{}'; end if;
  return coalesce((select array_agg(storage_path) from company_documents where company_id = cid), '{}');
end $$;
revoke execute on function public.admin_gdpr_doc_paths(uuid) from public, anon;
grant execute on function public.admin_gdpr_doc_paths(uuid) to authenticated;
