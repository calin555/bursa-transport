// Contor anonim de vizite, FĂRĂ cookies: trimite doar calea paginii, sursa UTM și domeniul de proveniență.
// Fără identificator, fără localStorage, fără IP salvat (vezi migrația site_visits_daily). Nu cere acord de cookie-uri.
import * as api from './api';
import { analyticsEnabled } from './analytics';
import { BOT_UA, referrerHost, utmFrom } from './route-path';

const counted = new Set();   // doar în memoria paginii curente: fiecare rută distinctă o dată pe încărcare
let first = true;

export function visitCounterEnabled() {
  if (!analyticsEnabled || typeof window === 'undefined') return false;
  if (window.location.hostname !== 'cargobursa.ro') return false;
  if (navigator.webdriver || BOT_UA.test(navigator.userAgent || '')) return false;
  return true;
}

export function countVisit(path) {
  if (!visitCounterEnabled() || counted.has(path)) return;
  counted.add(path);
  const utm = utmFrom(window.location.search);
  const ref = first ? referrerHost(document.referrer, window.location.hostname) : '';
  first = false;
  api.recordSiteVisit({ path, utmSource: utm.source, utmCampaign: utm.campaign, referrerHost: ref }).catch(() => {});
}
