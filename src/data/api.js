/**
 * STRATUL DE ACCES LA DATE – singurul loc care știe unde stau datele.
 *
 * Acum: localStorage (demo, per browser) + feed Facebook read-only (public/data/facebook-posts.json).
 * Mai târziu: Supabase (vezi supabase/schema.sql și docs/BACKEND.md). Fiecare funcție de aici are
 * un echivalent 1:1 (tabel, RPC sau view), notat în comentariu. Regulile verificate aici
 * (cine poate licita, accepta, schimba statusul) sunt aplicate în Supabase prin RLS + funcții RPC.
 *
 * Toate funcțiile sunt async; erorile de business se aruncă drept Error cu mesaj în română.
 */
import { buildSeed, buildHistory, COMPANIES, ME_SHIPPER, ME_CARRIER } from './seed';
import { computeLaneInsights } from './market';
import { estimateKm } from './geo';
import { uid } from '../utils';

const NS = 'bursa-transport:v2:';
const K = { listings: NS + 'listings', bids: NS + 'bids', ratings: NS + 'ratings', messages: NS + 'messages', role: NS + 'role' };
const USER_KEY = 'bursa-transport:v1:user';

// ---------------- stocare ----------------
function ensureSeed() {
  if (localStorage.getItem(K.listings)) return;
  const s = buildSeed(getCurrentUserId());
  localStorage.setItem(K.listings, JSON.stringify(s.listings));
  localStorage.setItem(K.bids, JSON.stringify(s.bids));
  localStorage.setItem(K.ratings, JSON.stringify(s.ratings));
  localStorage.setItem(K.messages, JSON.stringify(s.messages));
}
const load = (key) => {
  ensureSeed();
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
};
const save = (key, v) => localStorage.setItem(key, JSON.stringify(v));
const nowIso = () => new Date().toISOString();
const fail = (msg) => { throw new Error(msg); };

let HISTORY = null;
const history = () => (HISTORY ||= buildHistory());

// ---------------- sesiune / roluri ----------------
// Supabase: supabase.auth.getUser() + rândul din `company_members` (rol și firmă)
export function getCurrentUserId() {
  let id = localStorage.getItem(USER_KEY);
  if (!id) { id = 'u-' + uid(); localStorage.setItem(USER_KEY, id); }
  return id;
}
export function getSession() {
  const role = localStorage.getItem(K.role) === 'carrier' ? 'carrier' : 'shipper';
  return { uid: getCurrentUserId(), role, companyId: role === 'carrier' ? ME_CARRIER : ME_SHIPPER };
}
export function setRole(role) { localStorage.setItem(K.role, role === 'carrier' ? 'carrier' : 'shipper'); return getSession(); }

