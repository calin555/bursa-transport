// Test de integrare pe proiectul Supabase REAL (HTTP + Realtime), cu conturi de test create prin SQL (example.com).
// Folosire: BT_TEST_USERS=/cale/test-users.json npm run test:live     (fișierul NU se comite: conține parola de test)
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(fs.readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => l.split('=').map((x) => x.trim())));
const URL_ = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const cfg = JSON.parse(fs.readFileSync(process.env.BT_TEST_USERS || '/workspace/bursa-notes/test-users.json', 'utf8'));
let failures = 0, passes = 0;
const check = (cond, msg, extra) => { if (cond) passes++; else failures++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}${extra !== undefined ? ' → ' + JSON.stringify(extra) : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const U = {};
for (const u of cfg.users) {
  const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: u.email, password: cfg.password });
  if (error) { console.error('login', u.email, error.message); process.exit(1); }
  const { data: prof } = await sb.from('profiles').select('company_id, is_admin').eq('id', data.user.id).single();
  U[u.key] = { sb, uid: data.user.id, company: prof.company_id, admin: prof.is_admin };
}
check(Object.keys(U).length === cfg.users.length, `autentificare email+parolă pentru ${cfg.users.length} conturi de test`);
const anon = createClient(URL_, KEY, { auth: { persistSession: false } });
const rpc = async (who, fn, args) => { const { data, error } = await U[who].sb.rpc(fn, args); return { data, error }; };

// --- ceas server ---
{
  const t0 = Date.now(); const { data } = await anon.rpc('server_now'); const t1 = Date.now();
  const off = Date.parse(data) - (t0 + t1) / 2;
  check(Math.abs(off) < 5000, `server_now() accesibil anonim; offset ceas box↔server ${Math.round(off)} ms, RTT ${t1 - t0} ms`);
}
// --- creare încărcare (expeditor), cu încercare de manipulare a statisticilor ---
const mkLoad = async (who, extra = {}) => {
  const row = { shipper_company_id: U[who].company, created_by: U[who].uid, from_city: 'Cluj-Napoca', from_country: 'RO', to_city: 'Viena', to_country: 'AT',
    vehicle_type: 'prelata', distance_km: 800, budget_eur: 1500, bid_mode: 'licitatie', bid_deadline: new Date(Date.now() + 20 * 60e3).toISOString(),
    auction_visibility: 'public', min_decrement_eur: 10, notes: '[TEST automat]', contact_name: 'Test', phone: '+40 700 000 999', ...extra };
  const { data, error } = await U[who].sb.from('loads').insert(row).select('id, bid_count, best_bid_eur, status, is_demo').single();
  if (error) throw new Error('insert load: ' + error.message);
  return data;
};
const L = await mkLoad('s1', { bid_count: 50, best_bid_eur: 1, is_demo: true });
check(L.bid_count === 0 && L.best_bid_eur === null && L.status === 'activ' && L.is_demo === false, 'insert direct: serverul ignoră bid_count/best_bid/is_demo trimise de client');

