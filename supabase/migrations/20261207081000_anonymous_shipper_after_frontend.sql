-- Expeditor anonim, partea 2: tabelele nu mai dau direct identitatea expeditorului.
-- Aplicată DUPĂ publicarea frontend-ului care citește din loads_public / load_messages (altfel site-ul vechi nu mai poate citi anunțurile).

-- tabelul nu mai dă direct identitatea expeditorului
revoke select on public.loads from anon, authenticated;
grant select (id, from_city, from_country, to_city, to_country, load_date, unload_date, load_window, unload_window, weight_t, volume_m3,
  pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur, payment_terms_days, notes, status,
  carrier_company_id, final_price_eur, source, source_url, source_group, source_author, source_text, source_posted_at,
  bid_count, best_bid_eur, is_demo, created_at, updated_at, auction_visibility, auto_award, min_decrement_eur, extensions,
  awarded_by, closed_at, load_type, ldm) on public.loads to anon, authenticated;

revoke select on public.messages from authenticated;
grant select (id, load_id, body, created_at) on public.messages to authenticated;

-- istoricul de stări: cine a schimbat starea (la publicare = expeditorul) nu mai e public
revoke select on public.load_status_events from anon, authenticated;
grant select (id, load_id, status, at) on public.load_status_events to anon, authenticated;

-- Realtime: aplicația folosește doar broadcast cu ID-uri și postgres_changes pe notifications.
-- Scoatem loads / bids / messages din publicare, ca să nu poată trimite rânduri întregi (cu coloane ascunse).
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'loads') then
    alter publication supabase_realtime drop table public.loads; end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bids') then
    alter publication supabase_realtime drop table public.bids; end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime drop table public.messages; end if;
end $$;