// ---------------- firme, rating ----------------
// Supabase: select * from companies_public (view cu rating mediu și număr de curse)
function companyWithStats(c, ratings) {
  const rs = ratings.filter((r) => r.companyId === c.id);
  const avg = rs.length ? Math.round((rs.reduce((s, r) => s + r.stars, 0) / rs.length) * 10) / 10 : null;
  return { ...c, ratingAvg: avg, ratingCount: rs.length };
}
export async function listCompanies() {
  const ratings = load(K.ratings);
  return COMPANIES.map((c) => companyWithStats(c, ratings));
}
export async function getCompany(id) {
  const c = COMPANIES.find((x) => x.id === id);
  return c ? companyWithStats(c, load(K.ratings)) : null;
}
// Supabase: select * from ratings where company_id = :id order by created_at desc
export async function listRatings(companyId) {
  return load(K.ratings).filter((r) => r.companyId === companyId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------------- feed Facebook ----------------
let feedCache = null;
const normUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.|m\.|mbasic\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

export async function fetchFacebookFeed() {
  if (!feedCache) {
    feedCache = fetch(`${import.meta.env.BASE_URL}data/facebook-posts.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => (Array.isArray(arr) ? arr : []))
      .then((arr) => arr.filter((e) => e && e.id && (e.type === 'load' || e.type === 'truck')).map(feedToListing))
      .catch(() => []);
  }
  return feedCache;
}
function feedToListing(e) {
  const { type, groupName, postUrl, author, postedAt, text, confidence, missing, ...fields } = e;
  const l = {
    ...fields, id: e.id, kind: type, source: 'facebook', readOnly: true, bidMode: 'contact', status: 'activ',
    sourceUrl: postUrl || '', sourceAuthor: author || '', sourceGroup: groupName || '', sourceText: text || '',
    createdAt: Date.parse(postedAt) || 0, ownerId: 'facebook-feed',
  };
  if (type === 'load' && !l.distanceKm) l.distanceKm = estimateKm(l.fromCity, l.toCity);
  return l;
}

// ---------------- anunțuri ----------------
const ACTIVE_BID = new Set(['activa', 'contraoferta']);
function enrich(l, bids, session) {
  if (l.kind !== 'load') return l;
  const mine = bids.filter((b) => b.loadId === l.id);
  const live = mine.filter((b) => b.status !== 'retrasa');
  const open = mine.filter((b) => ACTIVE_BID.has(b.status));
  const best = open.length ? Math.min(...open.map((b) => b.price)) : null;
  const myBid = mine.find((b) => b.carrierId === session.companyId && b.status !== 'retrasa') || null;
  return { ...l, bidCount: live.length, bestBid: best, myBid };
}

// Supabase: select * from loads_with_bid_stats  ∪  trucks  (+ feed: tabelul fb_posts)
export async function listListings(kind) {
  const local = load(K.listings);
  const bids = load(K.bids);
  const session = getSession();
  const feed = await fetchFacebookFeed();
  const localUrls = new Set(local.filter((l) => l.sourceUrl).map((l) => normUrl(l.sourceUrl)));
  const localIds = new Set(local.map((l) => l.id));
  const remote = feed.filter((f) => !localIds.has(f.id) && !(f.sourceUrl && localUrls.has(normUrl(f.sourceUrl))));
  const all = [...local, ...remote].map((l) => enrich(l, bids, session));
  return kind ? all.filter((l) => l.kind === kind) : all;
}
export async function getListing(id) {
  return (await listListings()).find((l) => l.id === id) || null;
}
export const isDuplicateSource = (url, all) => !!url && all.some((l) => l.sourceUrl && normUrl(l.sourceUrl) === normUrl(url));

function stamp(data) {
  const s = getSession();
  const base = { ...data, id: uid(), ownerId: s.uid, createdAt: Date.now(), demo: false };
  if (data.kind === 'load') {
    Object.assign(base, { shipperId: ME_SHIPPER, status: 'activ', statusHistory: [{ status: 'activ', at: nowIso() }] });
    if (!base.bidMode) base.bidMode = 'contact';
    if (!base.distanceKm) base.distanceKm = estimateKm(base.fromCity, base.toCity);
  } else {
    base.carrierId = ME_CARRIER;
  }
  return base;
}
// Supabase: insert into loads / trucks
export async function createListing(data) {
  const item = stamp(data);
  save(K.listings, [item, ...load(K.listings)]);
  return item;
}
export async function createListings(items) {
  const created = items.map(stamp);
  save(K.listings, [...created, ...load(K.listings)]);
  return created;
}
// Supabase: update loads set ... where id = :id  (RLS: doar proprietarul, doar cât e „activ” și fără oferte)
export async function updateListing(id, data) {
  const all = load(K.listings);
  const cur = all.find((l) => l.id === id) || fail('Anunțul nu există.');
  if (cur.kind === 'load' && cur.status !== 'activ') fail('Anunțul atribuit nu mai poate fi modificat.');
  const next = { ...cur, ...data, id, ownerId: cur.ownerId, kind: cur.kind, shipperId: cur.shipperId, status: cur.status };
  if (next.kind === 'load' && (data.fromCity || data.toCity) && !data.distanceKm) next.distanceKm = estimateKm(next.fromCity, next.toCity);
  save(K.listings, all.map((l) => (l.id === id ? next : l)));
  return next;
}
export async function deleteListing(id) {
  save(K.listings, load(K.listings).filter((l) => l.id !== id));
  save(K.bids, load(K.bids).filter((b) => b.loadId !== id));
}

// ---------------- licitație ----------------
const getLoadRaw = (id) => load(K.listings).find((l) => l.id === id && l.kind === 'load');
const patchLoad = (id, fn) => save(K.listings, load(K.listings).map((l) => (l.id === id ? fn({ ...l }) : l)));
export const biddingOpen = (l) => l && l.status === 'activ' && String(l.bidMode || '').includes('licitatie') && l.bidDeadline && Date.parse(l.bidDeadline) > Date.now();
export const canBookNow = (l) => l && l.status === 'activ' && String(l.bidMode || '').includes('fix') && l.bookNowPrice > 0;

// Supabase: select * from bids where load_id = :id
export async function listBids(loadId) {
  return load(K.bids).filter((b) => b.loadId === loadId).sort((a, b) => a.price - b.price || a.createdAt.localeCompare(b.createdAt));
}
// Supabase: select * from bids where carrier_company_id = my company
export async function listMyBids() {
  const s = getSession();
  return load(K.bids).filter((b) => b.carrierId === s.companyId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Supabase: rpc('place_bid', { load_id, price, note }) – o ofertă activă per transportator (se actualizează)
export async function placeBid(loadId, { price, note }) {
  const s = getSession();
  if (s.role !== 'carrier') fail('Doar transportatorii pot licita. Comută rolul pe „Transportator”.');
  const l = getLoadRaw(loadId) || fail('Încărcarea nu acceptă oferte online.');
  if (l.shipperId === s.companyId) fail('Nu poți licita la propria încărcare.');
  if (!biddingOpen(l)) fail('Licitația este închisă.');
  const p = Math.round(Number(price));
  if (!(p >= 10) || p > 1000000) fail('Introdu un preț valid în EUR.');
  const bids = load(K.bids);
  const existing = bids.find((b) => b.loadId === loadId && b.carrierId === s.companyId && ACTIVE_BID.has(b.status));
  if (existing) {
    Object.assign(existing, { price: p, note: note || '', status: 'activa', counterPrice: null, updatedAt: nowIso() });
  } else {
    bids.push({ id: uid(), loadId, carrierId: s.companyId, price: p, note: note || '', status: 'activa', counterPrice: null, createdAt: nowIso() });
  }
  save(K.bids, bids);
}
// Supabase: update bids set status='retrasa' where id=:id and carrier = me
export async function withdrawBid(bidId) {
  const s = getSession();
  const bids = load(K.bids);
  const b = bids.find((x) => x.id === bidId) || fail('Oferta nu există.');
  if (b.carrierId !== s.companyId) fail('Nu e oferta ta.');
  if (!ACTIVE_BID.has(b.status)) fail('Oferta nu mai poate fi retrasă.');
  b.status = 'retrasa';
  save(K.bids, bids);
}
function requireOwner(l, s) {
  if (s.role !== 'shipper' || l.shipperId !== s.companyId) fail('Doar expeditorul care a publicat încărcarea poate face asta.');
}
// Supabase: rpc('counter_bid', { bid_id, price })
export async function counterBid(bidId, price) {
  const s = getSession();
  const bids = load(K.bids);
  const b = bids.find((x) => x.id === bidId) || fail('Oferta nu există.');
  const l = getLoadRaw(b.loadId);
  requireOwner(l, s);
  if (l.status !== 'activ' || !ACTIVE_BID.has(b.status)) fail('Nu se mai poate face contraofertă.');
  const p = Math.round(Number(price));
  if (!(p >= 10)) fail('Introdu un preț valid.');
  Object.assign(b, { status: 'contraoferta', counterPrice: p, updatedAt: nowIso() });
  save(K.bids, bids);
}
// Supabase: update bids set status='respinsa' (expeditor) / status='activa', counter_price=null (transportator refuză contraoferta)
export async function declineBid(bidId) {
  const s = getSession();
  const bids = load(K.bids);
  const b = bids.find((x) => x.id === bidId) || fail('Oferta nu există.');
  const l = getLoadRaw(b.loadId);
  if (s.role === 'carrier' && b.carrierId === s.companyId && b.status === 'contraoferta') {
    Object.assign(b, { status: 'activa', counterPrice: null });
  } else {
    requireOwner(l, s);
    b.status = 'respinsa';
  }
  save(K.bids, bids);
}
function award(loadId, bidId, finalPrice) {
  const bids = load(K.bids);
  bids.filter((b) => b.loadId === loadId).forEach((b) => {
    if (b.id === bidId) { b.status = 'acceptata'; b.price = finalPrice; }
    else if (ACTIVE_BID.has(b.status)) b.status = 'respinsa';
  });
  save(K.bids, bids);
  const win = bids.find((b) => b.id === bidId);
  patchLoad(loadId, (l) => ({
    ...l, status: 'atribuit', carrierId: win.carrierId, finalPrice, awardedBidId: bidId, awardedAt: nowIso(),
    statusHistory: [...(l.statusHistory || []), { status: 'atribuit', at: nowIso() }],
  }));
}
// Supabase: rpc('accept_bid', { bid_id }) – tranzacție: atribuie, respinge restul, creează booking
export async function acceptBid(bidId) {
  const s = getSession();
  const b = load(K.bids).find((x) => x.id === bidId) || fail('Oferta nu există.');
  const l = getLoadRaw(b.loadId);
  requireOwner(l, s);
  if (l.status !== 'activ') fail('Încărcarea a fost deja atribuită.');
  if (!ACTIVE_BID.has(b.status)) fail('Oferta nu mai e activă.');
  award(l.id, b.id, b.price);
}
// Supabase: rpc('accept_counter', { bid_id })
export async function acceptCounter(bidId) {
  const s = getSession();
  const b = load(K.bids).find((x) => x.id === bidId) || fail('Oferta nu există.');
  if (b.carrierId !== s.companyId || b.status !== 'contraoferta') fail('Nu există o contraofertă de acceptat.');
  const l = getLoadRaw(b.loadId);
  if (l.status !== 'activ') fail('Încărcarea a fost deja atribuită.');
  award(l.id, b.id, b.counterPrice);
}
// Supabase: rpc('book_now', { load_id }) – „Rezervă acum” la prețul fix (instant book)
export async function bookNow(loadId) {
  const s = getSession();
  if (s.role !== 'carrier') fail('Doar transportatorii pot rezerva. Comută rolul pe „Transportator”.');
  const l = getLoadRaw(loadId) || fail('Încărcarea nu există.');
  if (l.shipperId === s.companyId) fail('Nu poți rezerva propria încărcare.');
  if (!canBookNow(l)) fail('Încărcarea nu mai poate fi rezervată.');
  const bids = load(K.bids);
  const id = uid();
  bids.push({ id, loadId, carrierId: s.companyId, price: l.bookNowPrice, note: 'Rezervat la preț fix (Rezervă acum)', status: 'activa', counterPrice: null, createdAt: nowIso(), bookNow: true });
  save(K.bids, bids);
  award(loadId, id, l.bookNowPrice);
}

// ---------------- status cursă ----------------
export const STATUS_FLOW = ['activ', 'atribuit', 'in_tranzit', 'livrat'];
// Supabase: rpc('set_load_status', { load_id, status }) + insert în load_status_events
export async function setLoadStatus(loadId, status) {
  const s = getSession();
  const l = getLoadRaw(loadId) || fail('Încărcarea nu există.');
  const isCarrier = s.role === 'carrier' && l.carrierId === s.companyId;
  const isShipper = s.role === 'shipper' && l.shipperId === s.companyId;
  const allowed = {
    in_tranzit: l.status === 'atribuit' && (isCarrier || isShipper),
    livrat: l.status === 'in_tranzit' && (isCarrier || isShipper),
    anulat: l.status === 'activ' && isShipper,
  }[status];
  if (!allowed) fail('Schimbarea de status nu este permisă.');
  patchLoad(loadId, (x) => ({ ...x, status, statusHistory: [...(x.statusHistory || []), { status, at: nowIso(), byCompanyId: s.companyId }] }));
}

// ---------------- evaluări ----------------
// Supabase: insert into ratings (RLS: doar părțile unei curse livrate, o dată)
export async function rateCounterparty(loadId, { stars, comment }) {
  const s = getSession();
  const l = getLoadRaw(loadId) || fail('Încărcarea nu există.');
  if (l.status !== 'livrat') fail('Poți evalua doar după livrare.');
  let target;
  if (s.role === 'shipper' && l.shipperId === s.companyId) target = l.carrierId;
  else if (s.role === 'carrier' && l.carrierId === s.companyId) target = l.shipperId;
  else fail('Doar părțile cursei pot lăsa o evaluare.');
  const ratings = load(K.ratings);
  if (ratings.some((r) => r.loadId === loadId && r.byCompanyId === s.companyId)) fail('Ai evaluat deja această cursă.');
  const st = Math.round(Number(stars));
  if (!(st >= 1 && st <= 5)) fail('Alege între 1 și 5 stele.');
  ratings.push({ id: uid(), companyId: target, byCompanyId: s.companyId, loadId, stars: st, comment: String(comment || '').slice(0, 500), createdAt: nowIso() });
  save(K.ratings, ratings);
}
export async function myRatingFor(loadId) {
  const s = getSession();
  return load(K.ratings).find((r) => r.loadId === loadId && r.byCompanyId === s.companyId) || null;
}

// ---------------- mesaje (întrebări și răspunsuri pe încărcare) ----------------
// Supabase: select/insert messages where load_id = :id  (Realtime pentru actualizare live)
export async function listMessages(loadId) {
  return load(K.messages).filter((m) => m.loadId === loadId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function sendMessage(loadId, text) {
  const t = String(text || '').trim();
  if (!t) fail('Scrie un mesaj.');
  const s = getSession();
  const msgs = load(K.messages);
  msgs.push({ id: uid(), loadId, companyId: s.companyId, text: t.slice(0, 1000), createdAt: nowIso() });
  save(K.messages, msgs);
}

// ---------------- tarife pe rută ----------------
// Supabase: select * from lane_rates where ... (view agregat din bookings ultimele 30 de zile)
export async function laneInsights(q) {
  const delivered = load(K.listings)
    .filter((l) => l.kind === 'load' && (l.status === 'livrat' || l.status === 'in_tranzit' || l.status === 'atribuit') && l.finalPrice && l.distanceKm)
    .map((l) => ({ ...l, price: l.finalPrice }));
  return computeLaneInsights([...history(), ...delivered], q);
}

// ---------------- demo ----------------
export async function resetDemo() {
  Object.values(K).forEach((k) => k !== K.role && localStorage.removeItem(k));
  localStorage.removeItem('bursa-transport:v1:listings');
  ensureSeed();
}
