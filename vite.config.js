import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { loadEnv } from 'vite';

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
        : `User-agent: *\nAllow: /\nDisallow: ${BASE}dev/\n\nSitemap: ${SITE}sitemap.xml\n` });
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
  plugins: [react(), tailwindcss(), seoFiles(), csp(mode)],
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom'] } } } },
}));
