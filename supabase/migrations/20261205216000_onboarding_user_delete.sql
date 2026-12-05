-- Ștergerea unui utilizator (cerere GDPR sau din Supabase → Authentication → Users) nu mai e blocată
-- de tabelele noi: consimțămintele rămân imuabile, dar dispar odată cu titularul (cascadă),
-- iar referințele de tip „cine a decis” devin null.
create or replace function private.consents_guard() returns trigger
language plpgsql set search_path = public, private, auth as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
    return old;   -- ștergere în cascadă după ștergerea contului
  end if;
  raise exception 'Înregistrare imuabilă (consents): nu poate fi modificată sau ștearsă' using errcode = '42501';
end $$;
revoke all on function private.consents_guard() from public;
drop trigger if exists consents_immutable on consents;
create trigger consents_immutable before update or delete on consents for each row execute function private.consents_guard();

do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype = 'a'
      and (c.conrelid::regclass::text, a.attname) in (
        ('fraud_signals', 'resolved_by'), ('company_claims', 'decided_by'),
        ('company_bank_accounts', 'created_by'), ('companies', 'commercial_decided_by'))
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references auth.users(id) on delete set null', r.tbl, r.conname, r.col);
  end loop;
end $$;
