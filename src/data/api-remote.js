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
import { safeSourceUrl } from '../utils';

import { captchaToken } from './captcha';
import { capabilities, companyTypeLabel } from './permissions';
import { camel, snake } from './extra/rows';
const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// previzualizarea dev își ține sesiunea separat de site-ul principal (aceeași origine pe GitHub Pages)
const AUTH_KEY = import.meta.env.VITE_AUTH_STORAGE_KEY || '';
export const configured = !!(URL_ && KEY);
export const sb = configured
  ? createClient(URL_, KEY, { auth: { ...(AUTH_KEY ? { storageKey: AUTH_KEY } : {}), flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true, experimental: { passkey: true } } })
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
  // P0403: firma nu e activată comercial; P0401: e nevoie de reautentificare recentă (step-up) – interfața deschide pasul potrivit
  if (e?.code === 'P0403') { try { window.dispatchEvent(new CustomEvent('bursa:activation-required', { detail: m })); } catch { /* */ } return m; }
  if (e?.code === 'P0401') { try { window.dispatchEvent(new CustomEvent('bursa:reauth-required', { detail: m })); } catch { /* */ } return m; }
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
const EMPTY = { canBid: false, canPublishLoad: false, canPublishTruck: false, typeLabel: '', uid: null, email: null, role: null, companyId: null, company: null, loggedIn: false, needsCompany: false, live: true, canSwitch: false, isAdmin: false, commercial: null, canAct: false, onboarding: null };
let S = { ...EMPTY };
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(getSession()));

let authSeq = 0; // ultima încărcare de profil câștigă (evită ca un eveniment întârziat să „reloghezeze” după ieșire)
async function loadProfile(user) {
  const my = ++authSeq;
  if (!user) {
    S = { ...EMPTY };
    return;
  }
  const [prof, ob] = await Promise.all([
    run(sb.from('profiles').select('company_id, full_name, is_admin').eq('id', user.id).maybeSingle()),
    sb.rpc('my_onboarding').then((r) => r.data || null, () => null),
  ]);
  let company = null;
  if (prof?.company_id) company = await run(sb.from('companies_public').select('id, name, type, blocked').eq('id', prof.company_id).maybeSingle());
  if (my !== authSeq) return;
  const type = company?.type || null;
  const pref = localStorage.getItem(ROLE_KEY) === 'carrier' ? 'carrier' : 'shipper';
  const dual = type === 'both' || type === 'forwarder';   // casa de expediții: publică și licitează (comută rolul)
  const role = dual ? pref : type === 'carrier' ? 'carrier' : type === 'shipper' ? 'shipper' : null;
  const commercial = ob?.company?.commercial_status || (company ? 'none' : null);
  const caps = capabilities({ companyId: company?.id || null, type, isAdmin: !!prof?.is_admin, blocked: !!company?.blocked });
  S = { uid: user.id, email: user.email, role, companyId: company?.id || null, company, loggedIn: true, needsCompany: !company, live: true, canSwitch: dual,
    canBid: caps.canBid, canPublishLoad: caps.canPublishLoad, canPublishTruck: caps.canPublishTruck, typeLabel: companyTypeLabel(type, !!prof?.is_admin), companyTypeLabel: companyTypeLabel(type),
    isAdmin: !!prof?.is_admin, blocked: !!company?.blocked, commercial, canAct: commercial === 'approved' && !company?.blocked, onboarding: ob,
    claim: ob?.claim || null, hasPassword: ob?.profile?.has_password !== false };
}

