// Generează supabase/seed-demo.sql din src/data/seed.js (aceleași date DEMO ca în modul local).
// Rulare: npx esbuild scripts/gen-demo-seed.mjs --bundle --platform=node --format=esm --outfile=/tmp/gen-seed.mjs && node /tmp/gen-seed.mjs
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildSeed, COMPANIES, ME_SHIPPER, ME_CARRIER } from '../src/data/seed.js';

const uuid = (s) => { const h = createHash('sha1').update('bursa-demo:' + s).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const q = (v) => (v === null || v === undefined || v === '' ? 'null' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? 'null' : String(Number(v)));
const remap = (id) => (id === ME_SHIPPER ? 'c-agro' : id === ME_CARRIER ? 'c-ardeal' : id);
const now = Date.now();
const today = new Date(); today.setHours(0, 0, 0, 0);
const dayOff = (iso) => (iso ? `current_date + ${Math.round((Date.parse(iso + 'T00:00:00') - today) / 864e5)}` : 'null');
const tsOff = (iso) => (iso ? `now() + interval '${Math.round((Date.parse(iso) - now) / 60000)} minutes'` : 'null');

const s = buildSeed('demo');
const out = ['-- DATE DEMO (fictive) – generat de scripts/gen-demo-seed.mjs. Toate rândurile au is_demo = true.', 'begin;',
  'delete from ratings where booking_id is null and company_id in (select id from companies where is_demo);',
  'delete from loads where is_demo; delete from trucks where is_demo; delete from companies where is_demo;'];

for (const c of COMPANIES.filter((c) => !c.me)) {
  out.push(`insert into companies(id, name, type, cui, cui_verified, transport_license, license_verified, cmr_insurance_eur, cmr_insurance_valid_until, fleet_size, city, country, phone, contact_name, days_to_pay_avg, on_time_pct, credit_score, completed_count, member_since, is_demo) values (${[
    q(uuid(c.id)), q(c.name), q(c.type), q(c.cui), 'false', q(c.license), 'false',  // insignele „verificat” vin DOAR din verificări reale
    num(c.cmrInsurance?.amount), q(c.cmrInsurance?.validUntil), num(c.fleet), q(c.city), "'RO'", q(c.phone), q(c.contactName),
    num(c.daysToPay), num(c.onTimePct), num(c.creditScore), num(c.completed || 0), q(c.memberSince), 'true'].join(', ')});`);
}

const loads = s.listings.filter((l) => l.kind === 'load');
const bidsByLoad = {};
for (const b of s.bids) (bidsByLoad[b.loadId] ||= []).push({ ...b, carrierId: remap(b.carrierId) });
for (const l of loads) {
  const id = uuid(l.id);
  const shipper = remap(l.shipperId);
  out.push(`insert into loads(id, shipper_company_id, from_city, from_country, to_city, to_country, load_date, unload_date, load_window, unload_window, weight_t, volume_m3, pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur, payment_terms_days, notes, contact_name, phone, status, carrier_company_id, final_price_eur, is_demo, created_at, updated_at) values (${[
    q(id), q(uuid(shipper)), q(l.fromCity), q(l.fromCountry), q(l.toCity), q(l.toCountry), dayOff(l.loadDate), dayOff(l.unloadDate), q(l.loadWindow), q(l.unloadWindow),
    num(l.weight), num(l.volume), num(l.pallets), q(l.vehicleType), num(l.distanceKm), num(l.price), q(l.bidMode), tsOff(l.bidDeadline), num(l.bookNowPrice),
    num(l.paymentTerms), q(l.notes), q(l.contactName), q(l.phone), q(l.status), l.carrierId ? q(uuid(remap(l.carrierId))) : 'null', num(l.finalPrice), 'true',
    tsOff(new Date(l.createdAt).toISOString()), tsOff(new Date(l.createdAt).toISOString())].join(', ')});`);
  const seen = new Set();
  for (const b of bidsByLoad[l.id] || []) {
    if (seen.has(b.carrierId)) continue; // o ofertă per transportator
    seen.add(b.carrierId);
    out.push(`insert into bids(id, load_id, carrier_company_id, price_eur, counter_price_eur, note, status, created_at, updated_at) values (${[
      q(uuid(b.id)), q(id), q(uuid(b.carrierId)), num(b.price), num(b.counterPrice), q(b.note), q(b.status), tsOff(b.createdAt), tsOff(b.createdAt)].join(', ')});`);
  }
  for (const h of l.statusHistory || []) {
    if (h.status === 'activ') continue;
    out.push(`insert into load_status_events(load_id, status, at) values (${q(id)}, ${q(h.status)}, ${tsOff(h.at)});`);
  }
  if (l.carrierId) {
    const win = (bidsByLoad[l.id] || []).find((b) => b.status === 'acceptata');
    const hist = Object.fromEntries((l.statusHistory || []).map((h) => [h.status, h.at]));
    out.push(`insert into bookings(load_id, bid_id, shipper_company_id, carrier_company_id, price_eur, distance_km, booked_at, picked_up_at, delivered_at) values (${[
      q(id), win ? q(uuid(win.id)) : 'null', q(uuid(shipper)), q(uuid(remap(l.carrierId))), num(l.finalPrice), num(l.distanceKm), tsOff(hist.atribuit), tsOff(hist.in_tranzit), tsOff(hist.livrat)].join(', ')});`);
  }
}
for (const t of s.listings.filter((l) => l.kind === 'truck')) {
  out.push(`insert into trucks(id, carrier_company_id, loc_city, loc_country, dest_city, dest_country, avail_date, vehicle_type, capacity_t, pallets, volume_m3, notes, contact_name, phone, is_demo, created_at) values (${[
    q(uuid(t.id)), q(uuid(remap(t.carrierId))), q(t.locCity), q(t.locCountry), q(t.destCity), q(t.destCountry), dayOff(t.availDate), q(t.vehicleType), num(t.capacity), num(t.pallets), num(t.volume),
    q(t.notes), q(t.contactName), q(t.phone), 'true', tsOff(new Date(t.createdAt).toISOString())].join(', ')});`);
}
for (const r of s.ratings) {
  const c = remap(r.companyId), by = remap(r.byCompanyId);
  if (c === by) continue;
  out.push(`insert into ratings(company_id, by_company_id, stars, comment, created_at) values (${[q(uuid(c)), q(uuid(by)), num(r.stars), q(r.comment), tsOff(r.createdAt)].join(', ')});`);
}
out.push('commit;');
writeFileSync('supabase/seed-demo.sql', out.join('\n') + '\n');  // rulează din rădăcina repo-ului
console.log('statements', out.length);
