// CAPTCHA (Cloudflare Turnstile) pentru Supabase Auth – OPRIT până se setează VITE_TURNSTILE_SITE_KEY la build
// ȘI se activează CAPTCHA în Supabase → Authentication → Attack Protection (cu cheia secretă Turnstile).
// Widgetul e invizibil pentru majoritatea oamenilor („interaction-only”); fiecare cerere de autentificare primește un token nou.
// După fiecare verificare (token primit, eroare, expirare sau timeout) widgetul și containerul #bt-captcha sunt scoase din pagină,
// ca să nu rămână „✓ Succes!” peste subsol. La următoarea cerere se creează din nou.
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
export const captchaEnabled = !!SITE_KEY;
export const CAPTCHA_TIMEOUT_MS = 60000;
let ready = null;
let widgetId = null;
let pending = null;   // { resolve, reject, timer }
let queue = Promise.resolve();  // cererile simultane rulează pe rând (un singur widget)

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

// Scoate widgetul Turnstile și containerul din pagină. Sigur de apelat oricând (inclusiv când nu există nimic).
export function cleanupCaptcha() {
  if (widgetId != null) {
    try { window.turnstile?.remove(widgetId); } catch { /* widgetul nu mai există */ }
    widgetId = null;
  }
  try { document.getElementById('bt-captcha')?.remove(); } catch { /* deja scos */ }
}

function finish(fn, v) {
  if (!pending) return;
  const p = pending;
  pending = null;
  clearTimeout(p.timer);
  cleanupCaptcha();
  p[fn](v);
}

async function runOnce() {
  const ts = await load();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish('reject', new Error('Verificarea anti-robot durează prea mult. Reîncearcă.')), CAPTCHA_TIMEOUT_MS);
    pending = { resolve, reject, timer };
    try {
      cleanupCaptcha(); // niciun rest dintr-o verificare anterioară
      widgetId = ts.render(host(), {
        sitekey: SITE_KEY, appearance: 'interaction-only', language: 'ro', execution: 'execute',
        callback: (t) => finish('resolve', t),
        'error-callback': () => { finish('reject', new Error('Verificarea anti-robot a eșuat. Reîncearcă.')); return true; },
        'expired-callback': () => finish('reject', new Error('Verificarea anti-robot a expirat. Reîncearcă.')),
        'timeout-callback': () => finish('reject', new Error('Verificarea anti-robot a expirat. Reîncearcă.')),
      });
      ts.execute(widgetId);
    } catch {
      finish('reject', new Error('Verificarea anti-robot nu a pornit. Reîncearcă.'));
    }
  });
}

// token nou pentru o singură cerere (undefined când CAPTCHA nu e configurat)
export function captchaToken() {
  if (!SITE_KEY) return Promise.resolve(undefined);
  const run = queue.then(runOnce, runOnce);
  queue = run.catch(() => {});
  return run;
}