export async function initSession() {
  const { data } = await sb.auth.getSession();
  await loadProfile(data.session?.user || null);
  const fromReset = /[?&]reset=1/.test(location.search);
  const fromVerify = /[?&]verify=1/.test(location.search);
  if (/[?&](code|reset|verify)=/.test(location.search)) history.replaceState(null, '', location.pathname + (fromReset ? '#/cont' : fromVerify ? '#/activare' : location.hash)); // după link magic / resetare (PKCE)
  if (fromReset && S.loggedIn) S = { ...S, recovery: true };
  // link de confirmare a emailului deschis: sesiunea are acum metoda „otp/magiclink” în JWT → serverul marchează emailul ca verificat
  if (fromVerify && S.loggedIn) { try { await markEmailVerified(); } catch { /* rămâne neconfirmat */ } }
  if (fromReset || fromVerify) setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 0); // replaceState nu declanșează hashchange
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
  const { error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password, options: { captchaToken: await captchaToken() } });
  if (error) fail(/Invalid login/i.test(error.message) ? 'Email sau parolă greșită.' : /Email not confirmed/i.test(error.message) ? 'Emailul nu a fost confirmat încă. Verifică-ți căsuța de email.' : errMsg(error));
  const { data } = await sb.auth.getUser();
  await loadProfile(data.user); invalidate(); emit();
  return getSession();
}
// autentificare cu Google: apare doar dacă furnizorul Google e activat în proiectul Supabase (setările publice ale Auth)
let googleOn;
export function googleLoginEnabled() {
  if (!configured) return Promise.resolve(false);
  googleOn ??= fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY } }).then((r) => (r.ok ? r.json() : {})).then((s) => !!s?.external?.google, () => false);
  return googleOn;
}
// redirectTo fără „#”: Supabase adaugă ?code=… la întoarcere, iar sesiunea se preia automat (PKCE, detectSessionInUrl)
export async function signInWithGoogle(redirectTo) {
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { prompt: 'select_account' } } });
  if (error) fail(errMsg(error));
}
export async function signUpPassword(email, password) {
  if (String(password).length < 8) fail('Parola trebuie să aibă cel puțin 8 caractere.');
  const { data, error } = await sb.auth.signUp({ email: String(email).trim(), password, options: { emailRedirectTo: SITE_URL, captchaToken: await captchaToken() } });
  if (error) {
    if (/not authorized|sending.*email|confirmation email/i.test(error.message)) fail('Contul nu a putut fi creat: serverul de email al platformei nu e încă configurat pentru adrese noi. Încearcă mai târziu.');
    if (/already registered/i.test(error.message)) fail('Există deja un cont cu acest email. Intră în cont.');
    fail(errMsg(error));
  }
  if (data.session) { await loadProfile(data.user); invalidate(); emit(); return { confirmed: true }; }
  return { confirmed: false };
}
export async function sendMagicLink(email) {
  const { error } = await sb.auth.signInWithOtp({ email: String(email).trim(), options: { emailRedirectTo: SITE_URL, shouldCreateUser: true, captchaToken: await captchaToken() } });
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
const LOAD_COLS = 'id, shipper_company_id, created_by, from_city, from_country, to_city, to_country, load_date, unload_date, load_window, unload_window, weight_t, volume_m3, pallets, vehicle_type, distance_km, budget_eur, bid_mode, bid_deadline, book_now_eur, payment_terms_days, notes, status, carrier_company_id, final_price_eur, source, source_url, source_group, source_author, source_text, source_posted_at, bid_count, best_bid_eur, is_demo, created_at, updated_at, auction_visibility, auto_award, min_decrement_eur, extensions, closed_at, load_type, ldm, vehicle_types, from_postal_code, to_postal_code';
// Citirile trec prin view-ul loads_public: identitatea expeditorului e mascată până la atribuire, reputația lui nu.
const LOAD_VIEW_COLS = LOAD_COLS + ', shipper_anonymous, shipper_reputation_shown, shipper_rating_avg, shipper_rating_band, shipper_completed_band, shipper_verified, shipper_rating_exact, shipper_rating_count, shipper_completed_count, shipper_awarded_count';
const COMPANY_COLS = 'id, name, official_name, type, city, country, vat_country, cui, cui_verified, vies_verified, transport_license, license_verified, cmr_insurance_eur, cmr_insurance_valid_until, cmr_verified, iban_verified, representative_verified, fleet_size, days_to_pay_avg, on_time_pct, credit_score, completed, member_since, is_demo, is_test, blocked, created_at, rating_avg, rating_count';

// vehicle_types (lista) cu revenire la vehicle_type (rânduri vechi); vehicleType = primul tip
const vehicleFromRow = (r) => {
  const types = Array.isArray(r.vehicle_types) && r.vehicle_types.length ? r.vehicle_types : (r.vehicle_type ? [r.vehicle_type] : []);
  return { vehicleTypes: types, vehicleType: types[0] || '' };
};
const vehicleToRow = (d) => { const t = vehicleTypesOf(d); return { vehicle_type: t[0] || null, vehicle_types: t }; };
const postalOrNull = (v) => normalizePostalCode(v) || null;

const rowToLoad = (r) => ({
  id: r.id, kind: 'load', shipperId: r.shipper_company_id, carrierId: r.carrier_company_id, ownerId: r.created_by,
  fromCity: r.from_city || '', fromCountry: r.from_country || '', toCity: r.to_city || '', toCountry: r.to_country || '',
  fromPostalCode: r.from_postal_code || '', toPostalCode: r.to_postal_code || '',
  loadDate: r.load_date || '', unloadDate: r.unload_date || '', loadWindow: r.load_window || '', unloadWindow: r.unload_window || '',
  weight: r.weight_t ?? '', volume: r.volume_m3 ?? '', pallets: r.pallets ?? '', ...vehicleFromRow(r),
  distanceKm: r.distance_km, price: r.budget_eur, bidMode: r.bid_mode, bidDeadline: r.bid_deadline, bookNowPrice: r.book_now_eur,
  paymentTerms: r.payment_terms_days ?? '', notes: r.notes || '', status: r.status, finalPrice: r.final_price_eur,
  source: r.source === 'facebook' ? 'facebook' : 'platforma', sourceUrl: safeSourceUrl(r.source_url), sourceGroup: r.source_group || '',
  sourceAuthor: r.source_author || '', sourceText: r.source_text || '', bidCount: r.bid_count || 0, bestBid: r.best_bid_eur,
  demo: r.is_demo, createdAt: Date.parse(r.created_at), contactName: '', phone: '', myBid: null,
  auctionVisibility: r.auction_visibility || 'public', autoAward: !!r.auto_award, minDecrement: Number(r.min_decrement_eur || 10),
  extensions: r.extensions || 0, closedAt: r.closed_at,
  loadType: r.load_type === 'grupaj' ? 'grupaj' : 'complet', ldm: r.ldm ?? '',
  shipperAnonymous: !!r.shipper_anonymous, shipperReputationShown: r.shipper_reputation_shown !== false, shipperRatingAvg: r.shipper_rating_avg == null ? null : Number(r.shipper_rating_avg),
  shipperRatingBand: r.shipper_rating_band || '0', shipperCompletedBand: r.shipper_completed_band || '0', shipperVerified: !!r.shipper_verified,
  shipperRatingExact: r.shipper_rating_exact == null ? null : Number(r.shipper_rating_exact), shipperRatingCount: r.shipper_rating_count ?? null,
  shipperCompletedCount: r.shipper_completed_count ?? null, shipperAwardedCount: r.shipper_awarded_count ?? null,
});
const rowToTruck = (r) => ({
  id: r.id, kind: 'truck', carrierId: r.carrier_company_id, ownerId: r.created_by, locCity: r.loc_city || '', locCountry: r.loc_country || '',
  destCity: r.dest_city || '', destCountry: r.dest_country || '', availDate: r.avail_date || '', ...vehicleFromRow(r),
  locPostalCode: r.loc_postal_code || '', destPostalCode: r.dest_postal_code || '',
  capacity: r.capacity_t ?? '', pallets: r.pallets ?? '', volume: r.volume_m3 ?? '', notes: r.notes || '', contactName: r.contact_name || '',
  phone: r.phone || '', source: r.source === 'facebook' ? 'facebook' : 'platforma', sourceUrl: safeSourceUrl(r.source_url), sourceGroup: r.source_group || '',
  sourceAuthor: r.source_author || '', sourceText: r.source_text || '', demo: r.is_demo, createdAt: Date.parse(r.created_at),
  freePallets: r.free_pallets ?? '', freeLdm: r.free_ldm ?? '',
});
const rowToCompany = (r) => ({
  id: r.id, name: r.name, type: r.type, city: r.city || '', cui: r.cui || '', cuiVerified: r.cui_verified, license: r.transport_license,
  licenseVerified: r.license_verified, cmrInsurance: r.cmr_insurance_eur ? { amount: Number(r.cmr_insurance_eur), validUntil: r.cmr_insurance_valid_until } : null,
  fleet: r.fleet_size, daysToPay: r.days_to_pay_avg, onTimePct: r.on_time_pct, creditScore: r.credit_score, completed: r.completed || 0,
  memberSince: r.member_since, ratingAvg: r.rating_avg == null ? null : Number(r.rating_avg), ratingCount: Number(r.rating_count || 0),
  demo: r.is_demo, isTest: !!r.is_test, me: r.id === S.companyId, phone: '', contactName: '',
  officialName: r.official_name || '', vatCountry: r.vat_country || 'RO', viesVerified: !!r.vies_verified, cmrVerified: !!r.cmr_verified,
  ibanVerified: !!r.iban_verified, representativeVerified: !!r.representative_verified, blocked: !!r.blocked, riskScore: r.risk_score,
});
const rowToBid = (r) => ({ id: r.id, loadId: r.load_id, carrierId: r.carrier_company_id, price: Number(r.price_eur), counterPrice: r.counter_price_eur == null ? null : Number(r.counter_price_eur), note: r.note || '', status: r.status, bookNow: r.is_book_now, createdAt: r.created_at });

const posOrNull = (v) => { const n = numOrNull(v); return n > 0 ? n : null; };
function loadToRow(d) {
  const row = {
    from_city: nn(d.fromCity), from_country: cc(d.fromCountry), to_city: nn(d.toCity), to_country: cc(d.toCountry),
    from_postal_code: postalOrNull(d.fromPostalCode), to_postal_code: postalOrNull(d.toPostalCode),
    load_date: nn(d.loadDate), unload_date: nn(d.unloadDate), load_window: nn(d.loadWindow), unload_window: nn(d.unloadWindow),
    weight_t: numOrNull(d.weight), volume_m3: numOrNull(d.volume), pallets: numOrNull(d.pallets), ...vehicleToRow(d),
    distance_km: numOrNull(d.distanceKm) ?? estimateKm(d.fromCity, d.toCity) ?? null, budget_eur: numOrNull(d.price),
    bid_mode: d.bidMode || 'contact', bid_deadline: String(d.bidMode || '').includes('licitatie') ? nn(d.bidDeadline) : null,
    book_now_eur: String(d.bidMode || '').includes('fix') ? numOrNull(d.bookNowPrice) : null,
    payment_terms_days: numOrNull(d.paymentTerms), notes: nn(d.notes), contact_name: nn(d.contactName), phone: nn(d.phone),
    load_type: d.loadType === 'grupaj' ? 'grupaj' : 'complet', ldm: posOrNull(d.ldm),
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
    loc_postal_code: postalOrNull(d.locPostalCode), dest_postal_code: postalOrNull(d.destPostalCode),
    ...vehicleToRow(d), capacity_t: numOrNull(d.capacity), pallets: numOrNull(d.pallets), volume_m3: numOrNull(d.volume),
    notes: nn(d.notes), contact_name: nn(d.contactName), phone: nn(d.phone),
    free_pallets: posOrNull(d.freePallets), free_ldm: posOrNull(d.freeLdm),
  };
}
const sourceCols = (d) => (d.source === 'facebook'
  ? { source: 'facebook', source_url: nn(safeSourceUrl(d.sourceUrl)), source_group: nn(d.sourceGroup), source_author: nn(d.sourceAuthor), source_text: nn(d.sourceText) }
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
// contactele camioanelor și ale postărilor din feed se văd doar după activarea comercială (DB: truck_contacts / load_contact)
const TRUCK_COLS = 'id, carrier_company_id, created_by, loc_city, loc_country, dest_city, dest_country, avail_date, vehicle_type, capacity_t, pallets, volume_m3, notes, source, source_url, source_group, source_author, source_text, source_posted_at, is_demo, created_at, free_pallets, free_ldm, vehicle_types, loc_postal_code, dest_postal_code';
const hideContact = (l) => (S.canAct || S.isAdmin ? l : { ...l, phone: '', contactName: '', contactHidden: true });
async function withTruckContacts(trucks) {
  if (!S.loggedIn || !trucks.length) return trucks.map((t) => ({ ...t, contactHidden: !S.canAct }));
  const rows = await run(sb.rpc('truck_contacts', { p_ids: trucks.map((t) => t.id) })).catch(() => []);
  const by = Object.fromEntries((rows || []).map((r) => [r.id, r]));
  return trucks.map((t) => (by[t.id] ? { ...t, phone: by[t.id].phone || '', contactName: by[t.id].contact_name || '' } : { ...t, contactHidden: true }));
}
const normUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.|m\.|mbasic\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

export async function listListings(kind) {
  const [loadRows, truckRows, feed, myBids] = await Promise.all([
    kind === 'truck' ? [] : run(sb.from('loads_public').select(LOAD_VIEW_COLS).order('created_at', { ascending: false }).limit(1000)),
    kind === 'load' ? [] : run(sb.from('trucks').select(TRUCK_COLS).order('created_at', { ascending: false }).limit(1000)),
    fetchFacebookFeed(),
    S.loggedIn && S.companyId ? run(sb.from('bids').select('*').eq('carrier_company_id', S.companyId).neq('status', 'retrasa')) : [],
  ]);
  const mine = Object.fromEntries(myBids.map((b) => [b.load_id, rowToBid(b)]));
  const db = [...loadRows.map(rowToLoad).map((l) => ({ ...l, myBid: mine[l.id] || null })), ...(await withTruckContacts(truckRows.map(rowToTruck)))];
  const dbUrls = new Set(db.filter((l) => l.sourceUrl).map((l) => normUrl(l.sourceUrl)));
  const remote = feed.filter((f) => !(f.sourceUrl && dbUrls.has(normUrl(f.sourceUrl)))).map(hideContact);
  const all = [...db, ...remote];
  return kind ? all.filter((l) => l.kind === kind) : all;
}

export async function getListing(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) { const f = (await fetchFacebookFeed()).find((l) => l.id === id); return f ? hideContact(f) : null; }
  const row = await run(sb.from('loads_public').select(LOAD_VIEW_COLS).eq('id', id).maybeSingle());
  if (!row) {
    const t = await run(sb.from('trucks').select(TRUCK_COLS).eq('id', id).maybeSingle());
    return t ? (await withTruckContacts([rowToTruck(t)]))[0] : null;
  }
  const l = rowToLoad(row);
  const [events, contact, mine] = await Promise.all([
    run(sb.from('load_status_events').select('status, at').eq('load_id', id).order('at')),
    S.loggedIn ? run(sb.rpc('load_contact', { p_load_id: id })) : [],
    S.loggedIn && S.companyId ? run(sb.from('bids').select('*').eq('load_id', id).eq('carrier_company_id', S.companyId).neq('status', 'retrasa').maybeSingle()) : null,
  ]);
  l.statusHistory = [{ status: 'activ', at: row.created_at }, ...events.map((e) => ({ status: e.status, at: e.at }))];
  if (contact?.[0]) { l.contactName = contact[0].contact_name || ''; l.phone = contact[0].phone || ''; } else if (!S.canAct) l.contactHidden = true;
  l.myBid = mine ? rowToBid(mine) : null;
  return l;
}
export const isDuplicateSource = (url, all) => !!url && all.some((l) => l.sourceUrl && normUrl(l.sourceUrl) === normUrl(url));

function requireCompany() {
  if (!S.loggedIn) fail('Intră în cont ca să publici sau să licitezi.');
  if (!S.companyId) fail('Înregistrează-ți firma mai întâi (pagina Cont).');
}
// publicare / licitare / rezervare / mesaje: doar după activarea comercială (verificat oricum și în baza de date)
export const ACTIVATION_MSG = 'Activează contul comercial ca să publici, să licitezi sau să contactezi alte firme. Durează câteva minute.';
function requireActive() {
  requireCompany();
  if (S.blocked) fail('Firma ta este blocată temporar de administrator.');
  if (!S.canAct) { try { window.dispatchEvent(new CustomEvent('bursa:activation-required', { detail: ACTIVATION_MSG })); } catch { /* */ } fail(ACTIVATION_MSG); }
}
// Supabase: insert into loads / trucks (RLS: doar în numele firmei proprii)
export async function createListing(data) {
  requireActive();
  if (data.kind === 'load') {
    const row = { ...loadToRow(data), ...sourceCols(data), shipper_company_id: S.companyId, created_by: S.uid };
    if (row.source === 'facebook') { row.bid_mode = 'contact'; row.bid_deadline = null; row.book_now_eur = null; }
    const { id } = await run(sb.from('loads').insert(row).select('id').single());
    return rowToLoad(await run(sb.from('loads_public').select(LOAD_VIEW_COLS).eq('id', id).single()));
  }
  const row = { ...truckToRow(data), ...sourceCols(data), carrier_company_id: S.companyId, created_by: S.uid };
  return { ...rowToTruck(await run(sb.from('trucks').insert(row).select(TRUCK_COLS).single())), phone: row.phone || '', contactName: row.contact_name || '' };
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
    const r = await run(sb.from('trucks').update(truckToRow(data)).eq('id', id).select(TRUCK_COLS));
    if (!r.length) fail('Anunțul nu poate fi modificat.');
    return { ...rowToTruck(r[0]), phone: data.phone || '', contactName: data.contactName || '' };
  }
  const row = { ...loadToRow(data), updated_at: new Date().toISOString() };
  const r = await run(sb.from('loads').update(row).eq('id', id).select('id'));
  if (!r.length) {
    const t = await run(sb.from('trucks').update(truckToRow(data)).eq('id', id).select(TRUCK_COLS));
    if (t.length) return { ...rowToTruck(t[0]), phone: data.phone || '', contactName: data.contactName || '' };
    fail('Anunțul nu mai poate fi modificat (are deja oferte sau a fost atribuit).');
  }
  return rowToLoad(await run(sb.from('loads_public').select(LOAD_VIEW_COLS).eq('id', id).single()));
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
// licitare / rezervare: transportatori, case de expediții și administratori (serverul verifică și că nu e propria încărcare)
function requireBidder() {
  requireCompany();
  if (!S.canBid) fail('Doar transportatorii, casele de expediții și administratorii pot licita sau rezerva. Poți publica însă atât încărcări, cât și camioane libere.');
}
export async function placeBid(loadId, { price, note }) { requireActive();
  requireBidder();
  const p = Math.round(Number(price));
  if (!(p >= 10) || p > 1000000) fail('Introdu un preț valid în EUR.');
  await run(sb.rpc('place_bid', { p_load_id: loadId, p_price: p, p_note: nn(String(note || '').slice(0, 500)) }));
}
export async function withdrawBid(bidId) { requireCompany(); await run(sb.rpc('withdraw_bid', { p_bid_id: bidId })); }
export async function counterBid(bidId, price) {
  requireCompany();
  const p = Math.round(Number(price));
  if (!(p >= 10)) fail('Introdu un preț valid.');
  await run(sb.rpc('counter_bid', { p_bid_id: bidId, p_price: p }));
}
export async function declineBid(bidId) { requireCompany(); await run(sb.rpc('decline_bid', { p_bid_id: bidId })); }
export async function acceptBid(bidId) { requireCompany(); await run(sb.rpc('accept_bid', { p_bid_id: bidId })); invalidate(); }
export async function acceptCounter(bidId) { requireCompany(); await run(sb.rpc('accept_counter', { p_bid_id: bidId })); invalidate(); }
export async function bookNow(loadId) { requireActive(); requireBidder(); await run(sb.rpc('book_now', { p_load_id: loadId })); invalidate(); }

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
  const rows = await run(sb.from('load_messages').select('id, load_id, company_id, from_shipper, body, created_at').eq('load_id', loadId).order('created_at'));
  return rows.map((m) => ({ id: m.id, loadId: m.load_id, companyId: m.company_id, fromShipper: !!m.from_shipper, text: m.body, createdAt: m.created_at }));
}
export async function sendMessage(loadId, text) { requireActive();
  requireCompany();
  const t = String(text || '').trim();
  if (!t) fail('Scrie un mesaj.');
  await run(sb.from('messages').insert({ load_id: loadId, company_id: S.companyId, author_id: S.uid, body: t.slice(0, 1000) }));
}

