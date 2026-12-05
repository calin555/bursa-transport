/**
 * Implementarea pe Supabase (Postgres + Auth + Realtime + Storage + Edge Functions).
 * Scrierile sensibile (oferte, proxy, contraoferte, atribuire, status, verificări) trec DOAR prin funcțiile RPC
 * SECURITY DEFINER din supabase/migrations, care validează pe server prețul, termenul, rolul și blochează rândul.
 * În browser NU se păstrează date comerciale (localStorage doar pentru preferințe de interfață).
 */
import { createClient } from '@supabase/supabase-js';
import { buildHistory } from './seed';
import { computeLaneInsights } from './market';
import { estimateKm } from './geo';
import { fetchFacebookFeed } from './feed';
import { syncClock } from './clock';

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = !!(URL_ && KEY);
export const sb = configured
  ? createClient(URL_, KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } })
  : null;
export const SITE_URL = typeof location !== 'undefined' ? location.origin + import.meta.env.BASE_URL : '';

const ROLE_KEY = 'bursa-transport:live:role';
const fail = (msg) => { throw new Error(msg); };
const nn = (v) => (v === '' || v === undefined || (typeof v === 'number' && Number.isNaN(v)) ? null : v);
const numOrNull = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const cc = (v) => (v ? String(v).trim().toUpperCase().slice(0, 2) : null);

// erori: mesajele RPC sunt deja în română; restul le traducem pe scurt
function errMsg(e) {
  const m = e?.message || String(e);
  if (e?.code === 'P0429') return m;                          // limită de cereri (mesaj în română de la server)
  if (e?.code === '42501' && /[ăâîșțĂÂÎȘȚ]/.test(m)) return m;  // refuz explicit cu mesaj românesc
  if (/JWT|not authenticated|permission denied/i.test(m)) return 'Nu ai drept pentru această operație (ești autentificat cu firma potrivită?).';
  if (/row-level security/i.test(m)) return 'Operație refuzată de regulile platformei.';
  if (/duplicate key.*source_url/i.test(m)) return 'Postarea a fost deja importată.';
  if (/duplicate key.*cui/i.test(m)) return 'Există deja o firmă cu acest CUI.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Nu mă pot conecta la server. Verifică internetul.';
  return m;
}
async function run(q) {
  const { data, error } = await q;
  if (error) fail(errMsg(error));
  return data;
}

// ---------------- sesiune / autentificare ----------------
let S = { uid: null, email: null, role: null, companyId: null, company: null, loggedIn: false, needsCompany: false, live: true, canSwitch: false, isAdmin: false };
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(getSession()));

let authSeq = 0; // ultima încărcare de profil câștigă (evită ca un eveniment întârziat să „reloghezeze” după ieșire)
async function loadProfile(user) {
  const my = ++authSeq;
  if (!user) {
    S = { uid: null, email: null, role: null, companyId: null, company: null, loggedIn: false, needsCompany: false, live: true, canSwitch: false, isAdmin: false };
    return;
  }
  const prof = await run(sb.from('profiles').select('company_id, full_name, is_admin').eq('id', user.id).maybeSingle());
  let company = null;
  if (prof?.company_id) company = await run(sb.from('companies_public').select('id, name, type, blocked').eq('id', prof.company_id).maybeSingle());
  if (my !== authSeq) return;
  const type = company?.type || null;
  const pref = localStorage.getItem(ROLE_KEY) === 'carrier' ? 'carrier' : 'shipper';
  const role = type === 'both' ? pref : type === 'carrier' ? 'carrier' : type === 'shipper' ? 'shipper' : null;
  S = { uid: user.id, email: user.email, role, companyId: company?.id || null, company, loggedIn: true, needsCompany: !company, live: true, canSwitch: type === 'both', isAdmin: !!prof?.is_admin, blocked: !!company?.blocked };
}

export async function initSession() {
  const { data } = await sb.auth.getSession();
  await loadProfile(data.session?.user || null);
  const fromReset = /[?&]reset=1/.test(location.search);
  if (/[?&](code|reset)=/.test(location.search)) history.replaceState(null, '', location.pathname + (fromReset ? '#/cont' : location.hash)); // după link magic / resetare (PKCE)
  if (fromReset && S.loggedIn) S = { ...S, recovery: true };
  if (fromReset) setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 0); // replaceState nu declanșează hashchange
  sb.auth.onAuthStateChange((evt, session) => {
    if (evt === 'PASSWORD_RECOVERY') {
      // link de resetare deschis: utilizatorul e autentificat temporar și trebuie să-și seteze parola nouă în Cont
      setTimeout(async () => { await loadProfile(session?.user || null); S = { ...S, recovery: true }; invalidate(); emit(); location.hash = '#/cont'; }, 0);
      return;
    }
    if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') {
      setTimeout(async () => { await loadProfile(session?.user || null); invalidate(); emit(); }, 0);
    }
  });
  return getSession();
}
export function onSessionChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getCurrentUserId() { return S.uid; }
export function getSession() { return { ...S }; }
export function setRole(role) {
  if (!S.canSwitch) return getSession();
  localStorage.setItem(ROLE_KEY, role === 'carrier' ? 'carrier' : 'shipper');
  S = { ...S, role: role === 'carrier' ? 'carrier' : 'shipper' };
  return getSession();
}

