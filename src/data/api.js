/**
 * STRATUL DE ACCES LA DATE – singurul punct prin care interfața citește și scrie date.
 * Toate datele comerciale (firme, anunțuri, oferte, rezervări, evaluări, verificări) sunt pe Supabase
 * (vezi supabase/migrations). Nu mai există „mod demo” local: anunțurile DEMO sunt rânduri marcate is_demo pe server.
 * Feed-ul Facebook (public/data/facebook-posts.json, actualizat de `npm run import:fb`) e citit separat (feed.js).
 */
export * from './api-remote';
export { biddingOpen, listedAuction, shipperAnonymousToCarriers, canBookNow, STATUS_FLOW, maxAllowedBid } from './rules';
export { serverNow } from './clock';
export const isLive = true;