// conversațiile utilizatorului: mesaje pe încărcările lui sau unde firma lui a scris (RLS: doar autentificați)
export async function listRecentMessages(limit = 300) {
  if (!S.loggedIn) return [];
  const rows = await run(sb.from('load_messages').select('id, load_id, company_id, from_shipper, body, created_at').order('created_at', { ascending: false }).limit(limit));
  return rows.map((m) => ({ id: m.id, loadId: m.load_id, companyId: m.company_id, fromShipper: !!m.from_shipper, text: m.body, createdAt: m.created_at }));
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
export async function startConversation(loadId, counterpartId, text) { requireActive();
  requireCompany();
  return run(sb.rpc('start_conversation', { p_load_id: loadId, p_counterpart: counterpartId, p_body: nn(String(text || '').trim()) }));
}
export async function sendDirectMessage(conversationId, text) { requireActive();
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
// canal PRIVAT: serverul (RLS pe realtime.messages) permite abonarea doar utilizatorilor firmei respective
export function subscribeCompany(companyId, fn, st) {
  let off = () => {};
  let stopped = false;
  sb.auth.getSession().then(({ data }) => {
    if (stopped) return;
    if (data?.session?.access_token) sb.realtime.setAuth(data.session.access_token);
    off = subscribe('company:' + companyId, fn, st, { private: true });
  }).catch(() => {});
  return () => { stopped = true; off(); };
}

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
    const { error } = await sb.auth.signInWithPassword({ email: S.email, password: currentPassword, options: { captchaToken: await captchaToken() } });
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
  const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: SITE_URL + '?reset=1', captchaToken: await captchaToken() });
  if (error) fail(/rate limit|security purposes/i.test(error.message) ? 'Prea multe cereri de resetare. Încearcă din nou peste o oră.' : /not authorized|sending.*email/i.test(error.message) ? 'Serverul de email al platformei nu poate trimite încă la această adresă. Contactează administratorul.' : errMsg(error));
}

