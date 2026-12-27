-- Agregate: vehiculele și utilajele pot avea fotografii (opțional, cel mult 6, publice pe pagina firmei) și precizarea
-- dacă tariful include operatorul / șoferul și motorina. null = nespecificat (vehiculele existente rămân așa).
alter table public.agg_vehicles add column if not exists photos text[] not null default '{}',
  add column if not exists operator_included boolean, add column if not exists fuel_included boolean;

create or replace function public.agg_save_vehicle(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.agg_providers := private.agg_my_provider(); r uuid := nullif(p->>'id', '')::uuid;
        k text := private.agg_pick(p, 'kind', 'tip vehicul', array['basc_3_5','basc_7_5','camion_4x2','camion_6x4','camion_8x4','semiremorca','alt','autobetoniera','pompa','finisor','compactor','excavator']); pay numeric;
begin
  -- flota: transportatori și prestatori de servicii, furnizori cu transport propriu, stații (autobetoniere, pompe, finisoare)
  if v.id is null or not ('CARRIER' = any(private.agg_roles(auth.uid())) or v.own_transport or v.supplier_kinds && array['statie_betoane','statie_asfalt']) then raise exception 'Activează întâi rolul de transportator sau transportul propriu la datele firmei.' using errcode = '42501'; end if;
  -- sarcina utilă e obligatorie la camioane, volumul la autobetoniere, brațul la pompe
  pay := private.agg_num(p, 'payload_t', 'sarcina utilă', 0.1, 60, k not in ('autobetoniera','pompa','finisor','compactor','excavator'));
  perform private.agg_num(p, 'volume_m3', 'volumul tobei', 0.1, 80, k = 'autobetoniera'); perform private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80, k = 'pompa');
  perform private.rate_limit('agg_catalog', 200, interval '1 hour');
  if not exists (select 1 from public.agg_counties where code = p->>'county') then raise exception 'Alege județul vehiculului.' using errcode = '22023'; end if;
  if r is null then
    if (select count(*) from public.agg_vehicles where provider_id = v.id) >= 100 then raise exception 'Poți avea cel mult 100 de vehicule.'; end if;
    insert into public.agg_vehicles(provider_id, kind, payload_t, county, locality) values (v.id, k, pay, p->>'county', private.agg_txt(p, 'locality', 'localitate', 80, true)) returning id into r;
  end if;
  update public.agg_vehicles set kind = k, label = private.agg_txt(p, 'label', 'denumire', 80), payload_t = pay, volume_m3 = private.agg_num(p, 'volume_m3', 'volumul benei', 0.1, 80), boom_m = case when k = 'pompa' then private.agg_num(p, 'boom_m', 'lungimea brațului', 5, 80) end, county = p->>'county', locality = private.agg_txt(p, 'locality', 'localitate', 80, true),
    available = coalesce((p->>'available')::boolean, true), rate_ron = private.agg_num(p, 'rate_ron', 'tarif', 0.01, 99999), rate_basis = private.agg_pick(p, 'rate_basis', 'mod de tarifare', array['cursa','km','tona','mc','ora','zi'], 'cursa'),
    photos = case when p ? 'photos' then private.agg_paths(p, 'photos', 6) else photos end,
    operator_included = case when p ? 'operator_included' then (p->>'operator_included')::boolean else operator_included end,
    fuel_included = case when p ? 'fuel_included' then (p->>'fuel_included')::boolean else fuel_included end, updated_at = now()
    where id = r and provider_id = v.id;
  if not found then raise exception 'Vehiculul nu există.'; end if;
  return r;
end $$;

-- fotografiile scoase din formular sau ale vehiculelor șterse (inclusiv la ștergerea contului) merg la coșul de fișiere
create or replace function private.agg_vehicle_photos_trash() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.agg_file_trash(path, bucket)
    select x, 'agg-public' from unnest(old.photos) x where tg_op = 'DELETE' or not (x = any(new.photos)) on conflict do nothing;
  return null;
end $$;
revoke all on function private.agg_vehicle_photos_trash() from public, anon, authenticated;
drop trigger if exists agg_vehicle_photos_trash on public.agg_vehicles;
create trigger agg_vehicle_photos_trash after update of photos or delete on public.agg_vehicles for each row execute function private.agg_vehicle_photos_trash();
