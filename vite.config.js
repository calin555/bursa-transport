import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_PATH: calea sub care rulează site-ul (GitHub Pages fără domeniu: /<repo>/; cu domeniu propriu: /).
// VITE_SITE_URL: adresa publică absolută (pentru Open Graph, canonical, sitemap). Le setează workflow-ul de deploy.
const BASE = process.env.BASE_PATH || '/';
process.env.VITE_SITE_URL = (process.env.VITE_SITE_URL || `https://calin555.github.io${BASE}`).replace(/\/?$/, '/');
const SITE = process.env.VITE_SITE_URL;
const NOINDEX = /\/dev\/$/.test(BASE);  // previzualizarea de dezvoltare nu se indexează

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

export default defineConfig({
  base: BASE,
  plugins: [react(), seoFiles()],
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom'] } } } },
});