// ---------------- tarife pe rută ----------------
let HISTORY = null;
export async function laneInsights(q) {
  HISTORY ||= buildHistory();
  const rows = await run(sb.from('loads').select('from_city, from_country, to_city, to_country, vehicle_type, distance_km, final_price_eur, updated_at, load_type')
    .in('status', ['atribuit', 'in_tranzit', 'livrat']).gt('final_price_eur', 0).gt('distance_km', 0).limit(2000)).catch(() => []);
  // doar curse complete: €/km la grupaj nu se compară cu camionul întreg
  const real = rows.filter((r) => r.load_type !== 'grupaj').map((r) => ({ fromCity: r.from_city, fromCountry: r.from_country, toCity: r.to_city, toCountry: r.to_country, vehicleType: r.vehicle_type, distanceKm: r.distance_km, price: Number(r.final_price_eur), date: String(r.updated_at).slice(0, 10) }));
  return computeLaneInsights([...HISTORY, ...real], q);
}


// ---------------- licitare automată (proxy) + istoric imuabil ----------------
export async function setProxyBid(loadId, minPrice) { requireActive();
  requireBidder();
  const p = Math.round(Number(minPrice));
  if (!(p >= 10) || p > 1000000) fail('Introdu un preț minim valid în EUR.');
  await run(sb.rpc('set_proxy_bid', { p_load_id: loadId, p_min_price: p }));
}
export async function cancelProxyBid(loadId) { requireBidder(); await run(sb.rpc('cancel_proxy_bid', { p_load_id: loadId })); }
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
export function subscribe(topic, onChange, onStatus, opts = {}) {
  const ch = sb.channel(topic, opts.private ? { config: { private: true } } : undefined).on('broadcast', { event: 'change' }, (m) => onChange(m.payload || {}))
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
export const VERIFICATION_LABEL = { cui_anaf: 'CUI activ (ANAF)', vies: 'Cod TVA intracomunitar (VIES)', arr_license: 'Licență transport (ARR / comunitară)', cmr_insurance: 'Asigurare CMR', iban_holder: 'Titular cont IBAN', representative_id: 'Identitate reprezentant legal', representation_right: 'Drept de reprezentare' };
export const VERIFICATION_STATUS = { pending: 'În așteptare', verified: 'Verificat', failed: 'Eșuat', manual_review: 'În revizuire', rejected: 'Respins', unavailable: 'Sursă indisponibilă', expired: 'Expirat', superseded: 'Înlocuit' };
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

// =====================================================================================================
// Înregistrare în 3 etape: (1) cont rapid  (2) activare comercială  (3) activare financiară
// Toate deciziile (pași obligatorii, aprobare, blocarea acțiunilor, IBAN, plăți) se iau pe server (RPC + RLS).
// =====================================================================================================
const LEGAL_KEYS = ['official_name', 'address', 'reg_com', 'caen', 'legal_form', 'organization', 'registration', 'city', 'county', 'vat_payer', 'inactive', 'struck_off', 'source', 'checked_at'];
export const COMPANY_TYPES = [
  ['carrier', 'Transportator', 'Licitez și rezerv curse; public camioane libere și încărcări.'],
  ['shipper', 'Expeditor', 'Public încărcări și camioane libere; aleg transportatorul din oferte.'],
  ['forwarder', 'Casă de expediții', 'Intermediez: public încărcări și camioane libere și licitez pentru clienții mei.'],
];
export const EU_COUNTRIES = [['RO', 'România'], ['MD', 'Republica Moldova'], ['BG', 'Bulgaria'], ['HU', 'Ungaria'], ['DE', 'Germania'], ['AT', 'Austria'], ['IT', 'Italia'], ['FR', 'Franța'], ['ES', 'Spania'], ['NL', 'Țările de Jos'], ['BE', 'Belgia'], ['PL', 'Polonia'], ['CZ', 'Cehia'], ['SK', 'Slovacia'], ['SI', 'Slovenia'], ['HR', 'Croația'], ['GR', 'Grecia'], ['PT', 'Portugalia'], ['LT', 'Lituania'], ['LV', 'Letonia'], ['EE', 'Estonia'], ['DK', 'Danemarca'], ['SE', 'Suedia'], ['FI', 'Finlanda'], ['IE', 'Irlanda'], ['LU', 'Luxemburg'], ['CY', 'Cipru'], ['MT', 'Malta']];
export const TERMS_VERSION = '2026-12-05';

export { roCuiValid, ibanValid, formatIban } from './ids';
import { roCuiValid, ibanValid } from './ids';
import { vehicleTypesOf, normalizePostalCode } from './constants';
import { contactScope, readLastContact, pickContactDefaults } from './contact-prefill';

// amprentă ușoară a dispozitivului (hash SHA-256 local; nu se trimite nimic din care să se refacă datele)
export async function deviceFingerprint() {
  try {
    const n = navigator, sc = window.screen || {};
    const raw = [n.userAgent, n.language, (n.languages || []).join(','), Intl.DateTimeFormat().resolvedOptions().timeZone, sc.width + 'x' + sc.height + 'x' + sc.colorDepth, n.hardwareConcurrency, n.platform, n.maxTouchPoints].join('|');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

// căutare CUI/TVA (Edge Function publică: ANAF pentru RO, VIES pentru UE). Nu salvează nimic; doar precompletare.
export async function lookupCompany(country, cui) {
  const { data, error } = await sb.functions.invoke('company-lookup', { body: { country, cui } });
  if (error) {
    let j = null; try { j = await error.context?.json?.(); } catch { /* */ }
    return j || { ok: false, status: 'unavailable', reason: 'Căutarea nu a funcționat acum. Completează manual – verificăm după înregistrare.' };
  }
  return data;
}

const randomPassword = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return 'Bt!' + Array.from(a, (b) => b.toString(36)).join('') + 'aA9'; };

// Etapa 1: cont + firmă dintr-un singur ecran. Parola e generată aleator (utilizatorul intră cu link pe email / passkey
// sau își setează o parolă din Cont). Verificarea oficială (ANAF/VIES) pornește automat după creare.
export async function quickSignup(f) {
  const email = String(f.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('Adresa de email nu pare corectă.');
  if (!COMPANY_TYPES.some(([k]) => k === f.type)) fail('Alege tipul firmei.');
  if (!f.terms) fail('Trebuie să accepți termenii și politica de confidențialitate.');
  if (f.country === 'RO' && !roCuiValid(f.cui)) fail('CUI-ul nu este valid. Verifică cifrele.');
  if (!String(f.name || '').trim()) fail('Completează denumirea firmei.');
  if (!String(f.first || '').trim() || !String(f.last || '').trim()) fail('Completează prenumele și numele.');
  if (String(f.phone || '').replace(/\D/g, '').length < 9) fail('Numărul de telefon nu pare complet.');
  if (!S.loggedIn) {
    const { data, error } = await sb.auth.signUp({ email, password: randomPassword(), options: { emailRedirectTo: SITE_URL + '?verify=1', data: { full_name: `${f.first} ${f.last}`.trim() }, captchaToken: await captchaToken() } });
    if (error) {
      if (/already registered|already exists/i.test(error.message)) fail('Există deja un cont cu acest email. Intră în cont cu link pe email.');
      if (/rate limit/i.test(error.message)) fail('Prea multe înregistrări de pe această rețea. Încearcă peste câteva minute.');
      fail(errMsg(error));
    }
    if (!data.session) fail('Contul a fost creat. Confirmă emailul din mesajul primit, apoi intră în cont ca să adaugi firma.');
    await run(sb.rpc('set_has_password', { p_value: false }));
  }
  const legal = {};
  for (const k of LEGAL_KEYS) if (f.legal?.[k] != null && f.legal[k] !== '') legal[k] = typeof f.legal[k] === 'boolean' ? f.legal[k] : String(f.legal[k]).slice(0, 300);
  const res = await run(sb.rpc('register_company_quick', {
    p_type: f.type, p_country: f.country, p_cui: String(f.cui || '').trim(), p_name: String(f.name).trim(), p_first: String(f.first).trim(), p_last: String(f.last).trim(),
    p_phone: String(f.phone).trim(), p_terms_version: TERMS_VERSION, p_legal: legal, p_fingerprint: await deviceFingerprint(), p_user_agent: navigator.userAgent.slice(0, 300),
  }));
  const { data: u } = await sb.auth.getUser();
  await loadProfile(u.user); invalidate(); emit();
  if (res?.status === 'created') {
    // verificarea oficială se face pe server (Edge Function) și se salvează doar dacă sursa confirmă
    verifyCompany(f.country === 'RO' ? 'cui_anaf' : 'vies').then(() => refreshOnboarding()).catch(() => {});
  }
  return res;
}

export async function refreshOnboarding() {
  if (!S.loggedIn) return null;
  const { data: u } = await sb.auth.getUser();
  await loadProfile(u.user); emit();
  return S.onboarding;
}
export async function myOnboarding() { return run(sb.rpc('my_onboarding')); }
export async function saveDraft(step, data) { if (!S.loggedIn) return null; return run(sb.rpc('save_onboarding_draft', { p_step: step, p_data: data || {} })); }
export async function requestActivation() { const r = await run(sb.rpc('request_commercial_activation')); await refreshOnboarding(); return r; }

// email: link pe email (sau cod, dacă șablonul Supabase conține {{ .Token }}) – sesiunea nouă are metoda „otp” în JWT
export async function sendEmailVerification() {
  if (!S.loggedIn) fail('Intră în cont mai întâi.');
  const { error } = await sb.auth.signInWithOtp({ email: S.email, options: { emailRedirectTo: SITE_URL + '?verify=1', shouldCreateUser: false, captchaToken: await captchaToken() } });
  if (error) fail(/rate limit|security purposes/i.test(error.message) ? 'Am trimis deja un email recent. Serverul de email al platformei are o limită pe oră; încearcă puțin mai târziu.' : errMsg(error));
}
export async function verifyEmailCode(code) {
  const { error } = await sb.auth.verifyOtp({ email: S.email, token: String(code || '').trim(), type: 'email' });
  if (error) fail(/expired|invalid/i.test(error.message) ? 'Codul este greșit sau a expirat.' : errMsg(error));
  return markEmailVerified();
}
export async function markEmailVerified() {
  const ok = await run(sb.rpc('mark_email_verified'));
  await refreshOnboarding();
  return !!ok;
}

// telefon: cod SMS prin Supabase Auth → funcționează doar după configurarea unui furnizor SMS (Twilio/Vonage/MessageBird)
let authSettings = null;
export async function authCapabilities() {
  if (!authSettings) {
    authSettings = fetch(URL_ + '/auth/v1/settings', { headers: { apikey: KEY } }).then((r) => r.json()).catch(() => ({}));
  }
  const s = await authSettings;
  return { phone: !!s?.external?.phone, passkeys: !!s?.passkeys_enabled, autoconfirm: !!s?.mailer_autoconfirm };
}
export async function sendPhoneCode(phone) {
  const caps = await authCapabilities();
  if (!caps.phone || !S.onboarding?.sms_enabled) fail('Verificarea prin SMS nu este încă configurată pe platformă (neconfigurat).');
  const p = '+' + String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  const { error } = await sb.auth.updateUser({ phone: p });
  if (error) fail(/sms|provider|twilio|vonage|messagebird/i.test(error.message) ? 'Furnizorul SMS nu este configurat (neconfigurat).' : errMsg(error));
}
export async function verifyPhoneCode(phone, code) {
  const p = '+' + String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  const { error } = await sb.auth.verifyOtp({ phone: p, token: String(code || '').trim(), type: 'phone_change' });
  if (error) fail('Codul SMS este greșit sau a expirat.');
  const ok = await run(sb.rpc('mark_phone_verified'));
  await refreshOnboarding();
  return ok;
}

// step-up: reautentificare recentă pentru IBAN / datele firmei
export async function reauthWithPassword(password) {
  const { error } = await sb.auth.signInWithPassword({ email: S.email, password, options: { captchaToken: await captchaToken() } });
  if (error) fail(/Invalid login/i.test(error.message) ? 'Parola nu este corectă.' : errMsg(error));
}
export async function sendReauthLink() {
  const { error } = await sb.auth.signInWithOtp({ email: S.email, options: { emailRedirectTo: SITE_URL + '?verify=1', shouldCreateUser: false, captchaToken: await captchaToken() } });
  if (error) fail(/rate limit|security purposes/i.test(error.message) ? 'Am trimis deja un email recent; încearcă puțin mai târziu.' : errMsg(error));
}
export async function setPasswordFirstTime(pw) {
  if (String(pw).length < 10) fail('Parola trebuie să aibă cel puțin 10 caractere.');
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) fail(/reauthenticat|recent/i.test(error.message) ? 'Pentru siguranță, intră din nou cu linkul pe email, apoi setează parola.' : /weak|pwned|leaked/i.test(error.message) ? 'Parola este prea slabă sau compromisă. Alege alta.' : errMsg(error));
  await run(sb.rpc('set_has_password', { p_value: true }));
  await refreshOnboarding();
}

// passkeys (WebAuthn) prin Supabase Auth – disponibile doar după activarea din panoul Supabase
export async function registerPasskey() {
  const caps = await authCapabilities();
  if (!caps.passkeys) fail('Passkey-urile nu sunt încă activate pe platformă (neconfigurat).');
  const { error } = await sb.auth.registerPasskey();
  if (error) fail(errMsg(error));
}
export async function signInWithPasskey() {
  const caps = await authCapabilities();
  if (!caps.passkeys) fail('Autentificarea cu passkey nu este încă activată pe platformă.');
  const { error } = await sb.auth.signInWithPasskey();
  if (error) fail(errMsg(error));
  const { data } = await sb.auth.getUser();
  await loadProfile(data.user); invalidate(); emit();
}

// Etapa 2: documente pentru pași (încărcare + coadă admin); câmpurile OCR sunt doar precompletări confirmate de utilizator
export const STEP_LABEL = {
  terms: 'Termeni acceptați', email: 'Email confirmat', phone: 'Telefon confirmat prin SMS', registry: 'Firmă activă în registrul oficial',
  representative: 'Identitatea reprezentantului', representation: 'Dreptul de reprezentare', licence: 'Licență de transport / expediție', cmr: 'Asigurare CMR',
};
export const STEP_STATUS = { verified: 'Verificat', in_review: 'În verificare', rejected: 'Respins', expired: 'Expirat', unavailable: 'Sursă indisponibilă', missing: 'De completat', neconfigurat: 'Neconfigurat' };
export const STEP_KIND = { representative: 'representative_id', representation: 'representation_right', licence: 'arr_license', cmr: 'cmr_insurance' };
export async function submitStepDocument(step, fields, file) {
  const kind = STEP_KIND[step];
  if (!kind) fail('Pas necunoscut.');
  const v = await requestVerification(kind, fields, file);
  await refreshOnboarding();
  return v;
}

// Etapa 3: IBAN (validare locală + pe server; titularul rămâne „neverificat” fără serviciu autorizat)
export async function setIban(iban, holder) {
  if (!ibanValid(iban)) fail('IBAN invalid: verifică țara, lungimea și cifrele de control.');
  const r = await run(sb.rpc('set_company_iban', { p_iban: String(iban).replace(/\s/g, '').toUpperCase(), p_holder: String(holder || '').trim() }));
  await refreshOnboarding();
  return r;
}

// notificări în aplicație
export async function listNotifications() {
  if (!S.loggedIn) return [];
  return run(sb.from('notifications').select('id, kind, title, body, link, read_at, created_at').order('created_at', { ascending: false }).limit(50));
}
export async function markNotificationsRead() { if (S.loggedIn) await run(sb.rpc('mark_notifications_read')); }
export async function markNotificationRead(id) {
  if (S.loggedIn && id != null) await run(sb.rpc('mark_notification_read', { p_id: id }));
}
export async function setEmailNotifications(enabled) {
  if (!S.loggedIn) return false;
  const v = await run(sb.rpc('set_email_notifications', { p_enabled: !!enabled }));
  await refreshOnboarding();
  return v;
}
export function subscribeNotifications(onChange) {
  if (!S.loggedIn || !S.uid) return () => {};
  const ch = sb.channel('notifications:' + S.uid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${S.uid}` }, () => onChange && onChange())
    .subscribe();
  return () => { try { sb.removeChannel(ch); } catch { /* ignore */ } };
}

// GDPR
export async function exportMyData() { return run(sb.rpc('my_data_export')); }
export async function requestGdpr(kind, note) { return run(sb.rpc('request_gdpr', { p_kind: kind, p_note: nn(note) })); }

// administrare: cozi de aprobare / revendicări / semnale / cereri GDPR
export async function adminOnboardingQueue() { requireAdmin(); return run(sb.rpc('admin_onboarding_queue')); }
export async function adminSetCommercial(companyId, status, note) { requireAdmin(); await run(sb.rpc('admin_set_commercial_status', { p_company: companyId, p_status: status, p_note: nn(note) })); }
export async function adminResolveClaim(id, approve, note) { requireAdmin(); await run(sb.rpc('admin_resolve_claim', { p_claim: id, p_approve: !!approve, p_note: nn(note) })); }
// ștergerea definitivă a contului (cerere GDPR de ștergere): întâi documentele de verificare din stocare,
// apoi serverul șterge contul și anonimizează ce trebuie păstrat legal. Dacă fișierele nu se pot șterge, nu ștergem contul.
export async function adminEraseAccount(requestId) {
  requireAdmin();
  const paths = ((await run(sb.rpc('admin_gdpr_doc_paths', { p_request: requestId }))) || []).filter(Boolean);
  if (paths.length) {
    const { error } = await sb.storage.from('company-docs').remove(paths);
    if (error) throw new Error(`Documentele de verificare nu s-au putut șterge din stocare (${error.message}). Contul NU a fost șters.`);
  }
  return run(sb.rpc('admin_erase_account', { p_request: requestId }));
}
export async function adminResolveGdpr(id, status, note) { requireAdmin(); await run(sb.rpc('admin_resolve_gdpr', { p_id: id, p_status: status, p_note: nn(note) })); }
export async function adminResolveSignal(id, status, note) { requireAdmin(); await run(sb.rpc('admin_resolve_signal', { p_id: id, p_status: status, p_note: nn(note) })); }

// ---------------- favorite pe server (sincronizate între dispozitive) ----------------
export async function listFavorites() {
  if (!S.loggedIn) return null;
  const rows = await run(sb.from('favorites').select('item_id').limit(500));
  return rows.map((r) => r.item_id);
}
export async function setFavorite(itemId, on) {
  if (!S.loggedIn || !/^[A-Za-z0-9:_-]{1,80}$/.test(String(itemId))) return;
  if (on) await run(sb.from('favorites').upsert({ item_id: String(itemId) }, { onConflict: 'user_id,item_id', ignoreDuplicates: true }));
  else await run(sb.from('favorites').delete().eq('item_id', String(itemId)));
}

// ---------------- jurnal de erori (fără servicii externe; plafonat pe server) ----------------
let errCount = 0;
export function logClientError(message, stack, extra = {}) {
  if (errCount++ > 10 || !message) return;
  sb.rpc('log_client_error', {
    p_message: String(message).slice(0, 500), p_stack: stack ? String(stack).slice(0, 4000) : null,
    p_url: location.origin + location.pathname + location.hash.split('?')[0], p_ua: navigator.userAgent.slice(0, 300),
    p_release: extra.release || import.meta.env.VITE_RELEASE || null,
  }).then(() => {}, () => {});
}
export async function adminCompanyRisk() { return (await run(sb.rpc('admin_company_risk'))) || {}; }
// trafic fără cookies (contor anonim agregat pe zi); scrierea e permisă oricui, citirea doar adminilor
export async function recordSiteVisit({ path, utmSource, utmCampaign, referrerHost }) {
  if (!configured) return;
  const { error } = await sb.rpc('record_site_visit', { p_path: path, p_utm_source: utmSource || null, p_utm_campaign: utmCampaign || null, p_referrer_host: referrerHost || null });
  if (error) throw error;
}
export async function adminSiteTraffic(days = 30) { requireAdmin(); return (await run(sb.rpc('admin_site_traffic', { p_days: days }))) || []; }
export async function adminClientErrors(limit = 100) { return run(sb.rpc('admin_client_errors', { p_limit: limit })); }

// ---------------- precompletare contact la publicare ----------------
/**
 * Datele de contact implicite ale utilizatorului conectat, pentru formularele de publicare:
 * profilul firmei (my_deal_contacts întoarce și contactul propriei firme), numele din profilul utilizatorului,
 * ultimele date salvate local și, dacă tot lipsește ceva, contactul din ultimul anunț publicat de firmă.
 */
export async function getContactDefaults() {
  const session = getSession();
  if (!session.loggedIn || !session.companyId) return { contactName: '', phone: '', sources: {} };
  const scope = contactScope(session);
  const profile = { contactName: '', phone: '' };
  try {
    const rows = await run(sb.rpc('my_deal_contacts'));
    const own = (rows || []).find((r) => r.company_id === session.companyId && r.load_id == null) || (rows || []).find((r) => r.company_id === session.companyId);
    if (own) { profile.contactName = own.contact_name || ''; profile.phone = own.phone || ''; }
  } catch { /* fără profil: trecem la sursele următoare */ }
  if (!profile.contactName && session.uid) {
    try {
      const p = await run(sb.from('profiles').select('first_name, last_name, full_name').eq('id', session.uid).maybeSingle());
      const full = [p?.first_name, p?.last_name].map((x) => String(x || '').trim()).filter(Boolean).join(' ') || String(p?.full_name || '').trim();
      if (full && !full.includes('@')) profile.contactName = full;   // full_name poate fi adresa de email
    } catch { /* ignorat */ }
  }
  const last = readLastContact(scope);
  let previous = {};
  const merged = pickContactDefaults({ profile, last });
  if (!merged.contactName || !merged.phone) {
    previous = await lastPublishedContact(session).catch(() => ({}));
  }
  return pickContactDefaults({ profile, last, previous });
}

async function lastPublishedContact(session) {
  const [loads, trucks] = await Promise.all([
    run(sb.from('loads_public').select('id, created_at').eq('shipper_company_id', session.companyId).order('created_at', { ascending: false }).limit(3)).catch(() => []),
    run(sb.from('trucks').select('id, created_at').eq('carrier_company_id', session.companyId).order('created_at', { ascending: false }).limit(3)).catch(() => []),
  ]);
  const cand = [...(loads || []).map((r) => ({ ...r, kind: 'load' })), ...(trucks || []).map((r) => ({ ...r, kind: 'truck' }))]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const out = { contactName: '', phone: '' };
  for (const c of cand) {
    let row = null;
    if (c.kind === 'load') row = (await run(sb.rpc('load_contact', { p_load_id: c.id })).catch(() => []))?.[0];
    else row = (await run(sb.rpc('truck_contacts', { p_ids: [c.id] })).catch(() => []))?.[0];
    if (!out.contactName && row?.contact_name) out.contactName = row.contact_name;
    if (!out.phone && row?.phone) out.phone = row.phone;
    if (out.contactName && out.phone) break;
  }
  return out;
}

/** La editare: contactul salvat al anunțului (listele nu îl includ pentru încărcări). */
export async function getListingContact(l) {
  if (!l?.id || !S.loggedIn) return null;
  try {
    if (l.kind === 'truck') { const r = (await run(sb.rpc('truck_contacts', { p_ids: [l.id] })))?.[0]; return r ? { contactName: r.contact_name || '', phone: r.phone || '' } : null; }
    const r = (await run(sb.rpc('load_contact', { p_load_id: l.id })))?.[0];
    return r ? { contactName: r.contact_name || '', phone: r.phone || '' } : null;
  } catch { return null; }
}

// =====================================================================================================
// Centrul de incidente (plată / transport). Toate deciziile și verificările se fac pe server (RPC + RLS);
// documentele stau în bucket-ul privat „incident-docs”, la <incident>/<firmă>/<fișier>.
// =====================================================================================================
const INC_COLS = 'id, ref, load_id, booking_id, reporter_company_id, respondent_company_id, reporter_cui, respondent_cui, kind, category, description, invoice_number, invoice_date, due_date, amount_eur, amount_paid_eur, status, submitted_at, response_hours, response_due_at, responded_at, response_kind, decision, decision_note, decided_at, confirmed_at, appeal_until, appealed_at, appealed_by_company, appeal_reason, resolved_at, resolution, created_at, updated_at';
const rowToIncident = (r) => ({
  id: r.id, ref: r.ref, loadId: r.load_id, bookingId: r.booking_id, reporterId: r.reporter_company_id, respondentId: r.respondent_company_id,
  reporterCui: r.reporter_cui, respondentCui: r.respondent_cui, kind: r.kind, category: r.category, description: r.description,
  invoiceNumber: r.invoice_number, invoiceDate: r.invoice_date, dueDate: r.due_date,
  amount: r.amount_eur == null ? null : Number(r.amount_eur), amountPaid: Number(r.amount_paid_eur || 0),
  status: r.status, submittedAt: r.submitted_at, responseHours: r.response_hours, responseDueAt: r.response_due_at, respondedAt: r.responded_at,
  responseKind: r.response_kind, decision: r.decision, decisionNote: r.decision_note, decidedAt: r.decided_at, confirmedAt: r.confirmed_at,
  appealUntil: r.appeal_until, appealedAt: r.appealed_at, appealReason: r.appeal_reason, resolvedAt: r.resolved_at, resolution: r.resolution,
  createdAt: r.created_at, updatedAt: r.updated_at,
});
const rowToSanction = (s) => ({ id: s.id, companyId: s.company_id, incidentId: s.incident_id, level: s.level, status: s.status, reason: s.reason,
  proposedBy: s.proposed_by, createdAt: s.created_at, decidedAt: s.decided_at, liftedAt: s.lifted_at, liftReason: s.lift_reason });

export async function listIncidents() {
  if (!S.uid) return [];
  const rows = await run(sb.from('incidents').select(INC_COLS).order('created_at', { ascending: false }).limit(1000));
  return rows.map(rowToIncident);
}
export async function getIncident(id) {
  if (!UUID.test(String(id || ''))) return null;
  const [inc] = await run(sb.from('incidents').select(INC_COLS).eq('id', id));
  if (!inc) return null;
  const [docs, msgs, events] = await Promise.all([
    run(sb.from('incident_documents').select('id, incident_id, company_id, kind, storage_path, file_name, mime, size_bytes, sha256, created_at').eq('incident_id', id).order('created_at')),
    run(sb.from('incident_messages').select('id, incident_id, author_company_id, from_admin, audience, body, created_at').eq('incident_id', id).order('created_at')),
    run(sb.from('incident_events').select('id, incident_id, at, actor_role, event, from_status, to_status, details, visible_to_parties').eq('incident_id', id).order('at')),
  ]);
  return {
    incident: rowToIncident(inc),
    documents: docs.map((d) => ({ id: d.id, companyId: d.company_id, kind: d.kind, path: d.storage_path, name: d.file_name, mime: d.mime, size: d.size_bytes, sha256: d.sha256, createdAt: d.created_at })),
    messages: msgs.map((m) => ({ id: m.id, companyId: m.author_company_id, fromAdmin: m.from_admin, audience: m.audience, body: m.body, createdAt: m.created_at })),
    events: events.map((e) => ({ id: e.id, at: e.at, role: e.actor_role, event: e.event, fromStatus: e.from_status, toStatus: e.to_status, details: e.details || {}, internal: !e.visible_to_parties })),
  };
}
export async function incidentReportableLoads() {
  requireCompany();
  const rows = await run(sb.rpc('incident_reportable_loads'));
  return (rows || []).map((r) => ({ loadId: r.load_id, route: `${r.from_city || 'nespecificat'} (${r.from_country || '–'}) → ${r.to_city || 'nespecificat'} (${r.to_country || '–'})`,
    loadDate: r.load_date, status: r.status, price: r.price_eur == null ? null : Number(r.price_eur), paymentTermsDays: r.payment_terms_days,
    bookedAt: r.booked_at, deliveredAt: r.delivered_at, myRole: r.my_role, counterpartyId: r.counterparty_id, counterpartyName: r.counterparty_name, counterpartyCui: r.counterparty_cui }));
}
export async function reportIncident(d) {
  requireCompany();
  const r = await run(sb.rpc('report_incident', {
    p_load_id: d.loadId, p_kind: d.kind, p_description: String(d.description || '').trim(), p_invoice_number: nn(d.invoiceNumber),
    p_invoice_date: nn(d.invoiceDate), p_due_date: nn(d.dueDate), p_amount_eur: numOrNull(d.amount), p_amount_paid_eur: numOrNull(d.amountPaid) || 0,
  }));
  return rowToIncident(r);
}
async function sha256Hex(file) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}
export async function uploadIncidentDocument(incidentId, kind, file, asParty = true) {
  if (!S.uid) fail('Trebuie să fii autentificat.');
  if (!file) fail('Alege fișierul.');
  if (file.size > 10 * 1024 * 1024) fail('Fișierul depășește 10 MB.');
  if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(file.type)) fail('Sunt acceptate doar PDF, JPG, PNG sau WebP.');
  // părțile încarcă în folderul firmei; administratorul (când nu e parte) în „admin”
  const folder = asParty ? S.companyId : 'admin';
  if (!folder || (!asParty && !S.isAdmin)) fail('Nu poți atașa documente la acest incident.');
  const safe = String(file.name || 'document').replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${incidentId}/${folder}/${Date.now()}-${safe}`;
  const hash = await sha256Hex(file);
  const up = await sb.storage.from('incident-docs').upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) fail('Documentul nu a putut fi încărcat: ' + up.error.message);
  await run(sb.rpc('add_incident_document', { p_incident: incidentId, p_kind: kind, p_path: path, p_name: safe, p_mime: file.type, p_size: file.size, p_sha256: hash }));
}
export async function incidentDocumentUrl(path) {
  const { data, error } = await sb.storage.from('incident-docs').createSignedUrl(path, 300);
  if (error) fail(error.message);
  return data.signedUrl;
}
export async function incidentDocumentBytes(path) {
  const { data, error } = await sb.storage.from('incident-docs').download(path);
  if (error) fail('Documentul nu a putut fi descărcat: ' + error.message);
  return new Uint8Array(await data.arrayBuffer());
}
export async function submitIncident(id) { return rowToIncident(await run(sb.rpc('submit_incident', { p_incident: id }))); }
export async function respondIncident(id, action, body) { return rowToIncident(await run(sb.rpc('respond_incident', { p_incident: id, p_action: action, p_body: body }))); }
export async function closeIncident(id, action, note) { return rowToIncident(await run(sb.rpc('reporter_close_incident', { p_incident: id, p_action: action, p_note: nn(note) }))); }
export async function postIncidentMessage(id, body, audience = 'toti') { await run(sb.rpc('post_incident_message', { p_incident: id, p_body: body, p_audience: audience })); }
export async function appealIncident(id, reason) { return rowToIncident(await run(sb.rpc('appeal_incident_decision', { p_incident: id, p_reason: reason }))); }
export async function requestIncidentCorrection(id, text) { await run(sb.rpc('request_incident_correction', { p_incident: id, p_text: text })); }
export async function logIncidentAction(id, action) { await run(sb.rpc('log_incident_action', { p_incident: id, p_action: action })); }
export async function companyTrust(companyId) {
  if (!UUID.test(String(companyId || ''))) return null;
  return run(sb.rpc('company_trust', { p_company: companyId }));
}
export async function mySanctions() {
  if (!S.companyId) return [];
  return (await run(sb.from('company_sanctions').select('*').eq('company_id', S.companyId).order('created_at', { ascending: false }))).map(rowToSanction);
}
// administrare
export async function adminIncidentSetStatus(id, status, note) { requireAdmin(); return rowToIncident(await run(sb.rpc('admin_incident_set_status', { p_incident: id, p_status: status, p_note: nn(note) }))); }
export async function adminSetIncidentDeadline(id, hours) { requireAdmin(); return rowToIncident(await run(sb.rpc('admin_set_incident_deadline', { p_incident: id, p_hours: Number(hours) }))); }
export async function adminIncidentSettings(responseHours, appealDays) { requireAdmin(); return run(sb.rpc('admin_incident_settings', { p_response_hours: numOrNull(responseHours), p_appeal_days: numOrNull(appealDays) })); }
export async function adminIncidentAnalysis(id) { requireAdmin(); return run(sb.rpc('admin_incident_analysis', { p_incident: id })); }
export async function adminIncidentStats() { requireAdmin(); return run(sb.rpc('admin_incident_stats')); }
export async function adminListSanctions() {
  requireAdmin();
  return (await run(sb.from('company_sanctions').select('*').order('created_at', { ascending: false }).limit(500))).map(rowToSanction);
}
export async function adminDecideSanction(id, approve, note) { requireAdmin(); return rowToSanction(await run(sb.rpc('admin_decide_sanction', { p_sanction: id, p_approve: !!approve, p_note: note }))); }
export async function adminAddSanction(companyId, level, reason, incidentId = null) { requireAdmin(); return rowToSanction(await run(sb.rpc('admin_add_sanction', { p_company: companyId, p_level: level, p_reason: reason, p_incident: incidentId }))); }
export async function adminLiftSanction(id, note) { requireAdmin(); return rowToSanction(await run(sb.rpc('admin_lift_sanction', { p_sanction: id, p_note: note }))); }

// ---------------- CargoExtra – colete pe traseu (docs/CARGOEXTRA.md) ----------------
// Totul trece prin RPC-urile extra_* (SECURITY DEFINER). Citirile publice: view-urile extra_routes_public / extra_parcels_public.
const requireUser = () => { if (!S.loggedIn) fail('Intră în cont ca să continui. Contul este gratuit.'); };
const featureEnv = import.meta.env.VITE_FEATURE_CARGOEXTRA === '1';
let extraCfgCache = null;
export async function extraConfig(force = false) {
  if (extraCfgCache && !force) return extraCfgCache;
  let c = null;
  try { c = camel(await run(sb.rpc('extra_config'))); } catch { c = null; }
  extraCfgCache = { enabled: false, commissionPct: 10, commissionPctFirma: 10, commissionMinEur: 1, promoZeroUntil: null, tariffs: null, requireVerifiedDriver: true, cancelFreeHours: 24, ...(c || {}), available: !!c };
  return extraCfgCache;
}
// secțiunea e vizibilă: flag de build (previzualizare) SAU activată pe server SAU administrator
// traseul real pe drum (Edge Function `extra-route`, OpenRouteService); eroare → apelantul folosește estimarea
export async function extraRoute(waypoints, vehicle) {
  const { data, error } = await sb.functions.invoke('extra-route', { body: { waypoints, vehicle } });
  if (error || !data?.path) throw new Error(data?.error || error?.message || 'Rutare indisponibilă');
  return data;
}
export const extraVisible = (cfg, session) => featureEnv || !!cfg?.enabled || !!session?.isAdmin;
export const extraCommission = (cfg) => ({ pct: cfg?.commissionPct, pctFirma: cfg?.commissionPctFirma, minEur: cfg?.commissionMinEur, promoZeroUntil: cfg?.promoZeroUntil });

export async function extraListRoutes() { return camel(await run(sb.from('extra_routes_public').select('*').order('depart_at').limit(500))); }
export async function extraListParcels() { return camel(await run(sb.from('extra_parcels_public').select('*').order('created_at', { ascending: false }).limit(500))); }
export async function extraMyActivity() { if (!S.loggedIn) return null; return camel(await run(sb.rpc('extra_my_activity'))); }
export async function extraParcelDetail(id) { if (!UUID.test(String(id || ''))) return null; return camel(await run(sb.rpc('extra_parcel_detail', { p_parcel: id }))); }
export async function extraUserRating(userId) { return camel(await run(sb.rpc('extra_user_rating', { p_user: userId }))); }
export async function extraPublicProfile(userId) { requireUser(); return camel(await run(sb.rpc('extra_public_profile', { p_user: userId }))); }
export async function extraSetLanguages(langs) { requireUser(); return camel(await run(sb.rpc('extra_set_languages', { p_langs: Array.isArray(langs) ? langs : [] }))); }
export async function extraTrack(token) { return camel(await run(sb.rpc('extra_track', { p_token: String(token || '').trim() }))); }

export async function extraUpsertProfile(role, displayName) { requireUser(); return camel(await run(sb.rpc('extra_upsert_profile', { p_role: role, p_display_name: String(displayName || '').trim() }))); }
export async function extraRequestVerification(note) { requireUser(); return camel(await run(sb.rpc('extra_request_verification', { p_note: nn(note) }))); }

export async function extraPublishRoute(d) { requireUser(); return camel(await run(sb.rpc('extra_publish_route', { p: snake(d) }))); }
export async function extraUpdateRouteStatus(id, status) { requireUser(); await run(sb.rpc('extra_update_route_status', { p_route: id, p_status: status })); }
export async function extraSetRouteFavorite(id, on) { requireUser(); await run(sb.rpc('extra_set_route_favorite', { p_route: id, p_on: !!on })); }
export async function extraRepublishRoute(id, departAt, arriveAt) { requireUser(); return camel(await run(sb.rpc('extra_republish_route', { p_route: id, p_depart: departAt, p_arrive: arriveAt }))); }

export async function extraPublishParcel(d) { requireUser(); return camel(await run(sb.rpc('extra_publish_parcel', { p: snake(d) }))); }
export async function extraCancelParcel(id) { requireUser(); await run(sb.rpc('extra_cancel_parcel', { p_parcel: id })); }

export async function extraRepostParcel(id, availableFrom, deliverBy) { requireUser(); return camel(await run(sb.rpc('extra_repost_parcel', { p_parcel: id, p_available_from: availableFrom, p_deliver_by: deliverBy }))); }

export async function extraMakeOffer(parcelId, routeId, price, message) { requireUser(); return camel(await run(sb.rpc('extra_make_offer', { p_parcel: parcelId, p_route: routeId, p_price: Number(price), p_message: nn(message) }))); }
export async function extraRequestTransport(routeId, parcelId, price, message) { requireUser(); return camel(await run(sb.rpc('extra_request_transport', { p_route: routeId, p_parcel: parcelId, p_price: Number(price), p_message: nn(message) }))); }
export async function extraCounterOffer(id, price) { requireUser(); return camel(await run(sb.rpc('extra_counter_offer', { p_offer: id, p_price: Number(price) }))); }
export async function extraDeclineOffer(id) { requireUser(); await run(sb.rpc('extra_decline_offer', { p_offer: id })); }
export async function extraWithdrawOffer(id) { requireUser(); await run(sb.rpc('extra_withdraw_offer', { p_offer: id })); }
export async function extraAcceptOffer(id) { requireUser(); return camel(await run(sb.rpc('extra_accept_offer', { p_offer: id }))); }

export async function extraConfirmOrder(id) { requireUser(); return camel(await run(sb.rpc('extra_confirm_order', { p_order: id }))); }
export async function extraAdvanceOrder(id, status) { requireUser(); return camel(await run(sb.rpc('extra_advance_order', { p_order: id, p_status: status }))); }
export async function extraConfirmPickup(id, pin, weightKg, contentOk) { requireUser(); return camel(await run(sb.rpc('extra_confirm_pickup', { p_order: id, p_pin: String(pin || '').trim(), p_weight_kg: numOrNull(weightKg), p_content_ok: !!contentOk }))); }
export async function extraConfirmDelivery(id, pin) { requireUser(); return camel(await run(sb.rpc('extra_confirm_delivery', { p_order: id, p_pin: String(pin || '').trim() }))); }
export async function extraCancelOrder(id, reason) { requireUser(); return camel(await run(sb.rpc('extra_cancel_order', { p_order: id, p_reason: String(reason || '').trim() }))); }

export async function extraThread(parcelId, driverUser) { requireUser(); return camel(await run(sb.rpc('extra_thread', { p_parcel: parcelId, p_driver: driverUser }))); }
export async function extraSendMessage(parcelId, driverUser, body) { requireUser(); return camel(await run(sb.rpc('extra_send_message', { p_parcel: parcelId, p_driver: driverUser, p_body: String(body || '').trim() }))); }
export async function extraMarkThreadRead(parcelId, driverUser) { if (S.loggedIn) await run(sb.rpc('extra_mark_thread_read', { p_parcel: parcelId, p_driver: driverUser })); }

export async function extraRate(orderId, stars, criteria, comment) { requireUser(); return camel(await run(sb.rpc('extra_rate', { p_order: orderId, p_stars: Number(stars), p_criteria: criteria || {}, p_comment: nn(comment) }))); }
export async function extraDisputeRating(id, reason) { requireUser(); await run(sb.rpc('extra_dispute_rating', { p_rating: id, p_reason: String(reason || '').trim() })); }
export async function extraReportIncident(orderId, kind, description) { requireUser(); return camel(await run(sb.rpc('extra_report_incident', { p_order: orderId, p_kind: kind, p_description: String(description || '').trim() }))); }
export async function extraRespondIncident(id, response) { requireUser(); await run(sb.rpc('extra_respond_incident', { p_incident: id, p_response: String(response || '').trim() })); }

export async function adminExtraStats() { requireAdmin(); return camel(await run(sb.rpc('admin_extra_stats'))); }
export async function adminExtraQueue() { requireAdmin(); return camel(await run(sb.rpc('admin_extra_queue'))); }
export async function adminExtraSettings(p) { requireAdmin(); const r = camel(await run(sb.rpc('admin_extra_settings', { p }))); extraCfgCache = null; return r; }
export async function adminExtraVerifyProfile(userId, status, employerAuthorized, note) { requireAdmin(); await run(sb.rpc('admin_extra_verify_profile', { p_user: userId, p_status: status, p_employer_authorized: !!employerAuthorized, p_note: nn(note) })); }
export async function adminExtraModerate(kind, id, hide, reason) { requireAdmin(); await run(sb.rpc('admin_extra_moderate', { p_kind: kind, p_id: id, p_hide: !!hide, p_reason: nn(reason) })); }
export async function adminExtraDecideIncident(id, status, note) { requireAdmin(); await run(sb.rpc('admin_extra_decide_incident', { p_incident: id, p_status: status, p_note: nn(note) })); }
export async function adminExtraResolveRating(id, hide, note) { requireAdmin(); await run(sb.rpc('admin_extra_resolve_rating', { p_rating: id, p_hide: !!hide, p_note: nn(note) })); }
