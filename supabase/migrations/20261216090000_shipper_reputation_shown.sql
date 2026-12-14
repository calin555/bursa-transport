-- Reputația expeditorului se afișează mereu transportatorilor, și în timpul licitației anonime.
-- Decizie de produs (proprietarul platformei): transportatorii trebuie să vadă ratingul și numărul de curse atribuite.
-- Identitatea (firma, cine a publicat) și contactul rămân ascunse până la atribuire, ca înainte.
-- Regula anterioară (reputația se arăta doar dacă ≥ 3 expeditori aveau aceeași combinație) e eliminată.
-- Coloane noi, la final (create or replace păstrează grant-urile): valori exacte pentru rating, evaluări, curse atribuite și finalizate.
create or replace view public.loads_public as
with rep as (
  select c.id,
         (select round(avg(r.stars) * 2) / 2 from public.ratings r where r.company_id = c.id) as avg_half,
         private.count_band((select count(*)::int from public.ratings r where r.company_id = c.id)) as rating_band,
         private.count_band(coalesce(c.completed_count, 0)) as completed_band,
         coalesce(c.cui_verified or c.vies_verified, false) as verified,
         (select round(avg(r.stars)::numeric, 1) from public.ratings r where r.company_id = c.id) as rating_avg1,
         (select count(*)::int from public.ratings r where r.company_id = c.id) as rating_count,
         coalesce(c.completed_count, 0) as completed_count,
         (select count(*)::int from public.loads x where x.shipper_company_id = c.id and x.carrier_company_id is not null) as awarded_count
  from public.companies c where c.type <> 'carrier'
)
select l.id,
       case when h.hidden then null else l.shipper_company_id end as shipper_company_id,
       case when h.hidden then null else l.created_by end as created_by,
       l.from_city, l.from_country, l.to_city, l.to_country, l.load_date, l.unload_date, l.load_window, l.unload_window,
       l.weight_t, l.volume_m3, l.pallets, l.vehicle_type, l.distance_km, l.budget_eur, l.bid_mode, l.bid_deadline, l.book_now_eur,
       l.payment_terms_days, l.notes, l.status, l.carrier_company_id, l.final_price_eur, l.source, l.source_url, l.source_group,
       l.source_author, l.source_text, l.source_posted_at, l.bid_count, l.best_bid_eur, l.is_demo, l.created_at, l.updated_at,
       l.auction_visibility, l.auto_award, l.min_decrement_eur, l.extensions, l.closed_at, l.load_type, l.ldm,
       h.hidden as shipper_anonymous,
       (k.id is not null) as shipper_reputation_shown,
       k.avg_half as shipper_rating_avg,
       k.rating_band as shipper_rating_band,
       k.completed_band as shipper_completed_band,
       k.verified as shipper_verified,
       l.vehicle_types, l.from_postal_code, l.to_postal_code,
       k.rating_avg1 as shipper_rating_exact,
       k.rating_count as shipper_rating_count,
       k.completed_count as shipper_completed_count,
       k.awarded_count as shipper_awarded_count
from public.loads l
left join rep k on k.id = l.shipper_company_id
cross join lateral (select private.shipper_hidden(l.source::text, l.bid_mode::text, l.shipper_company_id, l.carrier_company_id) as hidden) h
where not private.company_is_test(l.shipper_company_id) or private.viewer_sees_tests();
