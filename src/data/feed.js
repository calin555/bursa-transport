// Feed-ul public din grupurile Facebook: public/data/facebook-posts.json (actualizat la 2 h de `npm run import:fb`).
// Este static (doar citire); anunțurile preluate efectiv pe platformă intră în tabelul loads/trucks cu source='facebook'.
import { estimateKm } from './geo';

let feedCache = null;
export function feedToListing(e) {
  const { type, groupName, postUrl, author, postedAt, text, confidence, missing, ...fields } = e;
  const l = {
    ...fields, id: e.id, kind: type, source: 'facebook', readOnly: true, bidMode: 'contact', status: 'activ',
    sourceUrl: postUrl || '', sourceAuthor: author || '', sourceGroup: groupName || '', sourceText: text || '',
    createdAt: Date.parse(postedAt) || 0, ownerId: 'facebook-feed',
  };
  if (type === 'load' && !l.distanceKm) l.distanceKm = estimateKm(l.fromCity, l.toCity);
  return l;
}
export function parseFeed(arr) {
  return (Array.isArray(arr) ? arr : []).filter((e) => e && e.id && (e.type === 'load' || e.type === 'truck')).map(feedToListing);
}
export async function fetchFacebookFeed() {
  if (!feedCache) {
    feedCache = fetch(`${import.meta.env.BASE_URL}data/facebook-posts.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : [])).then(parseFeed).catch(() => []);
  }
  return feedCache;
}