export async function signInPassword(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) fail(/Invalid login/i.test(error.message) ? 'Email sau parolă greșită.' : /Email not confirmed/i.test(error.message) ? 'Emailul nu a fost confirmat încă. Verifică-ți căsuța de email.' : errMsg(error));
  const { data } = await sb.auth.getUser();
  await loadProfile(data.user); invalidate(); emit();
  return getSession();
}
export async function signUpPassword(email, password) {
  if (String(password).length < 8) fail('Parola trebuie să aibă cel puțin 8 caractere.');
  const { data, error } = await sb.auth.signUp({ email: String(email).trim(), password, options: { emailRedirectTo: SITE_URL } });
  if (error) {
    if (/not authorized|sending.*email|confirmation email/i.test(error.message)) fail('Contul nu a putut fi creat: serverul de email al platformei nu e încă configurat pentru adrese noi. Încearcă mai târziu.');
    if (/already registered/i.test(error.message)) fail('Există deja un cont cu acest email. Intră în cont.');
    fail(errMsg(error));
  }
  if (data.session) { await loadProfile(data.user); invalidate(); emit(); return { confirmed: true }; }
  return { confirmed: false };
}
export async function sendMagicLink(email) {
  const { error } = await sb.auth.signInWithOtp({ email: String(email).trim(), options: { emailRedirectTo: SITE_URL, shouldCreateUser: true } });
  if (error) fail(/rate limit/i.test(error.message) ? 'Prea multe emailuri trimise. Încearcă peste o oră sau folosește parola.' : /not authorized/i.test(error.message) ? 'Serverul de email al platformei nu poate trimite încă la această adresă. Folosește parola.' : errMsg(error));
}
export async function signOut() { await sb.auth.signOut(); await loadProfile(null); invalidate(); emit(); }

// Supabase: rpc('register_company') – creează firma și leagă utilizatorul de ea (o singură dată)
export async function registerCompany({ name, type, cui, city, phone, contactName }) {
  if (!S.loggedIn) fail('Intră în cont mai întâi.');
  if (!String(name || '').trim()) fail('Completează numele firmei.');
  if (!['shipper', 'carrier', 'both'].includes(type)) fail('Alege tipul firmei.');
  if (!String(phone || '').trim()) fail('Completează telefonul.');
  await run(sb.rpc('register_company', { p_name: name.trim(), p_type: type, p_cui: nn(String(cui || '').trim()), p_city: nn(String(city || '').trim()), p_phone: phone.trim(), p_contact: nn(String(contactName || '').trim()) }));
  const { data } = await sb.auth.getUser();
  await loadProfile(data.user); invalidate(); emit();
  return getSession();
}

// ---------------- mapare rânduri ↔ obiecte din interfață ----------------
const LOAD_COLS = 'id, shipper_company_id, created_by, from_city, from_country, to_city, to_country, load_date, unload_date, load_window, unload_window, weight_t, volume_m3, pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur, payment_terms_days, notes, status, carrier_company_id, final_price_eur, source, source_url, source_group, source_author, source_text, source_posted_at, bid_count, best_bid_eur, is_demo, created_at, updated_at, auction_visibility, auto_award, min_decrement_eur, extensions, closed_at';
const COMPANY_COLS = 'id, name, official_name, type, city, country, vat_country, cui, cui_verified, vies_verified, transport_license, license_verified, cmr_insurance_eur, cmr_insurance_valid_until, cmr_verified, iban_verified, representative_verified, fleet_size, days_to_pay_avg, on_time_pct, credit_score, completed, member_since, is_demo, blocked, risk_score, created_at, rating_avg, rating_count';

