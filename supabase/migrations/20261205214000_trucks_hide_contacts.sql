-- Telefonul / persoana de contact ale camioanelor nu mai sunt citibile direct (anon / neactivați); doar prin truck_contacts().
-- Aplicată DUPĂ publicarea frontend-ului care nu mai cere coloanele (select explicit).
revoke select on trucks from anon, authenticated;
grant select (id, carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, avail_date, vehicle_type, capacity_t, pallets, volume_m3,
  notes, source, source_url, source_group, source_author, source_text, source_posted_at, is_demo, created_at) on trucks to anon, authenticated;
