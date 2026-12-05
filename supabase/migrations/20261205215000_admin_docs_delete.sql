-- Administratorii pot șterge documentele de verificare (cereri GDPR de ștergere, curățarea conturilor de test).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'drop policy if exists company_docs_admin_delete on storage.objects';
    execute $p$create policy company_docs_admin_delete on storage.objects for delete to authenticated
      using (bucket_id = 'company-docs' and (select private.is_admin()))$p$;
  end if;
end $$;
