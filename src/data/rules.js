// Reguli pure de afișare. Autoritatea finală e serverul (funcțiile RPC); aici doar decidem ce butoane arătăm.
import { serverNow } from './clock';
import { isExpired } from '../validation';
export const biddingOpen = (l, now = serverNow()) => !!l && l.status === 'activ' && String(l.bidMode || '').includes('licitatie') && !!l.bidDeadline && Date.parse(l.bidDeadline) > now;
// Licitație afișată în listă: deschisă și cu data încărcării neexpirată (aceeași regulă ca filtrul „Doar anunțuri disponibile”).
export const listedAuction = (l, now = serverNow()) => biddingOpen(l, now) && !isExpired(l);
// Expeditorul e anonim pentru transportatori până la atribuire (anunțurile „doar contact” și Facebook nu sunt anonime).
// Serverul aplică regula (view-ul loads_public); aici doar alegem textele.
export const shipperAnonymousToCarriers = (l) => !!l && l.kind === 'load' && l.source !== 'facebook' && l.bidMode !== 'contact' && !l.carrierId;
export const canBookNow = (l) => !!l && l.status === 'activ' && String(l.bidMode || '').includes('fix') && l.bookNowPrice > 0;
export const STATUS_FLOW = ['activ', 'atribuit', 'in_tranzit', 'livrat'];
// pasul minim al licitației inverse: următoarea ofertă trebuie să fie ≤ cea mai bună − pas
export function maxAllowedBid(l) {
  if (!l || l.auctionVisibility === 'sealed' || l.bestBid == null) return null;
  return Number(l.bestBid) - Number(l.minDecrement || 10);
}
