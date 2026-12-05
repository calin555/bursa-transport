// Reguli pure de afișare. Autoritatea finală e serverul (funcțiile RPC); aici doar decidem ce butoane arătăm.
import { serverNow } from './clock';
export const biddingOpen = (l, now = serverNow()) => !!l && l.status === 'activ' && String(l.bidMode || '').includes('licitatie') && !!l.bidDeadline && Date.parse(l.bidDeadline) > now;
export const canBookNow = (l) => !!l && l.status === 'activ' && String(l.bidMode || '').includes('fix') && l.bookNowPrice > 0;
export const STATUS_FLOW = ['activ', 'atribuit', 'in_tranzit', 'livrat'];
// pasul minim al licitației inverse: următoarea ofertă trebuie să fie ≤ cea mai bună − pas
export function maxAllowedBid(l) {
  if (!l || l.auctionVisibility === 'sealed' || l.bestBid == null) return null;
  return Number(l.bestBid) - Number(l.minDecrement || 10);
}
