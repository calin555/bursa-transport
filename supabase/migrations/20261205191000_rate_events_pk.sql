-- cheie primară pentru jurnalul de rate limiting (recomandare advisor)
alter table private.rate_events add column if not exists id bigint generated always as identity;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'private.rate_events'::regclass and contype = 'p') then
    alter table private.rate_events add primary key (id);
  end if;
end $$;
