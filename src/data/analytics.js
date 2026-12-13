const MEASUREMENT_ID = 'G-HWP6N22RPM';
const DISABLE_KEY = `ga-disable-${MEASUREMENT_ID}`;
export const ANALYTICS_PREFERENCE = 'bt:analytics-consent';
export const analyticsEnabled = import.meta.env.VITE_SITE_URL === 'https://cargobursa.ro/';

export function getAnalyticsConsent() {
  try {
    const saved = localStorage.getItem(ANALYTICS_PREFERENCE);
    return saved === 'granted' || saved === 'denied' ? saved : null;
  } catch {
    return null;
  }
}

// adresa raportată în GA4: originea + calea „curată” a rutei (ex. /incarcaturi), cu parametrii UTM ai primei încărcări
function acquisitionUrl(path = '/', withUtm = true) {
  const url = new URL(path, window.location.origin);
  if (!withUtm) return url.href;
  const params = new URLSearchParams(window.location.search);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = params.get(key);
    if (value && /^[a-z0-9._~-]{1,80}$/i.test(value)) url.searchParams.set(key, value);
  }
  return url.href;
}

function referrerOrigin() {
  try {
    return new URL(document.referrer).origin;
  } catch {
    return '';
  }
}

let loaded = false;
let granted = false;
let current = { path: '/', title: '' };  // ultima rută afișată (setată de trackPageView)
let lastSent = null;
let firstSent = false;
let tracked = false;               // nu trimitem nimic până nu știm ruta reală (App apelează trackPageView la montare)

function sendPageView() {
  if (!tracked || !granted || !window.gtag || lastSent === current.path) return;
  lastSent = current.path;
  const params = {
    page_location: acquisitionUrl(current.path, !firstSent),  // UTM doar pe prima afișare (atribuirea sesiunii)
    page_path: current.path,
    page_title: current.title || document.title,
  };
  if (!firstSent) params.page_referrer = referrerOrigin();
  firstSent = true;
  window.gtag('event', 'page_view', params);
}

// Apelat la fiecare schimbare de rută (#/…): trimite page_view doar dacă vizitatorul a acceptat analiza.
export function trackPageView(path, title) {
  current = { path: path || '/', title: title || '' };
  tracked = true;
  if (analyticsEnabled) sendPageView();
}

export function applyAnalyticsConsent(consent) {
  if (!analyticsEnabled) return;
  window[DISABLE_KEY] = consent !== 'granted';
  granted = consent === 'granted';
  if (consent !== 'granted') {
    if (consent === 'denied') {
      for (const cookie of ['_ga', '_ga_HWP6N22RPM']) {
        document.cookie = `${cookie}=; Max-Age=0; Path=/`;
        document.cookie = `${cookie}=; Max-Age=0; Path=/; Domain=${window.location.hostname}`;
      }
    }
    return;
  }
  if (!loaded) {
    loaded = true;
    window.dataLayer ||= [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
    window.gtag('consent', 'update', { analytics_storage: 'granted' });
    window.gtag('js', new Date());
    window.gtag('config', MEASUREMENT_ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: 15552000,
      cookie_update: false,
      send_page_view: false,
      page_location: acquisitionUrl(current.path),
      page_referrer: referrerOrigin(),
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.append(script);
  }
  sendPageView();
}