// --- Realtime: c4 ascultă topicul load:<id> ---
const rtEvents = [];
const ch = U.c4.sb.channel('load:' + L.id).on('broadcast', { event: 'change' }, (m) => rtEvents.push({ at: Date.now(), p: m.payload }));
const subscribed = await new Promise((res) => { ch.subscribe((st) => { if (st === 'SUBSCRIBED') res(true); if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') res(false); }); setTimeout(() => res(false), 10000); });
check(subscribed, 'Realtime: abonare la topicul load:<id> (cheie publishable, utilizator autentificat)');

// --- licitație publică inversă ---
let t = Date.now();
let r = await rpc('c1', 'place_bid', { p_load_id: L.id, p_price: 1200 });
check(!r.error && Number(r.data?.price_eur) === 1200, 'C1 licitează 1200 €', r.error?.message);
await sleep(2500);
check(rtEvents.length > 0, `Realtime: C4 a primit evenimentul ofertei în ${rtEvents.length ? rtEvents[0].at - t : '—'} ms`);
r = await rpc('c2', 'place_bid', { p_load_id: L.id, p_price: 1195 });
check(!!r.error, 'C2 la 1195 € (sub pasul minim de 10 €) → refuzat', r.error?.message);
r = await rpc('c2', 'place_bid', { p_load_id: L.id, p_price: 1190 });
check(!r.error, 'C2 coboară la 1190 €', r.error?.message);
r = await rpc('c1', 'place_bid', { p_load_id: L.id, p_price: 1250 });
check(!!r.error, 'C1 nu își poate urca oferta', r.error?.message);
for (const bad of [-1, 0, 5, 2000000, 100.123]) {
  r = await rpc('c3', 'place_bid', { p_load_id: L.id, p_price: bad });
  check(!!r.error, `preț manipulat ${bad} → refuzat`, r.error?.message);
}
r = await rpc('s1', 'place_bid', { p_load_id: L.id, p_price: 100 });
check(!!r.error, 'expeditorul nu poate licita la propria încărcare', r.error?.message);
// manipulare directă
{
  const up = await U.c1.sb.from('bids').update({ price_eur: 1 }).eq('load_id', L.id).select();
  check(!!up.error || (up.data || []).length === 0, 'UPDATE direct pe bids (preț 1 €) → refuzat', up.error?.code);
  const ins = await U.c1.sb.from('bids').insert({ load_id: L.id, carrier_company_id: U.c1.company, price_eur: 1 });
  check(!!ins.error, 'INSERT direct pe bids → refuzat', ins.error?.code);
  const dl = await U.c1.sb.from('loads').update({ bid_deadline: new Date(Date.now() + 30 * 86400e3).toISOString() }).eq('id', L.id).select();
  check(!!dl.error || (dl.data || []).length === 0, 'transportatorul nu poate muta termenul licitației', dl.error?.code);
  const dl2 = await U.s1.sb.from('loads').update({ bid_deadline: new Date(Date.now() + 3 * 60e3).toISOString() }).eq('id', L.id).select();
  check(!!dl2.error || (dl2.data || []).length === 0, 'expeditorul nu poate scurta termenul după prima ofertă', dl2.error?.code);
  const st = await U.s1.sb.from('loads').update({ status: 'atribuit' }).eq('id', L.id).select();
  check(!!st.error, 'status/atribuire nu se pot seta direct (doar prin RPC)', st.error?.code);
}
// proxy bidding
r = await rpc('c3', 'set_proxy_bid', { p_load_id: L.id, p_min_price: 1000 });
check(!r.error, 'C3 activează licitarea automată cu minim 1000 €', r.error?.message);
{
  const { data } = await anon.from('loads').select('best_bid_eur, bid_count').eq('id', L.id).single();
  check(Number(data.best_bid_eur) === 1180, `proxy C3 a plasat automat 1180 € (cea mai bună − 10)`, data);
}
r = await rpc('c2', 'place_bid', { p_load_id: L.id, p_price: 1100 });
{
  const { data } = await anon.from('loads').select('best_bid_eur').eq('id', L.id).single();
  check(!r.error && Number(data.best_bid_eur) === 1090, 'C2 coboară la 1100 € → proxy C3 răspunde instant cu 1090 €', data);
}
r = await rpc('c2', 'place_bid', { p_load_id: L.id, p_price: 990 });
{
  const { data } = await anon.from('loads').select('best_bid_eur').eq('id', L.id).single();
  const { data: mine } = await U.c3.sb.from('bids').select('price_eur').eq('load_id', L.id).eq('carrier_company_id', U.c3.company).single();
  check(Number(data.best_bid_eur) === 990 && Number(mine.price_eur) >= 1000, 'C2 la 990 € (sub minimul C3) → C3 nu coboară sub 1000 €', { best: data.best_bid_eur, c3: mine.price_eur });
}
// istoric imuabil
{
  const { data: ev } = await U.s1.sb.from('bid_events').select('event, source, price_eur').eq('load_id', L.id).order('at');
  check(ev.length >= 5 && ev.some((e) => e.source === 'proxy'), `istoric oferte: ${ev.length} evenimente, inclusiv cele automate (proxy)`);
  const del = await U.s1.sb.from('bid_events').delete().eq('load_id', L.id).select();
  check(!!del.error || (del.data || []).length === 0, 'istoricul nu poate fi șters', del.error?.code);
}
// anon nu vede ofertele / contactele
{
  const b = await anon.from('bids').select('id').eq('load_id', L.id);
  check(!!b.error || b.data.length === 0, 'anonim: nu vede ofertele', b.error?.code);
  const ph = await anon.from('loads').select('phone').eq('id', L.id);
  check(!!ph.error, 'anonim: telefonul expeditorului nu e citibil', ph.error?.code);
  const pb = await anon.rpc('place_bid', { p_load_id: L.id, p_price: 500 });
  check(!!pb.error, 'anonim: place_bid refuzat', pb.error?.code);
  const au = await U.c1.sb.from('audit_log').select('id').limit(1);
  check(!au.error && au.data.length === 0, 'non-admin: jurnalul de audit e invizibil');
  const au2 = await U.adm.sb.from('audit_log').select('id').limit(5);
  check(!au2.error && au2.data.length > 0, 'admin: vede jurnalul de audit');
}
// licitație confidențială
{
  const S2 = await mkLoad('s2', { auction_visibility: 'sealed', to_city: 'Praga', to_country: 'CZ' });
  await rpc('c1', 'place_bid', { p_load_id: S2.id, p_price: 900 });
  const r2 = await rpc('c2', 'place_bid', { p_load_id: S2.id, p_price: 950 });
  check(!r2.error, 'sealed: C2 poate licita peste C1 (nu știe oferta lui)', r2.error?.message);
  const seen = await U.c2.sb.from('bids').select('carrier_company_id').eq('load_id', S2.id);
  check(seen.data.length === 1 && seen.data[0].carrier_company_id === U.c2.company, 'sealed: C2 își vede doar oferta proprie');
  const owner = await U.s2.sb.from('bids').select('id').eq('load_id', S2.id);
  check(owner.data.length === 2, 'sealed: expeditorul vede ambele oferte');
  const pub = await anon.from('loads').select('best_bid_eur, bid_count').eq('id', S2.id).single();
  check(pub.data.best_bid_eur === null && pub.data.bid_count === 2, 'sealed: cea mai bună ofertă nu e publică', pub.data);
  const ev = await U.c2.sb.from('bid_events').select('carrier_company_id').eq('load_id', S2.id);
  check(ev.data.every((e) => e.carrier_company_id === U.c2.company), 'sealed: istoricul nu dezvăluie ofertele altora');
  const px = await rpc('c2', 'set_proxy_bid', { p_load_id: S2.id, p_min_price: 500 });
  check(!!px.error, 'sealed: licitarea automată nu e permisă (ar dezvălui informații)', px.error?.message);
}
// concurență HTTP: Rezervă acum — 4 transportatori × 5 cereri simultane
{
  const F = await mkLoad('s1', { bid_mode: 'licitatie_fix', book_now_eur: 1400, to_city: 'Budapesta', to_country: 'HU' });
  const res = await Promise.all(['c1', 'c2', 'c3', 'c4'].flatMap((k) => Array.from({ length: 5 }, () => rpc(k, 'book_now', { p_load_id: F.id }))));
  const wins = res.filter((x) => !x.error).length;
  const bk = await U.s1.sb.from('bookings').select('carrier_company_id').eq('load_id', F.id);
  const st = await anon.from('loads').select('status, final_price_eur').eq('id', F.id).single();
  check(wins === 1 && bk.data.length === 1 && st.data.status === 'atribuit' && Number(st.data.final_price_eur) === 1400, `20 „Rezervă acum” simultane pe HTTP → ${wins} câștigător, ${bk.data.length} booking`);
}
// concurență HTTP: 4 transportatori × 10 oferte simultane descrescătoare
{
  const C = await mkLoad('s2', { to_city: 'Milano', to_country: 'IT', budget_eur: 3000 });
  const t0 = Date.now();
  const res = await Promise.all(['c1', 'c2', 'c3', 'c4'].flatMap((k, j) => Array.from({ length: 10 }, (_, i) => rpc(k, 'place_bid', { p_load_id: C.id, p_price: 2900 - i * 40 - j * 10 }))));
  const ms = Date.now() - t0;
  const unexpected = res.filter((x) => x.error && !/oferta|ofertă|Prea multe|pas|mai mic|cea mai bună|urca/i.test(x.error.message));
  const { data: bids } = await U.s2.sb.from('bids').select('carrier_company_id, price_eur, status').eq('load_id', C.id).eq('status', 'activa');
  const { data: l } = await anon.from('loads').select('best_bid_eur, bid_count').eq('id', C.id).single();
  const min = Math.min(...bids.map((b) => Number(b.price_eur)));
  check(unexpected.length === 0 && bids.length <= 4 && l.bid_count === bids.length && Number(l.best_bid_eur) === min,
    `40 oferte HTTP simultane în ${ms} ms: ${res.filter((x) => !x.error).length} acceptate, statistici consistente (best=${l.best_bid_eur}, oferte active=${bids.length})`, unexpected.map((u) => u.error.message).slice(0, 2));
}
// atribuire: accept + încercare de dublă atribuire
{
  const { data: bids } = await U.s1.sb.from('bids').select('id, carrier_company_id, price_eur').eq('load_id', L.id).eq('status', 'activa').order('price_eur');
  const res = await Promise.all(bids.slice(0, 3).map((b) => rpc('s1', 'accept_bid', { p_bid_id: b.id })));
  const wins = res.filter((x) => !x.error).length;
  const bk = await U.s1.sb.from('bookings').select('id').eq('load_id', L.id);
  check(wins === 1 && bk.data.length === 1, `accept_bid pe 3 oferte în paralel → ${wins} atribuire, ${bk.data.length} booking`);
  const c = await rpc('c1', 'my_deal_contacts', {});
  check(!c.error, 'contactele se deschid doar părților cursei (my_deal_contacts)', c.error?.message);
}
// blocare de către admin
{
  const B = await mkLoad('s1', { to_city: 'Sofia', to_country: 'BG' });
  await rpc('c4', 'place_bid', { p_load_id: B.id, p_price: 1000 });
  const bl = await rpc('adm', 'admin_block_company', { p_company: U.c4.company, p_blocked: true, p_reason: 'test automat' });
  check(!bl.error, 'admin blochează firma C4', bl.error?.message);
  const after = await rpc('c4', 'place_bid', { p_load_id: B.id, p_price: 900 });
  check(!!after.error, 'firmă blocată → nu mai poate licita', after.error?.message);
  const { data: l } = await anon.from('loads').select('bid_count').eq('id', B.id).single();
  check(l.bid_count === 0, 'ofertele active ale firmei blocate au fost retrase');
  const nonadmin = await rpc('c1', 'admin_block_company', { p_company: U.c2.company, p_blocked: true, p_reason: 'x' });
  check(!!nonadmin.error, 'non-admin nu poate bloca firme', nonadmin.error?.code);
  await rpc('adm', 'admin_block_company', { p_company: U.c4.company, p_blocked: false, p_reason: null });
}
// XSS / validare
{
  const x = await U.s2.sb.from('loads').insert({ shipper_company_id: U.s2.company, created_by: U.s2.uid, from_city: 'A', to_city: 'B', bid_mode: 'contact', notes: '<script>alert(1)</script>' });
  check(!!x.error, 'conținut cu <script> refuzat de server', x.error?.message);
  const y = await rpc('c1', 'place_bid', { p_load_id: L.id, p_price: 900, p_note: '<img src=x onerror=alert(1)>' });
  check(!!y.error, 'notă ofertă cu handler JS refuzată', y.error?.message);
}
// verificare automată ANAF / VIES prin Edge Function
{
  const v1 = await U.c1.sb.functions.invoke('verify-company', { body: { kind: 'cui_anaf' } });
  let j1 = v1.data; if (v1.error) { try { j1 = await v1.error.context.json(); } catch { j1 = { error: v1.error.message }; } }
  check(!!j1?.verification ? j1.verification.status !== 'verified' : !!j1?.error, 'Edge Function: firmă fără CUI → NU e marcată verificată', j1?.verification?.status || j1?.error);
  const v0 = await anon.functions.invoke('verify-company', { body: { kind: 'cui_anaf' } });
  check(!!v0.error, 'Edge Function: apel anonim refuzat (401)');
  // CUI real (ANAF), denumire declarată diferită → manual_review, nu „verified”
  for (const kind of ['cui_anaf', 'vies']) {
    const v = await U.adm.sb.functions.invoke('verify-company', { body: { kind } });
    let j = v.data; if (v.error) { try { j = await v.error.context.json(); } catch { j = { error: v.error.message }; } }
    console.log(`     ${kind}:`, JSON.stringify(j?.verification ? { status: j.verification.status, source: j.verification.source, official: j.verification.summary?.official_name, reason: j.verification.summary?.reason } : j));
    check(!!j?.verification && j.verification.status !== 'verified' && !!j.verification.checked_at, `Edge Function ${kind}: interogare reală, sursă + oră salvate, denumire nepotrivită → „${j?.verification?.status}”, nu „verificat”`);
  }
  const { data: comp } = await anon.from('companies_public').select('cui_verified, vies_verified, official_name').eq('id', U.adm.company).single();
  check(comp.cui_verified === false && comp.vies_verified === false, 'insignele rămân „neverificat” fără potrivire reală', comp);
}
await U.c4.sb.removeChannel(ch);
console.log(`\n${passes} verificări OK, ${failures} eșuate`);
process.exit(failures ? 1 : 0);