const rowToLoad = (r) => ({
  id: r.id, kind: 'load', shipperId: r.shipper_company_id, carrierId: r.carrier_company_id, ownerId: r.created_by,
  fromCity: r.from_city || '', fromCountry: r.from_country || '', toCity: r.to_city || '', toCountry: r.to_country || '',
  loadDate: r.load_date || '', unloadDate: r.unload_date || '', loadWindow: r.load_window || '', unloadWindow: r.unload_window || '',
  weight: r.weight_t ?? '', volume: r.volume_m3 ?? '', pallets: r.pallets ?? '', vehicleType: r.vehicle_type || '',
  distanceKm: r.distance_km, price: r.budget_eur, bidMode: r.bid_mode, bidDeadline: r.bid_deadline, bookNowPrice: r.book_now_eur,
  paymentTerms: r.payment_terms_days ?? '', notes: r.notes || '', status: r.status, finalPrice: r.final_price_eur,
  source: r.source === 'facebook' ? 'facebook' : 'platforma', sourceUrl: r.source_url || '', sourceGroup: r.source_group || '',
  sourceAuthor: r.source_author || '', sourceText: r.source_text || '', bidCount: r.bid_count || 0, bestBid: r.best_bid_eur,
  demo: r.is_demo, createdAt: Date.parse(r.created_at), contactName: '', phone: '', myBid: null,
  auctionVisibility: r.auction_visibility || 'public', autoAward: !!r.auto_award, minDecrement: Number(r.min_decrement_eur || 10),
  extensions: r.extensions || 0, closedAt: r.closed_at,
});
const rowToTruck = (r) => ({
  id: r.id, kind: 'truck', carrierId: r.carrier_company_id, ownerId: r.created_by, locCity: r.loc_city || '', locCountry: r.loc_country || '',
  destCity: r.dest_city || '', destCountry: r.dest_country || '', availDate: r.avail_date || '', vehicleType: r.vehicle_type || '',
  capacity: r.capacity_t ?? '', pallets: r.pallets ?? '', volume: r.volume_m3 ?? '', notes: r.notes || '', contactName: r.contact_name || '',
  phone: r.phone || '', source: r.source === 'facebook' ? 'facebook' : 'platforma', sourceUrl: r.source_url || '', sourceGroup: r.source_group || '',
  sourceAuthor: r.source_author || '', sourceText: r.source_text || '', demo: r.is_demo, createdAt: Date.parse(r.created_at),
});
const rowToCompany = (r) => ({
  id: r.id, name: r.name, type: r.type, city: r.city || '', cui: r.cui || '', cuiVerified: r.cui_verified, license: r.transport_license,
  licenseVerified: r.license_verified, cmrInsurance: r.cmr_insurance_eur ? { amount: Number(r.cmr_insurance_eur), validUntil: r.cmr_insurance_valid_until } : null,
  fleet: r.fleet_size, daysToPay: r.days_to_pay_avg, onTimePct: r.on_time_pct, creditScore: r.credit_score, completed: r.completed || 0,
  memberSince: r.member_since, ratingAvg: r.rating_avg == null ? null : Number(r.rating_avg), ratingCount: Number(r.rating_count || 0),
  demo: r.is_demo, me: r.id === S.companyId, phone: '', contactName: '',
  officialName: r.official_name || '', vatCountry: r.vat_country || 'RO', viesVerified: !!r.vies_verified, cmrVerified: !!r.cmr_verified,
  ibanVerified: !!r.iban_verified, representativeVerified: !!r.representative_verified, blocked: !!r.blocked, riskScore: r.risk_score,
});
const rowToBid = (r) => ({ id: r.id, loadId: r.load_id, carrierId: r.carrier_company_id, price: Number(r.price_eur), counterPrice: r.counter_price_eur == null ? null : Number(r.counter_price_eur), note: r.note || '', status: r.status, bookNow: r.is_book_now, createdAt: r.created_at });

function loadToRow(d) {
  const row = {
    from_city: nn(d.fromCity), from_country: cc(d.fromCountry), to_city: nn(d.toCity), to_country: cc(d.toCountry),
    load_date: nn(d.loadDate), unload_date: nn(d.unloadDate), load_window: nn(d.loadWindow), unload_window: nn(d.unloadWindow),
    weight_t: numOrNull(d.weight), volume_m3: numOrNull(d.volume), pallets: numOrNull(d.pallets), vehicle_type: nn(d.vehicleType),
    distance_km: numOrNull(d.distanceKm) ?? estimateKm(d.fromCity, d.toCity) ?? null, budget_eur: numOrNull(d.price),
    bid_mode: d.bidMode || 'contact', bid_deadline: String(d.bidMode || '').includes('licitatie') ? nn(d.bidDeadline) : null,
    book_now_eur: String(d.bidMode || '').includes('fix') ? numOrNull(d.bookNowPrice) : null,
    payment_terms_days: numOrNull(d.paymentTerms), notes: nn(d.notes), contact_name: nn(d.contactName), phone: nn(d.phone),
  };
  if (String(row.bid_mode).includes('licitatie')) {
    row.auction_visibility = d.auctionVisibility === 'sealed' ? 'sealed' : 'public';
    row.auto_award = !!d.autoAward;
    row.min_decrement_eur = Math.min(1000, Math.max(1, Number(d.minDecrement) || 10));
  }
  return row;
}
function truckToRow(d) {
  return {
    loc_city: nn(d.locCity), loc_country: cc(d.locCountry), dest_city: nn(d.destCity), dest_country: cc(d.destCountry), avail_date: nn(d.availDate),
    vehicle_type: nn(d.vehicleType), capacity_t: numOrNull(d.capacity), pallets: numOrNull(d.pallets), volume_m3: numOrNull(d.volume),
    notes: nn(d.notes), contact_name: nn(d.contactName), phone: nn(d.phone),
  };
}
const sourceCols = (d) => (d.source === 'facebook'
  ? { source: 'facebook', source_url: nn(d.sourceUrl), source_group: nn(d.sourceGroup), source_author: nn(d.sourceAuthor), source_text: nn(d.sourceText) }
  : {});

