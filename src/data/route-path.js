// Căi „curate” pentru măsurarea traficului (GA4 + contorul fără cookies), din rutele cu # ale aplicației.
//   routePath('#/incarcaturi') -> '/incarcaturi'; routePath('#/incarcare/3f2a…') -> '/incarcare/:id'; routePath('') -> '/'
const SEG = /^[a-z0-9-]{1,40}$/;
export function routePath(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '').split('?')[0];
  const segs = raw.split('/').filter(Boolean).slice(0, 3);
  if (!segs.length) return '/';
  const [first, ...rest] = segs;
  if (!SEG.test(first.toLowerCase())) return '/necunoscut';
  // identificatorii (anunț, firmă) se înlocuiesc cu :id – nu ne interesează anunțul anume, ci tipul de pagină
  return '/' + [first.toLowerCase(), ...rest.map(() => ':id')].join('/');
}

const UTM_RE = /^[a-z0-9._~-]{1,60}$/i;
export function utmFrom(search) {
  let p;
  try { p = new URLSearchParams(String(search || '')); } catch { return { source: '', campaign: '' }; }
  const clean = (v) => (v && UTM_RE.test(v) ? v.toLowerCase() : '');
  return { source: clean(p.get('utm_source')), campaign: clean(p.get('utm_campaign')) };
}

// doar domeniul (fără cale, parametri sau date personale); propriul domeniu nu contează ca sursă
export function referrerHost(referrer, ownHost = '') {
  try {
    const h = new URL(String(referrer || '')).hostname.toLowerCase();
    return h && h !== String(ownHost).toLowerCase() && /^[a-z0-9.-]{1,100}$/.test(h) ? h : '';
  } catch { return ''; }
}

export const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|preview/i;
