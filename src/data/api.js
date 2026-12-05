/**
 * STRATUL DE ACCES LA DATE – singurul punct prin care interfața citește și scrie date.
 *
 *  • MOD LIVE  (implicit, dacă VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY sunt setate): api-remote.js → Supabase
 *    (utilizatori reali, firme înregistrate, oferte prin funcții RPC, reguli RLS – vezi supabase/schema.sql).
 *  • MOD DEMO  (buton „Mod demo” sau fără Supabase): api-local.js → localStorage, cu comutator Expeditor/Transportator.
 *
 * Feed-ul Facebook (public/data/facebook-posts.json, actualizat de `npm run import:fb`) e citit în ambele moduri.
 */
import * as local from './api-local';
import * as remote from './api-remote';

const MODE_KEY = 'bursa-transport:mode';
export const liveAvailable = remote.configured;
export const isLive = liveAvailable && localStorage.getItem(MODE_KEY) !== 'demo';
const impl = isLive ? remote : local;

export function setMode(mode) {
  if (mode === 'demo') localStorage.setItem(MODE_KEY, 'demo'); else localStorage.removeItem(MODE_KEY);
  location.hash = '#/panou';
  location.reload();
}

// reguli pure, comune ambelor moduri
export const biddingOpen = local.biddingOpen;
export const canBookNow = local.canBookNow;
export const STATUS_FLOW = local.STATUS_FLOW;

// sesiune / cont
export const initSession = () => (isLive ? remote.initSession() : Promise.resolve(local.getSession()));
export const onSessionChange = (fn) => (isLive ? remote.onSessionChange(fn) : () => {});
export const getSession = () => impl.getSession();
export const getCurrentUserId = () => impl.getCurrentUserId();
export const setRole = (r) => impl.setRole(r);
export const signInPassword = (...a) => remote.signInPassword(...a);
export const signUpPassword = (...a) => remote.signUpPassword(...a);
export const sendMagicLink = (...a) => remote.sendMagicLink(...a);
export const signOut = () => remote.signOut();
export const registerCompany = (...a) => remote.registerCompany(...a);

// date
export const listCompanies = (...a) => impl.listCompanies(...a);
export const getCompany = (...a) => impl.getCompany(...a);
export const listRatings = (...a) => impl.listRatings(...a);
export const fetchFacebookFeed = (...a) => impl.fetchFacebookFeed(...a);
export const listListings = (...a) => impl.listListings(...a);
export const getListing = (...a) => impl.getListing(...a);
export const isDuplicateSource = (...a) => impl.isDuplicateSource(...a);
export const createListing = (...a) => impl.createListing(...a);
export const createListings = (...a) => impl.createListings(...a);
export const updateListing = (...a) => impl.updateListing(...a);
export const deleteListing = (...a) => impl.deleteListing(...a);
export const listBids = (...a) => impl.listBids(...a);
export const listMyBids = (...a) => impl.listMyBids(...a);
export const placeBid = (...a) => impl.placeBid(...a);
export const withdrawBid = (...a) => impl.withdrawBid(...a);
export const counterBid = (...a) => impl.counterBid(...a);
export const declineBid = (...a) => impl.declineBid(...a);
export const acceptBid = (...a) => impl.acceptBid(...a);
export const acceptCounter = (...a) => impl.acceptCounter(...a);
export const bookNow = (...a) => impl.bookNow(...a);
export const setLoadStatus = (...a) => impl.setLoadStatus(...a);
export const rateCounterparty = (...a) => impl.rateCounterparty(...a);
export const myRatingFor = (...a) => impl.myRatingFor(...a);
export const listMessages = (...a) => impl.listMessages(...a);
export const sendMessage = (...a) => impl.sendMessage(...a);
export const laneInsights = (...a) => impl.laneInsights(...a);
export const resetDemo = (...a) => impl.resetDemo(...a);