// ---------------- firme, rating ----------------
let contactsCache = null;   // contactele firmelor cu care am o cursă (my_deal_contacts)
async function dealContacts() {
  if (!S.loggedIn) return [];
  if (!contactsCache) contactsCache = run(sb.rpc('my_deal_contacts')).catch(() => []);
  return contactsCache;
}
function invalidate() { contactsCache = null; }

// Supabase: companies_public (rating mediu, curse finalizate) + contactele părților
export async function listCompanies() {
  const [rows, contacts] = await Promise.all([run(sb.from('companies_public').select(COMPANY_COLS)), dealContacts()]);
  const byId = Object.fromEntries((contacts || []).map((c) => [c.company_id, c]));
  return rows.map((r) => { const c = rowToCompany(r); const k = byId[c.id]; if (k) { c.phone = k.phone || ''; c.contactName = k.contact_name || ''; } return c; });
}
export async function getCompany(id) {
  return (await listCompanies()).find((c) => c.id === id) || null;
}
export async function listRatings(companyId) {
  const rows = await run(sb.from('ratings').select('id, company_id, by_company_id, stars, comment, created_at').eq('company_id', companyId).order('created_at', { ascending: false }));
  return rows.map((r) => ({ id: r.id, companyId: r.company_id, byCompanyId: r.by_company_id, stars: r.stars, comment: r.comment || '', createdAt: r.created_at }));
}

export { fetchFacebookFeed };

// ---------------- anunțuri ----------------
const normUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.|m\.|mbasic\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

export async function listListings(kind) {
  const [loadRows, truckRows, feed, myBids] = await Promise.all([
    kind === 'truck' ? [] : run(sb.from('loads').select(LOAD_COLS).order('created_at', { ascending: false }).limit(1000)),
    kind === 'load' ? [] : run(sb.from('trucks').select('*').order('created_at', { ascending: false }).limit(1000)),
    fetchFacebookFeed(),
    S.loggedIn && S.companyId ? run(sb.from('bids').select('*').eq('carrier_company_id', S.companyId).neq('status', 'retrasa')) : [],
  ]);
  const mine = Object.fromEntries(myBids.map((b) => [b.load_id, rowToBid(b)]));
  const db = [...loadRows.map(rowToLoad).map((l) => ({ ...l, myBid: mine[l.id] || null })), ...truckRows.map(rowToTruck)];
  const dbUrls = new Set(db.filter((l) => l.sourceUrl).map((l) => normUrl(l.sourceUrl)));
  const remote = feed.filter((f) => !(f.sourceUrl && dbUrls.has(normUrl(f.sourceUrl))));
  const all = [...db, ...remote];
  return kind ? all.filter((l) => l.kind === kind) : all;
}

export async function getListing(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return (await fetchFacebookFeed()).find((l) => l.id === id) || null;
  const row = await run(sb.from('loads').select(LOAD_COLS).eq('id', id).maybeSingle());
  if (!row) {
    const t = await run(sb.from('trucks').select('*').eq('id', id).maybeSingle());
    return t ? rowToTruck(t) : null;
  }
  const l = rowToLoad(row);
  const [events, contact, mine] = await Promise.all([
    run(sb.from('load_status_events').select('status, at, by_company_id').eq('load_id', id).order('at')),
    run(sb.rpc('load_contact', { p_load_id: id })),
    S.loggedIn && S.companyId ? run(sb.from('bids').select('*').eq('load_id', id).eq('carrier_company_id', S.companyId).neq('status', 'retrasa').maybeSingle()) : null,
  ]);
  l.statusHistory = [{ status: 'activ', at: row.created_at }, ...events.map((e) => ({ status: e.status, at: e.at, byCompanyId: e.by_company_id }))];
  if (contact?.[0]) { l.contactName = contact[0].contact_name || ''; l.phone = contact[0].phone || ''; }
  l.myBid = mine ? rowToBid(mine) : null;
  return l;
}
export const isDuplicateSource = (url, all) => !!url && all.some((l) => l.sourceUrl && normUrl(l.sourceUrl) === normUrl(url));

