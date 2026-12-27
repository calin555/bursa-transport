import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { loadEnv } from 'vite';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { findSeoPage, renderSeoHtml, seoPages, staticBody } from './src/agregate/seo.js';
import { BRAND, STANDALONE } from './src/agregate/site.js';

// BASE_PATH: calea sub care rulează site-ul (GitHub Pages fără domeniu: /<repo>/; cu domeniu propriu: /).
// VITE_SITE_URL: adresa publică absolută (pentru Open Graph, canonical, sitemap). Le setează workflow-ul de deploy.
const BASE = process.env.BASE_PATH || '/';
process.env.VITE_SITE_URL = (process.env.VITE_SITE_URL || `https://calin555.github.io${BASE}`).replace(/\/?$/, '/');
const SITE = process.env.VITE_SITE_URL;
const NOINDEX = /\/dev\/$/.test(BASE);  // previzualizarea de dezvoltare nu se indexează
const ANALYTICS = SITE === 'https://cargobursa.ro/';

function seoFiles() {
  return {
    name: 'bt-seo-files',
    transformIndexHtml(html) {
      return NOINDEX ? html.replace('<meta name="robots" content="index,follow" />', '<meta name="robots" content="noindex,nofollow" />') : html;
    },
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10);
      // cu hash routing, motoarele de căutare indexează doar pagina principală; paginile legale sunt incluse ca referință
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>
</urlset>
` });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: NOINDEX ? 'User-agent: *\nDisallow: /\n'
        : STANDALONE ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`
        : `User-agent: *\nAllow: /\nDisallow: ${BASE}dev/\n\nSitemap: ${SITE}sitemap.xml\nSitemap: ${SITE}agregate/sitemap.xml\n` });
    },
  };
}

// CargoBursa Agregate (/agregate): din dist/agregate/index.html se scrie câte un HTML complet pentru fiecare pagină locală, plus un sitemap separat.
// Build-ul pentru constructbursa.ro (VITE_AGG_STANDALONE=1): aplicația ajunge la rădăcina dist/ (index.html, 404.html, paginile locale, sitemap).
function agregatePages() {
  let out = 'dist';
  const slot = '<!--agg-static-->', base = STANDALONE ? BASE : `${BASE}agregate/`, url = STANDALONE ? SITE : `${SITE}agregate/`;
  return {
    name: 'agg-pages',
    transformIndexHtml: {
      order: 'post',
      handler(html) { return STANDALONE ? html.replaceAll(`${SITE}agregate/`, SITE).replaceAll('CargoBursa Agregate', BRAND) : html; },
    },
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    configureServer(server) {      // în dezvoltare, orice pagină locală primește aplicația /agregate/
      server.middlewares.use((req, _res, next) => { const p = (req.url || '').split('?')[0]; if (p.startsWith(base) && findSeoPage(p.slice(base.length))) req.url = `${base}index.html`; next(); });
    },
    closeBundle() {
      const file = resolve(out, 'agregate/index.html');
      let tpl; try { tpl = readFileSync(file, 'utf8'); } catch { return; }
      const pages = seoPages(), today = new Date().toISOString().slice(0, 10);
      const dir = STANDALONE ? out : resolve(out, 'agregate');
      for (const pg of pages) { const f = resolve(dir, pg.path, 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, renderSeoHtml(tpl, pg, url).replace(slot, () => staticBody(pg, base))); }
      const home = tpl.replace(slot, () => staticBody(null, base));
      if (STANDALONE) { rmSync(file); writeFileSync(resolve(out, 'index.html'), home); writeFileSync(resolve(out, '404.html'), home); } else writeFileSync(file, home);
      writeFileSync(resolve(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...pages.map((p) => p.path)].map((p) => `  <url><loc>${url}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
    },
  };
}

// Content-Security-Policy (meta; GitHub Pages nu permite antete HTTP). Doar la build: serverul de dezvoltare are scripturi inline (HMR).
// Scripturile inline din index.html sunt permise prin hash; orice alt script trebuie să vină de pe domeniu sau din lista de mai jos.
function csp(mode) {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const sb = (env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const sbWs = sb.replace(/^https:/, 'wss:');
  return {
    name: 'bt-csp',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (ctx.server) return html;
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
          .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')} 'wasm-unsafe-eval' https://challenges.cloudflare.com https://js.sentry-cdn.com https://browser.sentry-cdn.com https://cdn.jsdelivr.net${ANALYTICS ? ' https://www.googletagmanager.com' : ''}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://tile.openstreetmap.org" + (sb ? ` ${sb}` : '') + (ANALYTICS ? ' https://*.google-analytics.com https://*.googletagmanager.com' : ''),
          "font-src 'self' data:",
          `connect-src 'self'${sb ? ` ${sb} ${sbWs}` : ''} https://cdn.jsdelivr.net https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://*.ingest.us.sentry.io https://challenges.cloudflare.com https://photon.komoot.io${ANALYTICS ? ' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com' : ''}`,
          "worker-src 'self' blob:",
          'frame-src https://challenges.cloudflare.com',
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          'upgrade-insecure-requests',
        ].join('; ');
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: BASE,
  plugins: [react(), tailwindcss(), seoFiles(), csp(mode), agregatePages()],
  build: { rollupOptions: { input: STANDALONE ? { agregate: 'agregate/index.html' } : { main: 'index.html', agregate: 'agregate/index.html' }, output: { manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom'] } } } },
}));
