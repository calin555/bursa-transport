// Service worker CargoBursa: cache doar pentru „shell”-ul aplicației (HTML/JS/CSS/icoane de pe același domeniu
// și sub același scope). NU cache-uiește niciodată Supabase (API, auth, realtime) sau tile-urile hărții.
const VERSION = 'bt-shell-v2'; // v2: logo și iconițe noi
const SCOPE = new URL(self.registration.scope);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll([SCOPE.href, new URL('manifest.webmanifest', SCOPE).href, new URL('favicon-32.png', SCOPE).href]).catch(() => {})));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('bt-shell-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return; // Supabase, OSM etc. → rețea directă
  if (url.pathname.includes('/data/')) return; // feed-ul Facebook: mereu proaspăt
  if (url.pathname.startsWith(SCOPE.pathname + 'cargoextra/')) return; // pagina SEO statică CargoExtra nu e shell-ul aplicației
  // dev/ are propriul SW; SW-ul de pe / nu servește resursele preview-ului
  if (!SCOPE.pathname.endsWith('/dev/') && url.pathname.startsWith(SCOPE.pathname + 'dev/')) return;
  // CargoBursa Agregate e o aplicație separată: paginile ei nu trebuie să înlocuiască shell-ul platformei din cache
  if (req.mode === 'navigate' && (url.pathname + '/').startsWith(SCOPE.pathname + 'agregate/')) return;
  const isAsset = /\/assets\/.+\.[0-9a-zA-Z_-]{6,}\.(js|css|woff2?)$/.test(url.pathname);
  if (isAsset) {
    // fișiere cu hash în nume: cache-first (imuabile)
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone())); return res; })));
    return;
  }
  // HTML și restul: network-first, cu fallback la cache când ești offline
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && (req.mode === 'navigate' || /\.(png|svg|webmanifest)$/.test(url.pathname))) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req.mode === 'navigate' ? SCOPE.href : req, copy)); }
    return res;
  }).catch(() => caches.match(req.mode === 'navigate' ? SCOPE.href : req).then((hit) => hit || caches.match(SCOPE.href))));
});
