// Feed-ul public din grupurile Facebook: public/data/facebook-posts.json (actualizat la 2 h de `npm run import:fb`).
// Este static (doar citire); anunțurile preluate efectiv pe platformă intră în tabelul loads/trucks cu source='facebook'.
import { estimateKm } from './geo';
import { safeSourceUrl } from '../utils';
import { publicFeedEntry } from '../parser/privacy';
import { feedQuality } from '../parser/quality';
import { dedupeFeed } from '../parser/dedupe';

let feedCache = null;
export function feedToListing(raw) {
  const e = publicFeedEntry(raw);   // și un fișier vechi, cu date de contact, se afișează fără ele
  const { type, groupName, postUrl, author, postedAt, text, confidence, missing, ...fields } = e;
  const l = {
    ...fields, id: e.id, kind: type, source: 'facebook', readOnly: true, bidMode: 'contact', status: 'activ',
    sourceUrl: safeSourceUrl(postUrl), sourceAuthor: author || '', sourceGroup: groupName || '', sourceText: text || '',
    createdAt: Date.parse(postedAt) || 0, ownerId: 'facebook-feed',
  };
  if (type === 'load' && !l.distanceKm) l.distanceKm = estimateKm(l.fromCity, l.toCity);
  return l;
}
export function parseFeed(arr) {
  const mapped = (Array.isArray(arr) ? arr : []).filter((e) => e && e.id && (e.type === 'load' || e.type === 'truck') && feedQuality(e).ok).map(feedToListing);
  return dedupeFeed(mapped).kept;
}
export async function fetchFacebookFeed() {
  if (!feedCache) {
    feedCache = fetch(`${import.meta.env.BASE_URL}data/facebook-posts.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : [])).then(parseFeed).catch(() => []);
  }
  return feedCache;
}
