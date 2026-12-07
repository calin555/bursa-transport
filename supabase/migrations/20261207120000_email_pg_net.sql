-- Emailuri de notificare: jobul `bursa-flush-email` apelează funcția edge `send-email-outbox` prin pg_net.
-- Extensia se instalează doar unde există (Supabase); local și în CI lipsește, iar request_email_flush() iese fără efect.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;