function requireCompany() {
  if (!S.loggedIn) fail('Intră în cont ca să publici sau să licitezi.');
  if (!S.companyId) fail('Înregistrează-ți firma mai întâi (pagina Cont).');
}
// Supabase: insert into loads / trucks (RLS: doar în numele firmei proprii)
export async function createListing(data) {
  requireCompany();
  if (data.kind === 'load') {
    if (S.role !== 'shipper') fail('Doar expeditorii publică încărcături. Firma ta este înregistrată ca transportator.');
    const row = { ...loadToRow(data), ...sourceCols(data), shipper_company_id: S.companyId, created_by: S.uid };
    if (row.source === 'facebook') { row.bid_mode = 'contact'; row.bid_deadline = null; row.book_now_eur = null; }
    return rowToLoad(await run(sb.from('loads').insert(row).select(LOAD_COLS).single()));
  }
  if (S.role !== 'carrier') fail('Doar transportatorii publică camioane libere. Firma ta este înregistrată ca expeditor.');
  const row = { ...truckToRow(data), ...sourceCols(data), carrier_company_id: S.companyId, created_by: S.uid };
  return rowToTruck(await run(sb.from('trucks').insert(row).select('*').single()));
}
export async function createListings(items) {
  const out = [];
  for (const it of items) out.push(await createListing(it));
  return out;
}
// Supabase: update loads (RLS: doar proprietarul, doar cât e „activ” și fără oferte)
export async function updateListing(id, data) {
  requireCompany();
  if (data.kind === 'truck' || (!data.kind && !data.fromCity && data.locCity)) {
    const r = await run(sb.from('trucks').update(truckToRow(data)).eq('id', id).select('*'));
    if (!r.length) fail('Anunțul nu poate fi modificat.');
    return rowToTruck(r[0]);
  }
  const row = { ...loadToRow(data), updated_at: new Date().toISOString() };
  const r = await run(sb.from('loads').update(row).eq('id', id).select(LOAD_COLS));
  if (!r.length) {
    const t = await run(sb.from('trucks').update(truckToRow(data)).eq('id', id).select('*'));
    if (t.length) return rowToTruck(t[0]);
    fail('Anunțul nu mai poate fi modificat (are deja oferte sau a fost atribuit).');
  }
  return rowToLoad(r[0]);
}
export async function deleteListing(id) {
  requireCompany();
  const r = await run(sb.from('loads').delete().eq('id', id).select('id'));
  if (r.length) return;
  const t = await run(sb.from('trucks').delete().eq('id', id).select('id'));
  if (!t.length) fail('Anunțul nu poate fi șters (are oferte sau nu îți aparține).');
}

// ---------------- licitație (doar prin RPC) ----------------
export async function listBids(loadId) {
  if (!S.loggedIn || !/^[0-9a-f-]{36}$/i.test(loadId)) return [];
  const rows = await run(sb.from('bids').select('*').eq('load_id', loadId).order('price_eur').order('created_at'));
  return rows.map(rowToBid);
}
export async function listMyBids() {
  if (!S.companyId) return [];
  const rows = await run(sb.from('bids').select('*').eq('carrier_company_id', S.companyId).order('created_at', { ascending: false }));
  return rows.map(rowToBid);
}
function requireRole(role) {
  requireCompany();
  if (S.role !== role) fail(role === 'carrier' ? 'Doar transportatorii pot licita sau rezerva.' : 'Doar expeditorul încărcării poate face asta.');
}
export async function placeBid(loadId, { price, note }) {
  requireRole('carrier');
  const p = Math.round(Number(price));
  if (!(p >= 10) || p > 1000000) fail('Introdu un preț valid în EUR.');
  await run(sb.rpc('place_bid', { p_load_id: loadId, p_price: p, p_note: nn(String(note || '').slice(0, 500)) }));
}
export async function withdrawBid(bidId) { requireCompany(); await run(sb.rpc('withdraw_bid', { p_bid_id: bidId })); }
export async function counterBid(bidId, price) {
  requireRole('shipper');
  const p = Math.round(Number(price));
  if (!(p >= 10)) fail('Introdu un preț valid.');
  await run(sb.rpc('counter_bid', { p_bid_id: bidId, p_price: p }));
}
export async function declineBid(bidId) { requireCompany(); await run(sb.rpc('decline_bid', { p_bid_id: bidId })); }
export async function acceptBid(bidId) { requireRole('shipper'); await run(sb.rpc('accept_bid', { p_bid_id: bidId })); invalidate(); }
export async function acceptCounter(bidId) { requireRole('carrier'); await run(sb.rpc('accept_counter', { p_bid_id: bidId })); invalidate(); }
export async function bookNow(loadId) { requireRole('carrier'); await run(sb.rpc('book_now', { p_load_id: loadId })); invalidate(); }

export async function setLoadStatus(loadId, status) { requireCompany(); await run(sb.rpc('set_load_status', { p_load_id: loadId, p_status: status })); }

// ---------------- evaluări ----------------
async function bookingFor(loadId) {
  return run(sb.from('bookings').select('id, shipper_company_id, carrier_company_id, delivered_at').eq('load_id', loadId).maybeSingle());
}
export async function rateCounterparty(loadId, { stars, comment }) {
  requireCompany();
  const bk = await bookingFor(loadId);
  if (!bk || !bk.delivered_at) fail('Poți evalua doar după livrare.');
  const target = bk.shipper_company_id === S.companyId ? bk.carrier_company_id : bk.carrier_company_id === S.companyId ? bk.shipper_company_id : fail('Doar părțile cursei pot lăsa o evaluare.');
  const st = Math.round(Number(stars));
  if (!(st >= 1 && st <= 5)) fail('Alege între 1 și 5 stele.');
  const { error } = await sb.from('ratings').insert({ booking_id: bk.id, company_id: target, by_company_id: S.companyId, stars: st, comment: nn(String(comment || '').slice(0, 500)) });
  if (error) fail(/duplicate/i.test(error.message) ? 'Ai evaluat deja această cursă.' : errMsg(error));
}
export async function myRatingFor(loadId) {
  if (!S.companyId || !/^[0-9a-f-]{36}$/i.test(loadId)) return null;
  const bk = await bookingFor(loadId);
  if (!bk) return null;
  const r = await run(sb.from('ratings').select('stars, comment, created_at').eq('booking_id', bk.id).eq('by_company_id', S.companyId).maybeSingle());
  return r ? { stars: r.stars, comment: r.comment || '', createdAt: r.created_at } : null;
}

