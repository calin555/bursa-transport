/**
 * STRATUL DE ACCES LA DATE (singurul loc care știe de localStorage).
 *
 * Anunțurile = localStorage (postate aici) + feed Facebook read-only (public/data/facebook-posts.json).
 * Toate funcțiile sunt async, ca să poată fi înlocuite 1:1 cu apeluri Supabase:
 *   listListings(kind)       -> supabase.from('listings').select().eq('kind', kind)
 *   createListing(data)      -> supabase.from('listings').insert(data)
 *   updateListing(id, data)  -> supabase.from('listings').update(data).eq('id', id)
 *   deleteListing(id)        -> supabase.from('listings').delete().eq('id', id)
 *   resetDemo()              -> (doar pentru demo)
 *   getCurrentUserId()       -> supabase.auth.getUser()
 */
import { buildSeed } from './seed';
import { uid } from '../utils';

const KEY = 'bursa-transport:v1:listings';
const USER_KEY = 'bursa-transport:v1:user';

const read = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignorăm date corupte */ }
  const seed = buildSeed();
  localStorage.setItem(KEY, JSON.stringify(seed));
  return seed;
};
const write = (all) => localStorage.setItem(KEY, JSON.stringify(all));

export function getCurrentUserId() {
  let id = localStorage.getItem(USER_KEY);
  if (!id) {
    id = 'u-' + uid();
    localStorage.setItem(USER_KEY, id);
  }
  return id;
}

// ---- Feed Facebook (fișier JSON din repo, scris de scripts/import-facebook.mjs) ----
// Se citește o singură dată pe sesiune. Cu Supabase, acest feed devine un tabel `listings` cu source='facebook'.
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
  return {
    ...fields,
    id: e.id,
    kind: type,
    source: 'facebook',
    readOnly: true,
    sourceUrl: postUrl || '',
    sourceAuthor: author || '',
    sourceGroup: groupName || '',
    sourceText: text || '',
    createdAt: Date.parse(postedAt) || 0,
    ownerId: 'facebook-feed',
  };
}

export async function listListings(kind) {
  const local = read();
  const feed = await fetchFacebookFeed();
  const localUrls = new Set(local.filter((l) => l.sourceUrl).map((l) => normUrl(l.sourceUrl)));
  const localIds = new Set(local.map((l) => l.id));
  const remote = feed.filter((f) => !localIds.has(f.id) && !(f.sourceUrl && localUrls.has(normUrl(f.sourceUrl))));
  const all = [...local, ...remote];
  return kind ? all.filter((l) => l.kind === kind) : all;
}

export const isDuplicateSource = (url, all) => !!url && all.some((l) => l.sourceUrl && normUrl(l.sourceUrl) === normUrl(url));

export async function createListing(data) {
  const all = read();
  const item = { ...data, id: uid(), ownerId: getCurrentUserId(), createdAt: Date.now(), demo: false };
  write([item, ...all]);
  return item;
}

export async function createListings(items) {
  const all = read();
  const created = items.map((data) => ({ ...data, id: uid(), ownerId: getCurrentUserId(), createdAt: Date.now(), demo: false }));
  write([...created, ...all]);
  return created;
}

export async function updateListing(id, data) {
  // (anunțurile din feed sunt read-only și nu există în localStorage)
  const all = read().map((l) => (l.id === id ? { ...l, ...data, id, ownerId: l.ownerId, kind: l.kind } : l));
  write(all);
  return all.find((l) => l.id === id);
}

export async function deleteListing(id) {
  write(read().filter((l) => l.id !== id));
}

export async function resetDemo() {
  localStorage.removeItem(KEY);
  read();
}
