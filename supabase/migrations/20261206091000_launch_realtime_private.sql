-- Canal Realtime privat pentru notificările de mesaje (politica + trimitere dublă pe durata tranziției).

-- ---------- 2. Notificările de mesaje private: canal Realtime privat ----------
-- Doar firma destinatară (utilizator autentificat al firmei) se poate abona la `company:<id>`.
create or replace function private.notify_conversation() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare c record;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return null; end if;
  for c in select company_id from conversation_participants where conversation_id = new.conversation_id loop
    perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id, 'table', 'conversation_messages'),
                          'change', 'company:' || c.company_id, true);
    -- tranziție: și pe canalul public, pentru clienții încă deschiși cu versiunea veche (se oprește în migrarea următoare)
    perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id, 'table', 'conversation_messages'),
                          'change', 'company:' || c.company_id, false);
  end loop;
  return null;
exception when others then return null;
end $$;
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists bursa_company_topic_read on realtime.messages';
    execute $p$create policy bursa_company_topic_read on realtime.messages for select to authenticated
      using (extension = 'broadcast' and (select realtime.topic()) = 'company:' || coalesce((select private.my_company_id())::text, '-'))$p$;
  end if;
end $$;

