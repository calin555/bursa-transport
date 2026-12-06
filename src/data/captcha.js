// CAPTCHA (Cloudflare Turnstile) pentru Supabase Auth – OPRIT până se setează VITE_TURNSTILE_SITE_KEY la build
// ȘI se activează CAPTCHA în Supabase → Authentication → Attack Protection (cu cheia secretă Turnstile).
// Widgetul e invizibil pentru majoritatea oamenilor („interaction-only”); fiecare cerere de autentificare primește un token nou.
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
export const captchaEnabled = !!SITE_KEY;
let ready = null;
let widgetId = null;
let pending = null;

function load() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    if (window.turnstile) { resolve(window.turnstile); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.defer = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => { ready = null; reject(new Error('Verificarea anti-robot nu s-a putut încărca. Verifică conexiunea și reîncearcă.')); };
    document.head.appendChild(s);
  });
  return ready;
}

function host() {
  let el = document.getElementById('bt-captcha');
  if (!el) {
    el = document.createElement('div');
    el.id = 'bt-captcha';
    el.className = 'captcha-host';
    document.body.appendChild(el);
  }
  return el;
}

// token nou pentru o singură cerere (undefined când CAPTCHA nu e configurat)
export async function captchaToken() {
  if (!SITE_KEY) return undefined;
  const ts = await load();
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    const done = (fn, v) => { if (pending) { const p = pending; pending = null; p[fn](v); } };
    if (widgetId == null) {
      widgetId = ts.render(host(), {
        sitekey: SITE_KEY, appearance: 'interaction-only', language: 'ro', execution: 'execute',
        callback: (t) => done('resolve', t),
        'error-callback': () => done('reject', new Error('Verificarea anti-robot a eșuat. Reîncearcă.')),
        'expired-callback': () => {},
      });
    } else {
      ts.reset(widgetId);
    }
    ts.execute(widgetId);
    setTimeout(() => done('reject', new Error('Verificarea anti-robot durează prea mult. Reîncearcă.')), 60000);
  });
}
