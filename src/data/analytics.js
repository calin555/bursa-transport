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

function acquisitionUrl() {
  const url = new URL('/', window.location.origin);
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
let pageViewSent = false;
export function applyAnalyticsConsent(consent) {
  if (!analyticsEnabled) return;
  window[DISABLE_KEY] = consent !== 'granted';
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
      page_location: acquisitionUrl(),
      page_referrer: referrerOrigin(),
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.append(script);
  }
  if (!pageViewSent) {
    pageViewSent = true;
    window.gtag('event', 'page_view', {
      page_location: acquisitionUrl(),
      page_referrer: referrerOrigin(),
    });
  }
}
