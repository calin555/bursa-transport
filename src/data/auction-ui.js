// Marcarea vizibilă a licitațiilor în liste (badge „Licitație” + buton „Licitează” / „Vezi licitația”). Logică pură.
import { serverNow } from './clock';
import { isExpired } from '../validation';

/** Licitație = încărcare de pe platformă cu mod „licitatie” / „licitatie_fix”. Nu: „doar contact”, Facebook, doar „Rezervă acum” (fix), camioane. */
export const isAuctionLoad = (l) => !!l && l.kind === 'load' && l.source !== 'facebook' && l.bidMode !== 'contact' && String(l.bidMode || '').includes('licitatie');

/** Licitația nu mai primește oferte: status schimbat, termen trecut sau data încărcării expirată. */
export const auctionEnded = (l, now = serverNow()) => isAuctionLoad(l)
  && (l.status !== 'activ' || !l.bidDeadline || Date.parse(l.bidDeadline) <= now || isExpired(l));

/** Anunțul aparține utilizatorului conectat (după utilizator sau firmă). */
export const isOwnLoad = (l, session) => !!session?.loggedIn && !!l
  && ((!!l.ownerId && l.ownerId === session.uid) || (!!l.shipperId && !!session.companyId && l.shipperId === session.companyId));

/** Textul butonului: proprietarul și licitațiile încheiate → „Vezi licitația”; ceilalți (inclusiv neautentificați) → „Licitează”. */
export const auctionActionLabel = (l, session) => (isOwnLoad(l, session) || auctionEnded(l) ? 'Vezi licitația' : 'Licitează');