// ---------------- mesaje ----------------
export async function listMessages(loadId) {
  if (!S.loggedIn || !/^[0-9a-f-]{36}$/i.test(loadId)) return [];
  const rows = await run(sb.from('messages').select('id, load_id, company_id, body, created_at').eq('load_id', loadId).order('created_at'));
  return rows.map((m) => ({ id: m.id, loadId: m.load_id, companyId: m.company_id, text: m.body, createdAt: m.created_at }));
}
export async function sendMessage(loadId, text) {
  requireCompany();
  const t = String(text || '').trim();
  if (!t) fail('Scrie un mesaj.');
  await run(sb.from('messages').insert({ load_id: loadId, company_id: S.companyId, author_id: S.uid, body: t.slice(0, 1000) }));
}

// conversațiile utilizatorului: mesaje pe încărcările lui sau unde firma lui a scris (RLS: doar autentificați)
export async function listRecentMessages(limit = 300) {
  if (!S.loggedIn) return [];
  const rows = await run(sb.from('messages').select('id, load_id, company_id, body, created_at').order('created_at', { ascending: false }).limit(limit));
  return rows.map((m) => ({ id: m.id, loadId: m.load_id, companyId: m.company_id, text: m.body, createdAt: m.created_at }));
}

// ---------------- mesagerie privată între firme (RPC validate; citire prin RLS: doar firmele participante) ----------------
const UUID = /^[0-9a-f-]{36}$/i;
const mapConv = (c) => ({ id: c.id, loadId: c.load_id, bidId: c.bid_id, counterpartId: c.counterpart_id, counterpartName: c.counterpart_name, counterpartBlocked: !!c.counterpart_blocked,
  lastAt: c.last_message_at || c.created_at, lastText: c.last_body || '', lastSender: c.last_sender, unread: c.unread || 0 });
const mapDm = (m) => ({ id: m.id, conversationId: m.conversation_id, companyId: m.sender_company_id, text: m.body, createdAt: m.created_at });
export async function listConversations() {
  if (!S.loggedIn || !S.companyId) return [];
  return (await run(sb.rpc('my_conversations'))).map(mapConv);
}
export async function listDirectMessages(conversationId) {
  if (!S.loggedIn || !UUID.test(conversationId || '')) return [];
  const rows = await run(sb.from('conversation_messages').select('id, conversation_id, sender_company_id, body, created_at').eq('conversation_id', conversationId).order('created_at').limit(1000));
  return rows.map(mapDm);
}
export async function startConversation(loadId, counterpartId, text) {
  requireCompany();
  return run(sb.rpc('start_conversation', { p_load_id: loadId, p_counterpart: counterpartId, p_body: nn(String(text || '').trim()) }));
}
export async function sendDirectMessage(conversationId, text) {
  requireCompany();
  const t = String(text || '').trim();
  if (!t) fail('Scrie un mesaj.');
  if (t.length > 2000) fail('Mesajul poate avea cel mult 2000 de caractere.');
  return mapDm(await run(sb.rpc('send_direct_message', { p_conversation_id: conversationId, p_body: t })));
}
export async function markConversationRead(conversationId) {
  if (!S.loggedIn || !UUID.test(conversationId || '')) return;
  await run(sb.rpc('mark_conversation_read', { p_conversation_id: conversationId }));
}
export async function unreadMessageCount() {
  if (!S.loggedIn || !S.companyId) return 0;
  return (await run(sb.rpc('unread_message_count'))) || 0;
}
// serverul anunță pe `company:<id>` doar id-ul conversației/mesajului; conținutul se recitește prin RLS
export const subscribeCompany = (companyId, fn, st) => subscribe('company:' + companyId, fn, st);

