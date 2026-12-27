-- Agregate: administratorul care are și firmă (furnizor / transportator) poate oferta. Înainte, agg_get_request îi
-- întorcea mereu vederea de administrator, fără formularul de ofertă. Acum vederea de ofertant e implicită pentru el,
-- iar cea de supraveghere se cere explicit (p_as = 'admin'). Clienții și ofertanții obișnuiți nu sunt afectați.
drop function if exists public.agg_get_request(uuid);
create or replace function public.agg_get_request(p_id uuid, p_as text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); r public.agg_requests; v public.agg_providers; j jsonb; adm boolean := private.is_admin(); sus boolean;
begin
  select * into r from public.agg_requests where id = p_id;
  if r.id is null then return null; end if;
  select * into v from public.agg_providers where user_id = u and active;
  sus := coalesce((select suspended from public.agg_members where user_id = u), false);
  j := private.agg_request_json(r) || jsonb_build_object('offers_count', (select count(*) from public.agg_offers where request_id = r.id and status in ('activa','acceptata')), 'role', 'public');
  -- administratorul care are și firmă activă vede implicit cererea ca ofertant (poate trimite oferte);
  -- vederea de supraveghere (toate ofertele, adresa) o cere explicit cu p_as = 'admin'
  if u is not null and (r.client_id = u or (adm and (v.id is null or sus or p_as = 'admin'))) then
    return j || jsonb_build_object('role', case when r.client_id = u then 'client' else 'admin' end, 'can_provider', adm and r.client_id <> u and v.id is not null and not sus,
      'private', (select to_jsonb(q) - 'request_id' from public.agg_request_private q where q.request_id = r.id),
      'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'covers', o.covers, 'provider', x.name) order by o.number), '[]') from public.agg_orders o join public.agg_providers x on x.id = o.provider_id where o.request_id = r.id and o.status <> 'anulat'),
      'offers', (select coalesce(jsonb_agg(private.agg_offer_json(o) || jsonb_build_object('provider', private.agg_provider_card(x), 'expired', o.status = 'activa' and o.valid_until < (now() at time zone 'Europe/Bucharest')::date) order by o.total_ron), '[]') from public.agg_offers o join public.agg_providers x on x.id = o.provider_id where o.request_id = r.id and o.status <> 'retrasa'),
      'threads', (select coalesce(jsonb_agg(jsonb_build_object('provider_id', t.provider_id, 'name', x.name) order by t.last_at desc), '[]') from public.agg_threads t join public.agg_providers x on x.id = t.provider_id where t.request_id = r.id));
  end if;
  if v.id is not null and not sus then     -- ofertantul: propria ofertă, niciodată ofertele celorlalți
    return j || jsonb_build_object('role', 'provider', 'can_admin', adm, 'caps', to_jsonb(private.agg_caps(v, (select section from public.agg_categories where slug = r.category), r.mode)), 'eligible', private.agg_can_bid(v, r), 'distance_km', private.agg_near_km(v, (select section from public.agg_categories where slug = r.category), r.lat_approx, r.lng_approx),
      'travel_min', private.agg_minutes(private.agg_near_km(v, (select section from public.agg_categories where slug = r.category), r.lat_approx, r.lng_approx)),
      'max_minutes', (select max(s.max_minutes) from public.agg_plants s where s.provider_id = v.id and s.kind = (select section from public.agg_categories where slug = r.category)),
      'my_offer', (select private.agg_offer_json(o) from public.agg_offers o where o.request_id = r.id and o.provider_id = v.id),
      'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'covers', o.covers) order by o.number), '[]') from public.agg_orders o where o.request_id = r.id and o.provider_id = v.id and o.status <> 'anulat'),
      'photos', case when r.status in ('publicata','oferte_primite') and r.expires_at > now() then (select to_jsonb(q.photos) from public.agg_request_private q where q.request_id = r.id) else '[]' end);
  end if;
  if r.status not in ('publicata','oferte_primite') or r.expires_at < now() then j := j - 'notes' - 'unload_conditions'; end if;
  return j;
end $$;

revoke all on function public.agg_get_request(uuid, text) from public;
grant execute on function public.agg_get_request(uuid, text) to anon, authenticated;