// ---------------- parolă ----------------
export function passwordStrength(pw) {
  const p = String(pw || '');
  let score = 0;
  if (p.length >= 10) score++;
  if (p.length >= 14) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p)) score++;
  if (/[^A-Za-z0-9]/.test(p)) score++;
  if (/^(.)\1+$/.test(p) || /^(?:1234|parola|password|qwerty)/i.test(p)) score = Math.min(score, 1);
  const level = p.length < 10 ? 0 : score <= 2 ? 1 : score <= 3 ? 2 : 3;
  return { level, label: ['Prea scurtă (minim 10 caractere)', 'Slabă', 'Bună', 'Puternică'][level] };
}
export async function changePassword(currentPassword, newPassword) {
  if (!S.loggedIn) fail('Intră în cont mai întâi.');
  if (String(newPassword).length < 10) fail('Parola nouă trebuie să aibă cel puțin 10 caractere.');
  if (currentPassword != null) {
    const { error } = await sb.auth.signInWithPassword({ email: S.email, password: currentPassword });
    if (error) fail(/Invalid login/i.test(error.message) ? 'Parola actuală nu este corectă.' : errMsg(error));
  }
  if (currentPassword === newPassword) fail('Parola nouă trebuie să fie diferită de cea actuală.');
  const { error } = await sb.auth.updateUser({ password: newPassword });
  if (error) fail(/same.*password|different from the old/i.test(error.message) ? 'Parola nouă trebuie să fie diferită de cea actuală.' : /weak|pwned|leaked/i.test(error.message) ? 'Parola este prea slabă sau apare în liste de parole compromise. Alege alta.' : errMsg(error));
  S = { ...S, recovery: false }; emit();
}
export async function requestPasswordReset(email) {
  const e = String(email || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(e)) fail('Introdu adresa de email a contului.');
  const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: SITE_URL + '?reset=1' });
  if (error) fail(/rate limit|security purposes/i.test(error.message) ? 'Prea multe cereri de resetare. Încearcă din nou peste o oră.' : /not authorized|sending.*email/i.test(error.message) ? 'Serverul de email al platformei nu poate trimite încă la această adresă. Contactează administratorul.' : errMsg(error));
}

// ---------------- tarife pe rută ----------------
let HISTORY = null;
export async function laneInsights(q) {
  HISTORY ||= buildHistory();
  const rows = await run(sb.from('loads').select('from_city, from_country, to_city, to_country, vehicle_type, distance_km, final_price_eur, updated_at')
    .in('status', ['atribuit', 'in_tranzit', 'livrat']).gt('final_price_eur', 0).gt('distance_km', 0).limit(2000)).catch(() => []);
  const real = rows.map((r) => ({ fromCity: r.from_city, fromCountry: r.from_country, toCity: r.to_city, toCountry: r.to_country, vehicleType: r.vehicle_type, distanceKm: r.distance_km, price: Number(r.final_price_eur), date: String(r.updated_at).slice(0, 10) }));
  return computeLaneInsights([...HISTORY, ...real], q);
}


// ---------------- licitare automată (proxy) + istoric imuabil ----------------
export async function setProxyBid(loadId, minPrice) {
  requireRole('carrier');
  const p = Math.round(Number(minPrice));
  if (!(p >= 10) || p > 1000000) fail('Introdu un preț minim valid în EUR.');
  await run(sb.rpc('set_proxy_bid', { p_load_id: loadId, p_min_price: p }));
}
export async function cancelProxyBid(loadId) { requireRole('carrier'); await run(sb.rpc('cancel_proxy_bid', { p_load_id: loadId })); }
export async function myProxyBid(loadId) {
  if (!S.companyId || !/^[0-9a-f-]{36}$/i.test(loadId)) return null;
  const r = await run(sb.from('proxy_bids').select('min_price_eur, active').eq('load_id', loadId).eq('carrier_company_id', S.companyId).maybeSingle());
  return r && r.active ? { minPrice: Number(r.min_price_eur) } : null;
}
export async function listBidEvents(loadId) {
  if (!S.loggedIn || !/^[0-9a-f-]{36}$/i.test(loadId)) return [];
  const rows = await run(sb.from('bid_events').select('id, bid_id, carrier_company_id, event, price_eur, counter_price_eur, source, at').eq('load_id', loadId).order('at', { ascending: false }).limit(200));
  return rows.map((e) => ({ id: e.id, bidId: e.bid_id, carrierId: e.carrier_company_id, event: e.event, price: e.price_eur == null ? null : Number(e.price_eur), counterPrice: e.counter_price_eur == null ? null : Number(e.counter_price_eur), source: e.source, at: e.at }));
}

// ---------------- ceas server + Realtime ----------------
export const syncServerClock = () => syncClock(async () => run(sb.rpc('server_now')));
// Serverul trimite (realtime.send) pe topicurile `load:<id>` și `loads` doar ID-uri; datele se recitesc prin RLS.
export function subscribe(topic, onChange, onStatus) {
  const ch = sb.channel(topic).on('broadcast', { event: 'change' }, (m) => onChange(m.payload || {}))
    .subscribe((status) => onStatus && onStatus(status));
  return () => { sb.removeChannel(ch); };
}
export const subscribeLoad = (loadId, fn, st) => subscribe('load:' + loadId, fn, st);
export const subscribeLoads = (fn, st) => subscribe('loads', fn, st);
// la revenirea online / în prim-plan: resincronizăm ceasul și recitim datele (pierderea de evenimente nu lasă UI-ul vechi)
export function onReconnect(fn) {
  const h = () => { if (navigator.onLine !== false && document.visibilityState !== 'hidden') { syncServerClock(); fn(); } };
  window.addEventListener('online', h); document.addEventListener('visibilitychange', h);
  return () => { window.removeEventListener('online', h); document.removeEventListener('visibilitychange', h); };
}

// ---------------- verificări firme ----------------
export const VERIFICATION_LABEL = { cui_anaf: 'CUI activ (ANAF)', vies: 'Cod TVA intracomunitar (VIES)', arr_license: 'Licență transport (ARR / comunitară)', cmr_insurance: 'Asigurare CMR', iban_holder: 'Titular cont IBAN', representative_id: 'Identitate reprezentant legal' };
export const VERIFICATION_STATUS = { pending: 'În așteptare', verified: 'Verificat', failed: 'Eșuat', manual_review: 'În revizuire', rejected: 'Respins', unavailable: 'Sursă indisponibilă' };
const rowToVerif = (v) => ({ id: v.id, companyId: v.company_id, kind: v.kind, status: v.status, method: v.method, source: v.source, checkedAt: v.checked_at, summary: v.summary || {}, submitted: v.submitted || {}, validUntil: v.valid_until, limitEur: v.limit_eur, reviewNote: v.review_note, createdAt: v.created_at });
export async function listVerifications(companyId) {
  if (!S.loggedIn) return [];
  const q = sb.from('company_verifications').select('id, company_id, kind, status, method, source, checked_at, summary, submitted, valid_until, limit_eur, review_note, created_at').order('created_at', { ascending: false }).limit(100);
  return (await run(companyId ? q.eq('company_id', companyId) : q)).map(rowToVerif);
}
// verificare automată prin Edge Function (ANAF / VIES – surse oficiale gratuite); rezultatul se salvează pe server
export async function verifyCompany(kind) {
  requireCompany();
  const { data, error } = await sb.functions.invoke('verify-company', { body: { kind } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* */ }
    fail(msg);
  }
  return rowToVerif({ company_id: S.companyId, ...data.verification });
}
// verificare manuală: document în Storage (folder = id-ul firmei) + cerere în coada adminului
export async function requestVerification(kind, fields, file) {
  requireCompany();
  if (!file) fail('Atașează documentul (PDF sau imagine, max. 10 MB).');
  if (file.size > 10 * 1024 * 1024) fail('Fișierul depășește 10 MB.');
  if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(file.type)) fail('Sunt acceptate doar PDF, JPG, PNG sau WebP.');
  const v = await run(sb.rpc('request_verification', { p_kind: kind, p_data: fields || {} }));
  const safe = String(file.name || 'document').replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${S.companyId}/${v.id}/${Date.now()}-${safe}`;
  const up = await sb.storage.from('company-docs').upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) fail('Documentul nu a putut fi încărcat: ' + up.error.message);
  await run(sb.from('company_documents').insert({ company_id: S.companyId, verification_id: v.id, kind, storage_path: path, file_name: safe, mime: file.type, size_bytes: file.size, uploaded_by: S.uid }));
  return rowToVerif(v);
}
export async function documentUrl(storagePath) {
  const { data, error } = await sb.storage.from('company-docs').createSignedUrl(storagePath, 300);
  if (error) fail(error.message);
  return data.signedUrl;
}

// ---------------- administrare ----------------
function requireAdmin() { if (!S.isAdmin) fail('Doar administratorii.'); }
export async function adminReviewQueue() {
  requireAdmin();
  const [verifs, docs] = await Promise.all([
    run(sb.from('company_verifications').select('*').order('created_at', { ascending: false }).limit(1000)),
    run(sb.from('company_documents').select('verification_id, storage_path, file_name, mime, size_bytes, created_at')),
  ]);
  const byV = {};
  for (const d of docs) (byV[d.verification_id] ||= []).push({ path: d.storage_path, name: d.file_name, mime: d.mime, size: d.size_bytes });
  // în coadă rămâne doar ultima verificare per firmă + tip, dacă așteaptă revizuire (una ulterioară reușită o închide)
  const seen = new Set();
  const latest = verifs.filter((v) => { const k = v.company_id + v.kind; if (seen.has(k)) return false; seen.add(k); return true; });
  return latest.filter((v) => ['manual_review', 'pending'].includes(v.status)).reverse().map((v) => ({ ...rowToVerif(v), docs: byV[v.id] || [] }));
}
export async function adminReview(id, approve, note, validUntil, limitEur) {
  requireAdmin();
  await run(sb.rpc('admin_review_verification', { p_id: id, p_approve: !!approve, p_note: nn(note), p_valid_until: nn(validUntil), p_limit_eur: numOrNull(limitEur) }));
}
export async function adminBlock(companyId, blocked, reason) { requireAdmin(); await run(sb.rpc('admin_block_company', { p_company: companyId, p_blocked: !!blocked, p_reason: nn(reason) })); }
export async function adminDuplicates() { requireAdmin(); return run(sb.rpc('admin_duplicate_groups')); }
export async function adminAudit(limit = 100) {
  requireAdmin();
  return run(sb.from('audit_log').select('id, at, actor, tbl, op, row_id').order('at', { ascending: false }).limit(limit));
}
